import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { Kysely, Selectable, sql, Transaction } from 'kysely';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { codigoAsignado, Documento } from '../../domain/documento';
import {
  DocumentoDetalleLectura,
  DocumentoRepository,
  DocumentoResumenLectura,
  FiltroDocumentos,
  ObservacionVigenteLectura,
  VersionPdfAlmacenada,
} from '../../domain/ports/documento.repository';
import { ContextoTransaccional } from '../../domain/ports/numerador-correlativo.port';

type Ejecutor = Kysely<GaferDatabase> | Transaction<GaferDatabase>;

/** Índice único de 012: una inspección tiene a lo sumo un documento. */
const INDICE_DOCUMENTO_POR_INSPECCION = 'uq_documentos_inspeccion';

function esDocumentoDuplicadoDeInspeccion(error: unknown): boolean {
  const e = error as { code?: string; constraint?: string } | null;
  return e?.code === '23505' && e.constraint === INDICE_DOCUMENTO_POR_INSPECCION;
}

@Injectable()
export class KyselyDocumentoRepository implements DocumentoRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  private ejecutor(contexto?: ContextoTransaccional): Ejecutor {
    return (contexto as Transaction<GaferDatabase> | undefined) ?? this.db;
  }

  async guardar(documento: Documento, contexto?: ContextoTransaccional): Promise<void> {
    const guardarEn = async (ex: Ejecutor) => {
      // GAF-51: el PDF reemplazado se archiva ANTES de liberar el vigente; la base (014) solo deja liberarlo si ya está
      // archivado con su misma clave y huella. Una reapertura solo ocurre sobre un documento ya guardado.
      const versiones = documento.vaciarVersionesPdfPendientes();
      for (const v of versiones) {
        await ex
          .insertInto('documentos_versiones_pdf')
          .values((eb) => ({
            documento_id: documento.id,
            version: v.version,
            storage_key: v.storageKey,
            sha256: v.sha256,
            generado_at: v.generadoAt,
            // Quién aprobó esa versión: la última aprobación registrada en el historial.
            aprobado_por_usuario: eb
              .selectFrom('documentos_transiciones')
              .select('actor_usuario')
              .where('documento_id', '=', documento.id)
              .where('estado_nuevo', '=', 'APROBADO')
              .orderBy('created_at', 'desc')
              .orderBy('id', 'desc')
              .limit(1),
            aprobado_por_rol: eb
              .selectFrom('documentos_transiciones')
              .select('actor_rol')
              .where('documento_id', '=', documento.id)
              .where('estado_nuevo', '=', 'APROBADO')
              .orderBy('created_at', 'desc')
              .orderBy('id', 'desc')
              .limit(1),
            reemplazado_por_id: v.reemplazadoPor.id,
            reemplazado_por_usuario: v.reemplazadoPor.usuario,
            reemplazado_por_rol: v.reemplazadoPor.rol,
            motivo: v.motivo,
            created_at: v.fecha,
          }))
          .execute();
      }

      await ex
        .insertInto('documentos')
        .values({
          id: documento.id,
          cliente_id: documento.clienteId,
          proyecto_id: documento.proyectoId,
          inspeccion_id: documento.inspeccionId,
          tipo: documento.tipo,
          codigo: documento.codigo,
          numero_correlativo: documento.numeroCorrelativo,
          estado: documento.getEstado(),
          fecha: sql<Date>`(now() at time zone 'America/Lima')::date`,
          creado_por_id: documento.creadoPor?.id ?? null,
          creado_por_usuario: documento.creadoPor?.usuario ?? null,
        })
        .onConflict((oc) =>
          oc.column('id').doUpdateSet({
            // El número se fija al aprobar y nunca se borra: COALESCE conserva el que ya tuviera la fila.
            codigo: sql<string | null>`coalesce(excluded.codigo, documentos.codigo)`,
            numero_correlativo: sql<number | null>`coalesce(excluded.numero_correlativo, documentos.numero_correlativo)`,
            estado: documento.getEstado(),
            pdf_estado: documento.getPdf().estado,
            pdf_storage_key: documento.getPdf().storageKey,
            pdf_generado_at: documento.getPdf().generadoAt,
            pdf_error: documento.getPdf().error,
            pdf_intentos: documento.getPdf().intentos,
            pdf_sha256: documento.getPdf().sha256,
            pdf_version: documento.getVersionPdf(),
            updated_at: sql<Date>`now()`,
          }),
        )
        .execute();

      const pendientes = documento.vaciarTransicionesPendientes();
      if (pendientes.length > 0) {
        await ex
          .insertInto('documentos_transiciones')
          .values(
            pendientes.map((t) => ({
              documento_id: documento.id,
              estado_anterior: t.estadoAnterior,
              estado_nuevo: t.estadoNuevo,
              actor_id: t.actor.id,
              actor_usuario: t.actor.usuario,
              actor_rol: t.actor.rol,
              motivo: t.motivo,
              motivo_catalogo: t.motivoCatalogo ?? null,
              created_at: t.fecha,
            })),
          )
          .execute();
      }
    };

    // Sin contexto externo, documento y transiciones se guardan juntos en su propia transacción.
    try {
      if (contexto) await guardarEn(this.ejecutor(contexto));
      else await this.db.transaction().execute(guardarEn);
    } catch (error) {
      // Carrera entre dos vínculos a la misma inspección: el índice único decide y la transacción perdedora se
      // deshace entera (también su número correlativo).
      if (esDocumentoDuplicadoDeInspeccion(error)) {
        throw new ConflictException(`La inspección ${documento.inspeccionId} ya tiene un documento`);
      }
      throw error;
    }
  }

  async buscarPorId(id: string, contexto?: ContextoTransaccional): Promise<Documento | null> {
    let consulta = this.ejecutor(contexto).selectFrom('documentos').selectAll().where('id', '=', id);
    if (contexto) consulta = consulta.forUpdate();
    const fila = await consulta.executeTakeFirst();
    return fila ? this.aDominio(fila) : null;
  }

  async buscarPorInspeccion(inspeccionId: string, contexto?: ContextoTransaccional): Promise<Documento | null> {
    let consulta = this.ejecutor(contexto).selectFrom('documentos').selectAll().where('inspeccion_id', '=', inspeccionId);
    // Al reenviar un documento observado (GAF-48) se serializa con cualquier otra transición del mismo documento.
    if (contexto) consulta = consulta.forUpdate();
    const fila = await consulta.executeTakeFirst();
    return fila ? this.aDominio(fila) : null;
  }

  async observacionesVigentes(inspeccionIds: string[]): Promise<ObservacionVigenteLectura[]> {
    if (inspeccionIds.length === 0) return [];
    const filas = await this.db
      .selectFrom('documentos as d')
      .innerJoin('documentos_transiciones as t', 't.documento_id', 'd.id')
      .select([
        'd.inspeccion_id as inspeccionId',
        'd.id as documentoId',
        'd.codigo as documentoCodigo',
        't.motivo as motivo',
        't.actor_usuario as actorUsuario',
        't.actor_rol as actorRol',
        't.created_at as fecha',
      ])
      .where('d.inspeccion_id', 'in', inspeccionIds)
      .where('d.estado', '=', 'OBSERVADO')
      .where('t.estado_nuevo', '=', 'OBSERVADO')
      // La última observación de cada documento.
      .distinctOn('d.id')
      .orderBy('d.id')
      .orderBy('t.created_at', 'desc')
      .orderBy('t.id', 'desc')
      .execute();
    return filas.map((f) => ({
      inspeccionId: f.inspeccionId as string,
      documentoId: f.documentoId,
      documentoCodigo: f.documentoCodigo,
      motivo: f.motivo ?? '',
      actorUsuario: f.actorUsuario,
      actorRol: f.actorRol,
      fecha: f.fecha.toISOString(),
    }));
  }

  private aDominio(fila: Selectable<GaferDatabase['documentos']>): Documento {
    return new Documento(fila.id, fila.cliente_id, fila.numero_correlativo, {
      tipo: fila.tipo,
      codigo: fila.codigo,
      estado: fila.estado,
      proyectoId: fila.proyecto_id,
      inspeccionId: fila.inspeccion_id,
      fecha: fila.fecha,
      pdf: {
        estado: fila.pdf_estado,
        storageKey: fila.pdf_storage_key,
        generadoAt: fila.pdf_generado_at,
        error: fila.pdf_error,
        intentos: fila.pdf_intentos,
        sha256: fila.pdf_sha256,
      },
      versionPdf: fila.pdf_version,
      creadoPor: fila.creado_por_usuario ? { id: fila.creado_por_id, usuario: fila.creado_por_usuario, rol: '' } : null,
    });
  }

  async listar(filtro: FiltroDocumentos): Promise<DocumentoResumenLectura[]> {
    let consulta = this.consultaResumen();
    if (filtro.estado) consulta = consulta.where('d.estado', '=', filtro.estado);
    if (filtro.tipo) consulta = consulta.where('d.tipo', '=', filtro.tipo);
    if (filtro.clienteId) consulta = consulta.where('d.cliente_id', '=', filtro.clienteId);
    return consulta.orderBy('d.created_at', 'desc').orderBy('d.id').execute();
  }

  async obtenerDetalle(id: string): Promise<DocumentoDetalleLectura | null> {
    const resumen = await this.consultaResumen().where('d.id', '=', id).executeTakeFirst();
    if (!resumen) return null;
    const pdf = await this.db
      .selectFrom('documentos')
      .select(['pdf_estado', 'pdf_generado_at', 'pdf_error', 'pdf_sha256', 'pdf_version'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    const filas = await this.db
      .selectFrom('documentos_transiciones')
      .selectAll()
      .where('documento_id', '=', id)
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .execute();
    const versiones = await this.db
      .selectFrom('documentos_versiones_pdf')
      .selectAll()
      .where('documento_id', '=', id)
      .orderBy('version', 'asc')
      .execute();
    return {
      ...resumen,
      pdf: {
        estado: pdf.pdf_estado,
        generadoAt: pdf.pdf_generado_at?.toISOString() ?? null,
        error: pdf.pdf_error,
        sha256: pdf.pdf_sha256,
        version: pdf.pdf_version,
      },
      versionesPdf: versiones.map((v) => ({
        version: v.version,
        sha256: v.sha256,
        generadoAt: v.generado_at?.toISOString() ?? null,
        aprobadoPor: v.aprobado_por_usuario ? { usuario: v.aprobado_por_usuario, rol: v.aprobado_por_rol ?? '' } : null,
        reemplazadoPor: { usuario: v.reemplazado_por_usuario, rol: v.reemplazado_por_rol },
        motivo: v.motivo,
        reemplazadoAt: v.created_at.toISOString(),
      })),
      transiciones: filas.map((f) => ({
        estadoAnterior: f.estado_anterior,
        estadoNuevo: f.estado_nuevo,
        actorId: f.actor_id,
        actorUsuario: f.actor_usuario,
        actorRol: f.actor_rol,
        motivo: f.motivo,
        fecha: f.created_at.toISOString(),
      })),
    };
  }

  async buscarVersionPdf(documentoId: string, version: number): Promise<VersionPdfAlmacenada | null> {
    const fila = await this.db
      .selectFrom('documentos_versiones_pdf as v')
      .innerJoin('documentos as d', 'd.id', 'v.documento_id')
      .select(['v.version as version', 'd.codigo as codigo', 'v.storage_key as storageKey', 'v.sha256 as sha256'])
      .where('v.documento_id', '=', documentoId)
      .where('v.version', '=', version)
      .executeTakeFirst();
    // Una versión archivada sale de un PDF emitido, y solo se emite el PDF de un documento aprobado (ya numerado).
    return fila ? { ...fila, codigo: codigoAsignado(fila.codigo, documentoId) } : null;
  }

  private consultaResumen() {
    return this.db
      .selectFrom('documentos as d')
      .innerJoin('clientes as c', 'c.id', 'd.cliente_id')
      .leftJoin('proyectos as p', 'p.id', 'd.proyecto_id')
      .select([
        'd.id as id',
        'd.codigo as codigo',
        'd.cliente_id as clienteId',
        'c.razon_social as cliente',
        'p.nombre as proyecto',
        'd.inspeccion_id as inspeccionId',
        'd.tipo as tipo',
        'd.numero_correlativo as numeroCorrelativo',
        'd.estado as estado',
        sql<string>`to_char(d.fecha, 'YYYY-MM-DD')`.as('fecha'),
        'd.pdf_estado as pdfEstado',
      ]);
  }
}
