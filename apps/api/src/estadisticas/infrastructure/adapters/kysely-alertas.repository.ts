import { Injectable } from '@nestjs/common';
import type { InspeccionRegistrada, TipoEstacion } from '@gafer/contracts';
import { REGLAS_ALERTAS } from '@gafer/contracts';
import { Kysely, sql } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import type { AlertasRepository } from '../../domain/ports/alertas.repository';
import type { CertificadoServicio, ClienteUltimoServicio, DocumentoEnRevision, EquipoMantenimiento, PlanoConHistorial, SolicitudCorreccionInforme } from '../../domain/alertas';

/** Inspección cerrada en campo (GAF-71): cuenta como servicio ejecutado. */
const ESTADOS_EJECUTADA = sql`('CERRADO', 'ENVIADO_A_REVISION', 'APROBADO')`;

interface FilaPlano {
  plano_id: string;
  plano_nombre: string;
  proyecto_id: string;
  proyecto_nombre: string;
  cliente_id: string;
  codigo_corto: string;
}

interface FilaEstacionVisita {
  plano_id: string;
  visita_id: string;
  fecha: string;
  hora: string;
  estacion_id: string;
  numero: number;
  tipo_estacion: TipoEstacion;
  pos_x: number;
  pos_y: number;
  instalada: boolean;
  reubicada_desde_x: number | null;
  reubicada_desde_y: number | null;
  inspeccion: Omit<InspeccionRegistrada, 'fecha'> | null;
}

/**
 * GAF-74: lecturas para las alertas del panel. Solo consulta; no hay tablas propias ni cron: las alertas se calculan
 * en cada petición con las reglas de `domain/alertas.ts`.
 */
@Injectable()
export class KyselyAlertasRepository implements AlertasRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async parametrosSistema(): Promise<Record<string, unknown>> {
    const fila = await this.db.selectFrom('configuracion_sistema').select('parametros').where('id', '=', 'global').executeTakeFirst();
    const crudo: unknown = fila?.parametros;
    const parametros = typeof crudo === 'string' ? (JSON.parse(crudo) as unknown) : crudo;
    return parametros && typeof parametros === 'object' ? (parametros as Record<string, unknown>) : {};
  }

  async certificados(): Promise<CertificadoServicio[]> {
    const { rows } = await sql<{
      servicio_id: string;
      tipo_servicio: string;
      proyecto_nombre: string;
      cliente_id: string;
      codigo_corto: string;
      vence: string;
      anticipacion: unknown;
      certificado_id: string | null;
    }>`
      SELECT s.id AS servicio_id, s.tipo_servicio, p.nombre AS proyecto_nombre, c.id AS cliente_id, c.codigo_corto,
             -- Spec §4, §7.3: si se emitió el certificado de la última inspección, vence cuando dice el certificado.
             to_char(COALESCE(cert.vigente_hasta, u.ultima + s.vigencia_dias), 'YYYY-MM-DD') AS vence,
             c.campos_extra -> ${REGLAS_ALERTAS.claveAnticipacionCliente}::text AS anticipacion,
             cert.documento_id AS certificado_id
        FROM servicios_contratados s
        JOIN proyectos p ON p.id = s.proyecto_id
        JOIN clientes c ON c.id = p.cliente_id
        CROSS JOIN LATERAL (
          SELECT max(i.fecha_ejecucion) AS ultima
            FROM inspecciones i
           WHERE i.servicio_id = s.id AND i.estado IN ${ESTADOS_EJECUTADA}
        ) u
        -- El certificado emitido para la inspección que vence (la última), si se emitió: la alerta enlaza a él.
        LEFT JOIN LATERAL (
          SELECT cs.documento_id, cs.vigente_hasta
            FROM certificados_saneamiento cs
            JOIN documentos d ON d.id = cs.documento_id
           WHERE cs.servicio_id = s.id AND cs.fecha_servicio = u.ultima AND d.estado <> 'ANULADO'
           ORDER BY cs.created_at DESC
           LIMIT 1
        ) cert ON TRUE
       WHERE c.estado = 'ACTIVO'
         AND s.estado = 'ACTIVO'
         AND s.requiere_certificado
         AND s.vigencia_dias IS NOT NULL
         AND u.ultima IS NOT NULL
       ORDER BY c.codigo_corto, s.id
    `.execute(this.db);

    return rows.map((f) => ({
      servicioId: f.servicio_id,
      tipoServicio: f.tipo_servicio,
      proyectoNombre: f.proyecto_nombre,
      clienteId: f.cliente_id,
      codigoCorto: f.codigo_corto,
      vence: f.vence,
      anticipacionCliente: f.anticipacion ?? undefined,
      certificadoId: f.certificado_id,
    }));
  }

  async documentosEnRevision(): Promise<DocumentoEnRevision[]> {
    // Un documento puede volver a revisión tras ser observado: cuenta desde el último envío. Regenerar un reporte que ya
    // estaba en revisión (spec §4) queda en el historial sin cambiar de estado: no es un nuevo envío.
    const { rows } = await sql<{ id: string; codigo: string | null; cliente_id: string; codigo_corto: string; enviado_en: Date }>`
      SELECT d.id, d.codigo, d.cliente_id, c.codigo_corto,
             COALESCE(
               (SELECT max(t.created_at) FROM documentos_transiciones t
                 WHERE t.documento_id = d.id AND t.estado_nuevo = 'ENVIADO_A_REVISION'
                   AND t.estado_anterior IS DISTINCT FROM t.estado_nuevo),
               d.updated_at
             ) AS enviado_en
        FROM documentos d
        JOIN clientes c ON c.id = d.cliente_id
       WHERE d.estado = 'ENVIADO_A_REVISION' AND c.estado = 'ACTIVO'
       ORDER BY enviado_en, d.id
    `.execute(this.db);

    return rows.map((f) => ({
      documentoId: f.id,
      codigo: f.codigo,
      clienteId: f.cliente_id,
      codigoCorto: f.codigo_corto,
      enviadoEn: new Date(f.enviado_en),
    }));
  }

  async solicitudesCorreccion(): Promise<SolicitudCorreccionInforme[]> {
    const { rows } = await sql<{
      documento_id: string;
      codigo: string | null;
      cliente_id: string;
      codigo_corto: string;
      solicitado_por: string | null;
      motivo: string | null;
      fecha_solicitud: string | null;
      server_received_at: Date;
      ultima_devolucion: Date | null;
    }>`
      SELECT d.id AS documento_id, d.codigo, d.cliente_id, c.codigo_corto,
             a.payload_nuevo ->> 'solicitadoPor' AS solicitado_por,
             a.payload_nuevo ->> 'motivo' AS motivo,
             a.payload_nuevo ->> 'fechaSolicitud' AS fecha_solicitud,
             a.server_received_at, dev.ultima_devolucion
        FROM inspecciones_auditoria a
        JOIN inspecciones i ON i.id = a.inspeccion_id
        JOIN documentos d ON d.inspeccion_id = i.id AND d.tipo = 'INFORME'
        JOIN clientes c ON c.id = d.cliente_id
        LEFT JOIN (
          SELECT documento_id, max(created_at) AS ultima_devolucion
            FROM documentos_transiciones
           WHERE estado_nuevo = 'OBSERVADO'
           GROUP BY documento_id
        ) dev ON dev.documento_id = d.id
       WHERE a.accion = 'SOLICITUD_CORRECCION' AND i.estado = 'CERRADO' AND c.estado = 'ACTIVO'
       ORDER BY a.server_received_at DESC, a.id DESC
    `.execute(this.db);

    return rows.map((f) => {
      const fechaSolicitud = Date.parse(f.fecha_solicitud ?? '');
      return {
        documentoId: f.documento_id,
        codigo: f.codigo,
        clienteId: f.cliente_id,
        codigoCorto: f.codigo_corto,
        solicitadoPor: f.solicitado_por?.trim() || 'Técnico',
        motivo: f.motivo ?? '',
        solicitadaEn: new Date(Number.isNaN(fechaSolicitud) ? f.server_received_at : fechaSolicitud),
        ultimaDevolucion: f.ultima_devolucion,
      };
    });
  }

  async ultimosServicios(): Promise<ClienteUltimoServicio[]> {
    const { rows } = await sql<{ id: string; codigo_corto: string; alta: string; ultimo: string | null }>`
      SELECT c.id, c.codigo_corto,
             to_char(c.created_at AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS alta,
             (SELECT to_char(max(i.fecha_ejecucion), 'YYYY-MM-DD')
                FROM inspecciones i
                JOIN servicios_contratados s ON s.id = i.servicio_id
                JOIN proyectos p ON p.id = s.proyecto_id
               WHERE p.cliente_id = c.id AND i.estado IN ${ESTADOS_EJECUTADA}) AS ultimo
        FROM clientes c
       WHERE c.estado = 'ACTIVO'
       ORDER BY c.codigo_corto, c.id
    `.execute(this.db);

    return rows.map((f) => ({ clienteId: f.id, codigoCorto: f.codigo_corto, ultimoServicio: f.ultimo, alta: f.alta }));
  }

  /** Spec §7.5: solo equipos OPERATIVO; en mantenimiento o fuera de servicio no alertan. */
  async equiposConMantenimiento(): Promise<EquipoMantenimiento[]> {
    const filas = await this.db
      .selectFrom('equipos')
      .select(['id', 'codigo_interno', 'nombre', sql<string>`to_char(proximo_mantenimiento, 'YYYY-MM-DD')`.as('proximo')])
      .where('estado_operativo', '=', 'OPERATIVO')
      .where('proximo_mantenimiento', 'is not', null)
      .orderBy('proximo_mantenimiento')
      .orderBy('codigo_interno')
      .execute();
    return filas.map((f) => ({ equipoId: f.id, codigoInterno: f.codigo_interno, nombre: f.nombre, proximoMantenimiento: f.proximo }));
  }

  /**
   * Todo el historial de cada plano: el aura de una estación depende de la secuencia completa de sus inspecciones,
   * así que no basta con las últimas visitas. Se lee en dos consultas: los planos (una fila por plano, ya en orden) y
   * lo registrado en cada visita, sin repetir en cada fila los nombres del plano, la sede y el cliente (spec §1.2:
   * con 1,000 clientes son cientos de miles de filas).
   */
  async planosConHistorial(): Promise<PlanoConHistorial[]> {
    const [{ rows: filasPlanos }, { rows }] = await Promise.all([
      sql<FilaPlano>`
        SELECT pl.id AS plano_id, pl.nombre AS plano_nombre, pr.id AS proyecto_id, pr.nombre AS proyecto_nombre,
               c.id AS cliente_id, c.codigo_corto
          FROM planos pl
          JOIN proyectos pr ON pr.id = pl.proyecto_id
          JOIN clientes c ON c.id = pr.cliente_id
         WHERE c.estado = 'ACTIVO' AND pr.estado = 'ACTIVO'
         ORDER BY c.codigo_corto, pr.nombre, pl.nombre, pl.id
      `.execute(this.db),
      // Sin ORDER BY: ordenar cientos de miles de filas desborda work_mem y va a disco; cada plano se ordena abajo,
      // que son pocas visitas y estaciones por plano.
      sql<FilaEstacionVisita>`
        SELECT mv.plano_id, mv.visita_id, to_char(v.fecha, 'YYYY-MM-DD') AS fecha, to_char(v.hora, 'HH24:MI:SS') AS hora,
               mv.estacion_id, me.numero, me.tipo_estacion, mv.pos_x, mv.pos_y, mv.instalada,
               mv.reubicada_desde_x, mv.reubicada_desde_y, mv.inspeccion
          FROM mapa_visita_estaciones mv
          JOIN mapa_estaciones me ON me.id = mv.estacion_id
          JOIN visitas v ON v.id = mv.visita_id
          JOIN planos pl ON pl.id = mv.plano_id
          JOIN proyectos pr ON pr.id = pl.proyecto_id
          JOIN clientes c ON c.id = pr.cliente_id
         WHERE c.estado = 'ACTIVO' AND pr.estado = 'ACTIVO'
      `.execute(this.db),
    ]);

    const planos = new Map<string, PlanoConHistorial>(
      filasPlanos.map((f) => [
        f.plano_id,
        {
          planoId: f.plano_id,
          planoNombre: f.plano_nombre,
          proyectoId: f.proyecto_id,
          proyectoNombre: f.proyecto_nombre,
          clienteId: f.cliente_id,
          codigoCorto: f.codigo_corto,
          visitas: [],
        },
      ]),
    );
    const visitas = new Map<string, { plano: PlanoConHistorial; hora: string; visita: PlanoConHistorial['visitas'][number] }>();
    for (const f of rows) {
      const plano = planos.get(f.plano_id);
      if (!plano) continue;
      const clave = `${f.plano_id}:${f.visita_id}`;
      let registro = visitas.get(clave);
      if (!registro) {
        registro = { plano, hora: f.hora, visita: { id: f.visita_id, fecha: f.fecha, tecnico: '', eventos: [] } };
        visitas.set(clave, registro);
        plano.visitas.push(registro.visita);
      }
      registro.visita.eventos.push({
        estacionId: f.estacion_id,
        numero: f.numero,
        planoId: f.plano_id,
        tipoEstacion: f.tipo_estacion,
        posicion: { x: f.pos_x, y: f.pos_y },
        instalada: f.instalada,
        reubicadaDesde: f.reubicada_desde_x === null || f.reubicada_desde_y === null ? null : { x: f.reubicada_desde_x, y: f.reubicada_desde_y },
        inspeccion: f.inspeccion ? { ...f.inspeccion, fecha: f.fecha } : null,
      });
    }
    // El mismo orden que antes daba la consulta: visitas por fecha, hora e id; estaciones por número.
    const hora = new Map([...visitas.values()].map((r) => [r.visita, r.hora]));
    for (const plano of planos.values()) {
      plano.visitas.sort((a, b) => a.fecha.localeCompare(b.fecha) || hora.get(a)!.localeCompare(hora.get(b)!) || a.id.localeCompare(b.id));
      for (const visita of plano.visitas) visita.eventos.sort((a, b) => a.numero - b.numero);
    }
    // Solo los planos con alguna visita registrada, en el orden de cliente, sede y plano.
    return [...planos.values()].filter((p) => p.visitas.length > 0);
  }
}
