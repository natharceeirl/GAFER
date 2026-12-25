/**
 * Envío de cada servicio al servidor: qué visita se atiende, qué inspección le corresponde en el servidor y si ya se
 * puede cerrar. El cierre (POST /operaciones/inspecciones/:id/cerrar) es el último paso del envío: se pide al
 * finalizar la última sección abierta del servicio y el sincronizador lo ejecuta cuando todo lo demás llegó.
 *
 * Estados del cierre:
 * - SIN_SOLICITAR: el servicio se está atendiendo (o se reabrió para corregir una observación).
 * - ESPERANDO_SECCIONES: ya se finalizó una sección, pero queda otra abierta (acta DRT o formulario de campo).
 * - PENDIENTE: no queda nada abierto; se cierra en el servidor apenas se envíe todo lo demás.
 * - CERRADO: el servidor confirmó el cierre.
 */
import type { CerrarInspeccion } from '@gafer/contracts';
import type { SqliteDatabasePort } from '../../../shared/db/sqlite/database-port';
import { obtenerBaseDeDatos } from '../../../shared/db/sqlite';

export type EstadoCierreServicio = 'SIN_SOLICITAR' | 'ESPERANDO_SECCIONES' | 'PENDIENTE' | 'CERRADO';

export interface EnvioServicio {
  servicioId: string;
  usuarioId: string | null;
  visitaId: string | null;
  inspeccionId: string | null;
  cierre: EstadoCierreServicio;
  /** Insumos aplicados y equipos usados que el cierre congela en el informe (del formulario de campo). */
  datosCierre: CerrarInspeccion | null;
  /** Aviso para el técnico y la oficina sobre el cierre (por ejemplo, insumos que el servidor no conoce). */
  avisoCierre: string | null;
  intentosCierre: number;
  ultimoError: string | null;
  actualizadoEn: string;
}

interface FilaEnvioServicio {
  servicio_id: string;
  usuario_id: string | null;
  visita_id: string | null;
  inspeccion_id: string | null;
  cierre: string;
  cierre_payload_json: string | null;
  aviso_cierre: string | null;
  intentos_cierre: number;
  ultimo_error: string | null;
  actualizado_en: string;
}

function mapear(fila: FilaEnvioServicio): EnvioServicio {
  return {
    servicioId: fila.servicio_id,
    usuarioId: fila.usuario_id,
    visitaId: fila.visita_id,
    inspeccionId: fila.inspeccion_id,
    cierre: fila.cierre as EstadoCierreServicio,
    datosCierre: leerDatosCierre(fila.cierre_payload_json),
    avisoCierre: fila.aviso_cierre ?? null,
    intentosCierre: Number(fila.intentos_cierre ?? 0),
    ultimoError: fila.ultimo_error,
    actualizadoEn: fila.actualizado_en,
  };
}

function leerDatosCierre(json: string | null): CerrarInspeccion | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as CerrarInspeccion;
  } catch {
    return null;
  }
}

export class EnviosServicioRepository {
  /** Acepta la base o una transacción en curso (así el cierre se pide en la misma transacción que el encolado). */
  constructor(private readonly db?: SqliteDatabasePort) {}

  private getDb(): SqliteDatabasePort {
    return this.db ?? obtenerBaseDeDatos();
  }

  async obtener(servicioId: string): Promise<EnvioServicio | null> {
    const fila = await this.getDb().getFirstAsync<FilaEnvioServicio>(
      `SELECT * FROM envios_servicio WHERE servicio_id = ?;`,
      [servicioId],
    );
    return fila ? mapear(fila) : null;
  }

  /** Todos los envíos registrados en el teléfono (uno por servicio). */
  async listar(): Promise<EnvioServicio[]> {
    const filas = await this.getDb().getAllAsync<FilaEnvioServicio>(`SELECT * FROM envios_servicio;`);
    return filas.map(mapear);
  }

  /**
   * Al abrir la atención: recuerda la visita (null si es atención en sede sin visita). Un cierre pendiente o una
   * sección ya finalizada no se tocan: lo que espera envío no se pierde por volver a abrir el servicio.
   */
  async registrarAtencion(
    servicioId: string,
    datos: { usuarioId?: string | null; visitaId: string | null },
  ): Promise<void> {
    const ahora = new Date().toISOString();
    await this.getDb().runAsync(
      `INSERT INTO envios_servicio (servicio_id, usuario_id, visita_id, inspeccion_id, cierre, actualizado_en)
       VALUES (?, ?, ?, NULL, 'SIN_SOLICITAR', ?)
       ON CONFLICT(servicio_id) DO UPDATE SET
         usuario_id = excluded.usuario_id,
         inspeccion_id = CASE
           WHEN envios_servicio.cierre = 'CERRADO' THEN NULL
           WHEN envios_servicio.visita_id IS excluded.visita_id THEN envios_servicio.inspeccion_id
           ELSE NULL END,
         cierre_payload_json = CASE WHEN envios_servicio.cierre = 'CERRADO' THEN NULL ELSE envios_servicio.cierre_payload_json END,
         aviso_cierre = CASE WHEN envios_servicio.cierre = 'CERRADO' THEN NULL ELSE envios_servicio.aviso_cierre END,
         visita_id = excluded.visita_id,
         cierre = 'SIN_SOLICITAR',
         intentos_cierre = 0,
         ultimo_error = NULL,
         actualizado_en = excluded.actualizado_en
       WHERE envios_servicio.cierre NOT IN ('PENDIENTE', 'ESPERANDO_SECCIONES');`,
      [servicioId, datos.usuarioId ?? null, datos.visitaId, ahora],
    );
  }

  /** Se finalizó una sección del servicio (acta DRT o formulario de campo) y quedó en la cola de envío. */
  async registrarSeccionFinalizada(
    servicioId: string,
    usuarioId: string,
    opciones: { quedanSeccionesAbiertas: boolean; datosCierre?: CerrarInspeccion; avisoCierre?: string | null },
  ): Promise<void> {
    const cierre: EstadoCierreServicio = opciones.quedanSeccionesAbiertas ? 'ESPERANDO_SECCIONES' : 'PENDIENTE';
    // Los datos del cierre los aporta el formulario de campo; finalizar el acta DRT no los borra.
    await this.getDb().runAsync(
      `INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, cierre_payload_json, aviso_cierre, actualizado_en)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(servicio_id) DO UPDATE SET
         usuario_id = excluded.usuario_id,
         cierre = excluded.cierre,
         aviso_cierre = CASE WHEN excluded.cierre_payload_json IS NULL THEN envios_servicio.aviso_cierre
           ELSE excluded.aviso_cierre END,
         cierre_payload_json = COALESCE(excluded.cierre_payload_json, envios_servicio.cierre_payload_json),
         intentos_cierre = 0,
         ultimo_error = NULL,
         actualizado_en = excluded.actualizado_en;`,
      [
        servicioId,
        usuarioId,
        cierre,
        opciones.datosCierre ? JSON.stringify(opciones.datosCierre) : null,
        opciones.avisoCierre ?? null,
        new Date().toISOString(),
      ],
    );
  }

  /**
   * Al descartar lo que quedaba abierto: si ya se finalizó otra sección, el servicio se cierra con lo enviado.
   * Devuelve true si quedó un cierre pendiente.
   */
  async solicitarCierreSiHayEnviado(servicioId: string): Promise<boolean> {
    const r = await this.getDb().runAsync(
      `UPDATE envios_servicio SET cierre = 'PENDIENTE', actualizado_en = ?
       WHERE servicio_id = ? AND cierre IN ('ESPERANDO_SECCIONES', 'PENDIENTE');`,
      [new Date().toISOString(), servicioId],
    );
    return r.changes > 0;
  }

  async guardarInspeccion(servicioId: string, inspeccionId: string): Promise<void> {
    await this.getDb().runAsync(
      `UPDATE envios_servicio SET inspeccion_id = ?, actualizado_en = ? WHERE servicio_id = ?;`,
      [inspeccionId, new Date().toISOString(), servicioId],
    );
  }

  async listarCierresPendientes(): Promise<string[]> {
    const filas = await this.getDb().getAllAsync<{ servicio_id: string }>(
      `SELECT servicio_id FROM envios_servicio WHERE cierre = 'PENDIENTE' ORDER BY actualizado_en ASC;`,
    );
    return filas.map((f) => f.servicio_id);
  }

  /**
   * Servicios que en este teléfono ya no se editan: esperan el cierre o el servidor ya lo confirmó. Con `desde` (ISO),
   * un cierre confirmado antes de esa marca es de una visita anterior y no cuenta: el servicio se puede atender de nuevo.
   */
  async listarCerradosEnTelefono(desde?: string): Promise<string[]> {
    const filas = await this.getDb().getAllAsync<{ servicio_id: string }>(
      `SELECT servicio_id FROM envios_servicio
       WHERE cierre = 'PENDIENTE' OR (cierre = 'CERRADO' AND (? IS NULL OR actualizado_en >= ?))
       ORDER BY actualizado_en ASC;`,
      [desde ?? null, desde ?? null],
    );
    return filas.map((f) => f.servicio_id);
  }

  /** El servidor confirmó el cierre. `aviso` queda visible en la tarjeta del servicio cerrado. */
  async marcarCerrado(servicioId: string, aviso?: string): Promise<void> {
    await this.getDb().runAsync(
      `UPDATE envios_servicio
       SET cierre = 'CERRADO', ultimo_error = NULL, aviso_cierre = COALESCE(?, aviso_cierre), actualizado_en = ?
       WHERE servicio_id = ?;`,
      [aviso ?? null, new Date().toISOString(), servicioId],
    );
  }

  /** Avisos de cierre por servicio (para mostrarlos en las tarjetas de servicios cerrados). */
  async listarAvisosCierre(): Promise<Record<string, string>> {
    const filas = await this.getDb().getAllAsync<{ servicio_id: string; aviso_cierre: string }>(
      `SELECT servicio_id, aviso_cierre FROM envios_servicio WHERE aviso_cierre IS NOT NULL;`,
    );
    return Object.fromEntries(filas.map((f) => [f.servicio_id, f.aviso_cierre]));
  }

  async registrarFalloCierre(servicioId: string, motivo: string): Promise<void> {
    await this.getDb().runAsync(
      `UPDATE envios_servicio
       SET intentos_cierre = intentos_cierre + 1, ultimo_error = ?, actualizado_en = ?
       WHERE servicio_id = ?;`,
      [motivo, new Date().toISOString(), servicioId],
    );
  }

  /** Un servicio OBSERVADO vuelve a editarse como borrador; al finalizarlo se reenvía y se cierra otra vez. */
  async reabrirParaCorreccion(
    servicioId: string,
    datos: { usuarioId: string; inspeccionId: string; visitaId: string | null },
  ): Promise<void> {
    await this.getDb().runAsync(
      `INSERT INTO envios_servicio (servicio_id, usuario_id, visita_id, inspeccion_id, cierre, actualizado_en)
       VALUES (?, ?, ?, ?, 'SIN_SOLICITAR', ?)
       ON CONFLICT(servicio_id) DO UPDATE SET
         usuario_id = excluded.usuario_id,
         visita_id = excluded.visita_id,
         inspeccion_id = excluded.inspeccion_id,
         cierre = 'SIN_SOLICITAR',
         intentos_cierre = 0,
         ultimo_error = NULL,
         actualizado_en = excluded.actualizado_en;`,
      [servicioId, datos.usuarioId, datos.visitaId, datos.inspeccionId, new Date().toISOString()],
    );
  }
}
