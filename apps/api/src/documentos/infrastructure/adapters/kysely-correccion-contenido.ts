import { Inject, Injectable, Optional } from '@nestjs/common';
import { Kysely, Transaction, sql } from 'kysely';
import type { CorreccionRegistrada } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { AuditoriaService } from '../../../shared/auditoria/auditoria.service';
import type { CatalogoCorreccion, CorreccionesContenido } from '../../domain/correccion-contenido';
import type { ActorDocumento } from '../../domain/documento';
import type {
  AutorizacionCorreccion,
  CorreccionContenidoRepository,
  CorreccionesGuardadas,
  DocumentoCorregible,
  RegistroCorrecciones,
} from '../../domain/ports/correccion-contenido.port';
import type { ContextoTransaccional } from '../../domain/ports/numerador-correlativo.port';
import { historialDeDiferencias, jsonDe, registrarDiferencias } from './auditoria-diferencias-documento';

/** Acción de auditoría de cada campo corregido. */
export const ACCION_CORREGIR_CONTENIDO = 'CORREGIR_CONTENIDO';

type Ejecutor = Kysely<GaferDatabase> | Transaction<GaferDatabase>;

@Injectable()
export class KyselyCorreccionContenido implements CorreccionContenidoRepository {
  constructor(
    @Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>,
    // El worker arma este módulo sin la auditoría: allí no se corrige. Sin auditoría, ninguna corrección se guarda.
    @Optional() private readonly auditoria?: AuditoriaService,
  ) {}

  private ejecutor(contexto?: ContextoTransaccional): Ejecutor {
    return (contexto as Transaction<GaferDatabase> | undefined) ?? this.db;
  }

  async documento(id: string, contexto?: ContextoTransaccional): Promise<DocumentoCorregible | null> {
    let consulta = this.ejecutor(contexto).selectFrom('documentos').select(['id', 'tipo', 'estado', 'inspeccion_id']).where('id', '=', id);
    if (contexto) consulta = consulta.forUpdate();
    const fila = await consulta.executeTakeFirst();
    return fila ? { id: fila.id, tipo: fila.tipo, estado: fila.estado, inspeccionId: fila.inspeccion_id } : null;
  }

  async correcciones(documentoId: string, contexto?: ContextoTransaccional): Promise<CorreccionesGuardadas> {
    const fila = await this.ejecutor(contexto)
      .selectFrom('documentos_contenido_corregido')
      .select(['correcciones', 'version'])
      .where('documento_id', '=', documentoId)
      .executeTakeFirst();
    return fila ? { correcciones: jsonDe<CorreccionesContenido>(fila.correcciones, {}), version: fila.version } : { correcciones: {}, version: 0 };
  }

  async guardar(documentoId: string, { correcciones, version }: CorreccionesGuardadas, actor: ActorDocumento, contexto?: ContextoTransaccional) {
    const valores = { correcciones: JSON.stringify(correcciones), version, actualizado_por_usuario: actor.usuario.toUpperCase(), updated_at: sql<Date>`NOW()` };
    await this.ejecutor(contexto)
      .insertInto('documentos_contenido_corregido')
      .values({ documento_id: documentoId, ...valores })
      .onConflict((oc) => oc.column('documento_id').doUpdateSet(valores))
      .execute();
  }

  async catalogo(inspeccionId: string): Promise<CatalogoCorreccion> {
    const servicio = await this.db
      .selectFrom('inspecciones as i')
      .innerJoin('servicios_contratados as s', 's.id', 'i.servicio_id')
      .select(['s.insumos_autorizados', 's.equipos_autorizados'])
      .where('i.id', '=', inspeccionId)
      .executeTakeFirst();
    const idsInsumo = jsonDe<string[]>(servicio?.insumos_autorizados, []);
    const idsEquipo = jsonDe<string[]>(servicio?.equipos_autorizados, []);
    const [insumos, equipos, personal, textos] = await Promise.all([
      idsInsumo.length
        ? this.db.selectFrom('insumos').selectAll().where('id', 'in', idsInsumo).where('estado', '=', 'ACTIVO').orderBy('nombre_comercial').execute()
        : [],
      idsEquipo.length
        ? this.db.selectFrom('equipos').selectAll().where('id', 'in', idsEquipo).orderBy('nombre').execute()
        : [],
      this.db.selectFrom('personal').select(['id', 'dni', 'nombres', 'apellidos', 'cargo'])
        .where('estado', '=', 'ACTIVO').orderBy('apellidos').orderBy('nombres').execute(),
      this.db.selectFrom('catalogos_texto').select(['id', 'items']).execute(),
    ]);
    return {
      // §13: catálogos de texto vigentes, para ofrecer y validar las opciones del formulario de corrección.
      textos: Object.fromEntries(textos.map((t) => [t.id, jsonDe<string[]>(t.items, [])])),
      // Lo mismo que congela el cierre de la inspección (CerrarInspeccionUseCase).
      insumos: insumos.map((i) => ({
        id: i.id,
        nombre: i.nombre_comercial,
        unidad: i.unidad_medida,
        concentracion: i.concentracion,
        congelado: {
          insumoId: i.id,
          nombreHistorico: i.nombre_comercial,
          principioActivo: i.principio_activo,
          presentacion: i.presentacion,
          unidadMedida: i.unidad_medida,
          registroDigesa: i.registro_digesa,
          concentracion: i.concentracion,
          categoriaToxicologica: i.categoria_toxicologica ?? null,
          antidoto: i.antidoto ?? null,
          periodoReingreso: i.periodo_reingreso ?? null,
          fichaTecnicaKey: i.ficha_tecnica_key ?? null,
          hojaMsdsKey: i.hoja_msds_key ?? null,
          resolucionKey: i.resolucion_key ?? null,
        },
      })),
      equipos: equipos.map((e) => ({
        id: e.id,
        nombre: `${e.nombre} (${e.codigo_interno})`,
        congelado: {
          equipoId: e.id,
          codigoInterno: e.codigo_interno,
          nombre: e.nombre,
          tipo: e.tipo,
          marcaModelo: e.marca_modelo,
          estadoOperativo: e.estado_operativo,
        },
      })),
      personal: personal.map((p) => {
        const nombreCompleto = `${p.nombres} ${p.apellidos}`.trim();
        return {
          id: p.id,
          nombre: nombreCompleto,
          cargo: p.cargo,
          congelado: { personalId: p.id, dni: p.dni, nombres: p.nombres, apellidos: p.apellidos, nombreCompleto, cargo: p.cargo },
        };
      }),
    };
  }

  async reaperturaVigente(documentoId: string, contexto?: ContextoTransaccional): Promise<AutorizacionCorreccion | null> {
    const ejecutor = this.ejecutor(contexto);
    const [reapertura, aprobacion] = await Promise.all([
      ejecutor.selectFrom('documentos_transiciones')
        .select(['actor_usuario', 'actor_rol', 'motivo', 'created_at'])
        .where('documento_id', '=', documentoId)
        .where('estado_nuevo', '=', 'OBSERVADO')
        .where('estado_anterior', 'in', ['APROBADO', 'ENVIADO'])
        .orderBy('created_at', 'desc')
        .executeTakeFirst(),
      ejecutor.selectFrom('documentos_transiciones')
        .select('created_at')
        .where('documento_id', '=', documentoId)
        .where('estado_nuevo', '=', 'APROBADO')
        .orderBy('created_at', 'desc')
        .executeTakeFirst(),
    ]);
    if (!reapertura || (aprobacion && aprobacion.created_at > reapertura.created_at)) return null;
    return {
      usuario: reapertura.actor_usuario,
      rol: reapertura.actor_rol,
      fecha: reapertura.created_at.toISOString(),
      motivo: reapertura.motivo,
    };
  }

  async registrar(documentoId: string, registro: RegistroCorrecciones, contexto?: ContextoTransaccional): Promise<void> {
    if (!this.auditoria) throw new Error('Auditoría no disponible: la corrección no se puede registrar');
    await registrarDiferencias(this.auditoria, ACCION_CORREGIR_CONTENIDO, documentoId, registro, contexto as Transaction<GaferDatabase> | undefined);
  }

  async historial(documentoId: string): Promise<CorreccionRegistrada[]> {
    return historialDeDiferencias(this.db, ACCION_CORREGIR_CONTENIDO, documentoId);
  }
}
