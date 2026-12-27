import { Inject, Injectable } from '@nestjs/common';
import { Kysely, sql, Transaction } from 'kysely';
import { CertificadoSaneamientoSchema, type CertificadoSaneamiento } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { insumosDesdeSnapshot } from '../../domain/contenido-pdf-inspeccion';
import { productosSinRepetir } from '../../domain/certificado-saneamiento';
import { codigoAsignado, EstadoDocumento } from '../../domain/documento';
import {
  CertificadoEmitidoLectura,
  CertificadoOrigenPort,
  CertificadoRepository,
  ServicioCertificable,
} from '../../domain/ports/certificado.port';
import { ContextoTransaccional } from '../../domain/ports/numerador-correlativo.port';

const ejecutorDe = (db: Kysely<GaferDatabase>, contexto?: ContextoTransaccional) => (contexto as Transaction<GaferDatabase> | undefined) ?? db;

function jsonDe(valor: unknown): unknown {
  return typeof valor === 'string' ? JSON.parse(valor) : valor;
}

/** Inspección y servicio contratado del informe; los productos salen del snapshot congelado al cierre (GAF-107/108). */
@Injectable()
export class KyselyCertificadoOrigen implements CertificadoOrigenPort {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async servicioDeInspeccion(inspeccionId: string, contexto?: ContextoTransaccional): Promise<ServicioCertificable | null> {
    const fila = await ejecutorDe(this.db, contexto)
      .selectFrom('inspecciones as i')
      .innerJoin('servicios_contratados as s', 's.id', 'i.servicio_id')
      .select([
        'i.id',
        'i.codigo_inspeccion',
        'i.snapshot_catalogos',
        sql<string | null>`to_char(i.fecha_ejecucion, 'YYYY-MM-DD')`.as('fecha_ejecucion'),
        's.id as servicio_id',
        's.tipo_servicio',
        's.requiere_certificado',
        's.vigencia_dias',
        's.area_tratar_m2',
      ])
      .where('i.id', '=', inspeccionId)
      .executeTakeFirst();
    if (!fila) return null;
    const snapshot = jsonDe(fila.snapshot_catalogos);
    const insumos = snapshot && typeof snapshot === 'object' ? insumosDesdeSnapshot(snapshot as Record<string, unknown>) : [];
    return {
      inspeccion: { id: fila.id, codigo: fila.codigo_inspeccion, fechaEjecucion: fila.fecha_ejecucion },
      servicio: {
        id: fila.servicio_id,
        tipo: fila.tipo_servicio,
        requiereCertificado: fila.requiere_certificado,
        vigenciaDias: fila.vigencia_dias,
        areaTratarM2: fila.area_tratar_m2 == null ? null : Number(fila.area_tratar_m2),
      },
      productos: productosSinRepetir(insumos.map((i) => ({ nombre: i.producto, registroDigesa: i.registroDigesa }))),
    };
  }
}

/** Datos congelados de los certificados. Solo puede existir un certificado no anulado por informe. */
@Injectable()
export class KyselyCertificadoRepository implements CertificadoRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async guardar(documentoId: string, datos: CertificadoSaneamiento, contexto?: ContextoTransaccional): Promise<void> {
    await ejecutorDe(this.db, contexto)
      .insertInto('certificados_saneamiento')
      .values({
        documento_id: documentoId,
        informe_id: datos.informeId,
        inspeccion_id: datos.inspeccionId,
        servicio_id: datos.servicioId,
        fecha_servicio: datos.fechaServicio,
        vigencia_dias: datos.vigenciaDias,
        vigente_hasta: datos.vigenteHasta,
        // Spec §4, §7.3: fecha ingresada al emitir; los certificados versión 1 la calculaban (sin columna).
        fecha_emision: datos.version === 2 ? datos.fechaEmision : null,
        datos: JSON.stringify(datos),
      })
      .execute();
  }

  /** Valida el JSON guardado: un dato corrupto falla la generación del PDF en vez de emitir un certificado equivocado. */
  async buscar(documentoId: string): Promise<CertificadoSaneamiento | null> {
    const fila = await this.db.selectFrom('certificados_saneamiento').select('datos').where('documento_id', '=', documentoId).executeTakeFirst();
    return fila ? CertificadoSaneamientoSchema.parse(jsonDe(fila.datos)) : null;
  }

  async buscarPorInforme(informeId: string, contexto?: ContextoTransaccional): Promise<CertificadoEmitidoLectura | null> {
    const fila = await ejecutorDe(this.db, contexto)
      .selectFrom('certificados_saneamiento as c')
      .innerJoin('documentos as d', 'd.id', 'c.documento_id')
      .select([
        'c.documento_id',
        'd.codigo',
        'd.estado',
        sql<string>`c.datos->>'fechaEmision'`.as('fecha_emision'),
        sql<string>`to_char(c.vigente_hasta, 'YYYY-MM-DD')`.as('vigente_hasta'),
      ])
      .where('d.informe_certificado_id', '=', informeId)
      .where('d.estado', '!=', 'ANULADO')
      .executeTakeFirst();
    return fila
      ? { documentoId: fila.documento_id, codigo: codigoAsignado(fila.codigo, fila.documento_id), estado: fila.estado as EstadoDocumento, fechaEmision: fila.fecha_emision, vigenteHasta: fila.vigente_hasta }
      : null;
  }
}
