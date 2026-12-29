import type { ColorAura, EstadoCampo, VisitaActualizacion, VisitaProgramacion, VisitaRegistro } from '@gafer/contracts';
import type { ServicioContratado } from '../../cliente-expediente/model/servicio-mapper';

export type { EstadoCampo, VisitaProgramacion, VisitaProgramada } from '@gafer/contracts';

export const ESTADOS_VISITA: Record<EstadoCampo, { etiqueta: string; color: ColorAura }> = {
  PENDIENTE: { etiqueta: 'Pendiente', color: 'SIN_COLOR' },
  EN_CURSO: { etiqueta: 'En curso', color: 'AMARILLO' },
  EN_REVISION: { etiqueta: 'En revisión', color: 'VERDE' },
};

export type EstadoEnCalendario = EstadoCampo | 'ATRASADA';

/** En el calendario, una visita que sigue pendiente después de su fecha se muestra como atrasada. */
export function estadoEnCalendario({ fecha, estadoCampo }: Pick<VisitaProgramacion, 'fecha' | 'estadoCampo'>, hoy: string): EstadoEnCalendario {
  return estadoCampo === 'PENDIENTE' && fecha < hoy ? 'ATRASADA' : estadoCampo;
}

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

type VisitaParaDuplicados = Pick<VisitaProgramacion, 'servicioId' | 'fecha' | 'hora'> & { estado?: string };

export function fechasYaProgramadas(
  visitas: readonly VisitaParaDuplicados[],
  { servicioId, hora }: Pick<DatosVisita, 'servicioId' | 'hora'>,
): Set<string> {
  // El API actual elimina las canceladas. Si el listado incluye un estado de cancelación, se omite también.
  return new Set(visitas.filter((v) => v.estado !== 'CANCELADA' && v.servicioId === servicioId && v.hora === hora).map((v) => v.fecha));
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

/** Cliente, sede y servicio que llegan ya elegidos a Programación (p. ej. desde el resumen del alta rápida). */
export interface PreseleccionVisita {
  clienteId: string;
  proyectoId: string;
  servicioId: string | null;
}
