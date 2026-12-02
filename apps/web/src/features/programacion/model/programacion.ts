import type { VisitaActualizacion, VisitaProgramacion, VisitaProgramada, VisitaRegistro } from '@gafer/contracts';
import type { ServicioContratado } from '../../cliente-expediente/model/servicio-mapper';

export type { EstadoCampo, VisitaProgramacion, VisitaProgramada } from '@gafer/contracts';

export interface DatosVisita {
  clienteId: string;
  proyectoId: string;
  servicioId: string;
  fecha: string;
  hora: string;
  /** Vacío: sin titular. */
  tecnicoTitularId: string;
  observaciones: string;
}

/** Lo que se puede cambiar de una visita ya programada. */
export interface DatosEdicion {
  fecha: string;
  hora: string;
  /** Vacío: sin titular. */
  tecnicoTitularId: string;
}

const OBLIGATORIO = 'Campo obligatorio.';
const FECHA_PASADA = 'No se puede programar una visita en una fecha pasada.';
const HORA = /^\d{2}:\d{2}$/;

export function validarVisita(d: DatosVisita, hoy: string): Partial<Record<keyof DatosVisita, string>> {
  const e: Partial<Record<keyof DatosVisita, string>> = {};
  if (d.clienteId === '' || d.proyectoId === '') e.proyectoId = 'Seleccione el cliente y la sede.';
  if (d.servicioId === '') e.servicioId = OBLIGATORIO;
  if (d.fecha === '') e.fecha = OBLIGATORIO;
  else if (d.fecha < hoy) e.fecha = FECHA_PASADA;
  if (!HORA.test(d.hora)) e.hora = OBLIGATORIO;
  return e;
}

/** Cuerpo de `POST /operaciones/visitas`: el cliente y la sede los toma el servidor del servicio. */
export function registroDeVisita(d: DatosVisita): VisitaRegistro {
  const observaciones = d.observaciones.trim();
  return {
    servicioId: d.servicioId,
    fecha: d.fecha,
    hora: d.hora,
    tecnicoTitularId: d.tecnicoTitularId === '' ? null : d.tecnicoTitularId,
    ...(observaciones ? { observaciones } : {}),
  };
}

/** Una visita vencida puede cambiar de titular sin moverla: solo una fecha nueva debe ser de hoy en adelante. */
export function validarEdicion(e: DatosEdicion, original: VisitaProgramacion, hoy: string): Partial<Record<keyof DatosEdicion, string>> {
  const errores: Partial<Record<keyof DatosEdicion, string>> = {};
  if (e.fecha === '') errores.fecha = OBLIGATORIO;
  else if (e.fecha !== original.fecha && e.fecha < hoy) errores.fecha = FECHA_PASADA;
  if (!HORA.test(e.hora)) errores.hora = OBLIGATORIO;
  return errores;
}

/** Cuerpo de `PATCH /operaciones/visitas/:id` con solo lo que cambió; null si no cambió nada. */
export function cambiosDeVisita(original: VisitaProgramacion, e: DatosEdicion): VisitaActualizacion | null {
  const cambios: VisitaActualizacion = {};
  if (e.fecha !== original.fecha) cambios.fecha = e.fecha;
  if (e.hora !== original.hora) cambios.hora = e.hora;
  const titular = e.tecnicoTitularId === '' ? null : e.tecnicoTitularId;
  if (titular !== original.tecnicoTitularId) cambios.tecnicoTitularId = titular;
  return Object.keys(cambios).length > 0 ? cambios : null;
}

/** Un servicio admite visitas si está activo y no concluido ni cancelado (el servidor aplica la misma regla). */
export function serviciosProgramables(servicios: ServicioContratado[]): ServicioContratado[] {
  return servicios.filter((s) => s.estado === 'ACTIVO' && s.estadoTrabajo !== 'CONCLUIDO' && s.estadoTrabajo !== 'CANCELADO');
}

/** Visitas de una fecha ordenadas por hora (lo usan el tablero y la vista del técnico de ejemplo). */
export function agendaDelDia<T extends Pick<VisitaProgramada, 'fecha' | 'hora'>>(visitas: T[], fecha: string): T[] {
  return visitas.filter((v) => v.fecha === fecha).sort((a, b) => a.hora.localeCompare(b.hora));
}
