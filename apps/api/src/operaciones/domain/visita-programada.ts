import { CargoPersonal, EstadoTrabajo } from '@gafer/contracts';

/**
 * GAF-72 — reglas para programar, reprogramar y cancelar visitas desde la web.
 * Una regla rota es un dato inválido (400, señalando el campo) o un conflicto con el estado guardado (409).
 */
export class VisitaReglaError extends Error {
  constructor(
    message: string,
    readonly tipo: 'INVALIDA' | 'CONFLICTO',
    readonly campo?: string,
  ) {
    super(message);
    this.name = 'VisitaReglaError';
  }
}

/** Servicio contratado con el estado de su sede y su cliente, tal como se necesita para programarle visitas. */
export interface ServicioProgramable {
  servicioId: string;
  proyectoId: string;
  clienteId: string;
  estado: 'ACTIVO' | 'INACTIVO';
  estadoTrabajo: EstadoTrabajo;
  proyectoActivo: boolean;
  clienteActivo: boolean;
}

export interface TecnicoCandidato {
  id: string;
  cargo: CargoPersonal;
  estado: 'ACTIVO' | 'INACTIVO';
}

/**
 * Un servicio CONCLUIDO o CANCELADO ya no se atiende (GAF-99): reabrirlo es una decisión explícita en su ficha,
 * no un efecto de programarle una visita. PROGRAMADO y EJECUTADO sí la admiten: un servicio recurrente sigue
 * recibiendo visitas después de la primera inspección.
 */
export function exigirServicioProgramable(servicio: ServicioProgramable): void {
  if (servicio.estadoTrabajo === 'CONCLUIDO' || servicio.estadoTrabajo === 'CANCELADO') {
    throw new VisitaReglaError(
      `El servicio está ${servicio.estadoTrabajo.toLowerCase()}: no admite visitas. Reábralo desde su ficha antes de programar.`,
      'CONFLICTO',
    );
  }
  if (servicio.estado !== 'ACTIVO') throw new VisitaReglaError('El servicio está dado de baja: no admite visitas.', 'CONFLICTO');
  if (!servicio.proyectoActivo) throw new VisitaReglaError('La sede está dada de baja: no admite visitas.', 'CONFLICTO');
  if (!servicio.clienteActivo) throw new VisitaReglaError('El cliente está dado de baja: no admite visitas.', 'CONFLICTO');
}

/** El titular, si se indica, debe ser un técnico operador activo (decisión C12: solo ordena su agenda). */
export function exigirTitularValido(candidato: TecnicoCandidato | null): void {
  if (!candidato) throw new VisitaReglaError('El técnico titular no existe.', 'INVALIDA', 'tecnicoTitularId');
  if (candidato.cargo !== 'TECNICO_OPERADOR') {
    throw new VisitaReglaError('El técnico titular debe ser un técnico operador.', 'INVALIDA', 'tecnicoTitularId');
  }
  if (candidato.estado !== 'ACTIVO') throw new VisitaReglaError('El técnico titular está inactivo.', 'INVALIDA', 'tecnicoTitularId');
}

/** Se programa para hoy o después, con la fecha de Lima: una fecha pasada dejaría el servicio PENDIENTE al instante. */
export function exigirFechaProgramable(fecha: string, hoyLima: string): void {
  if (fecha < hoyLima) {
    throw new VisitaReglaError(`No se puede programar una visita en una fecha pasada (hoy es ${hoyLima}).`, 'INVALIDA', 'fecha');
  }
}

/**
 * Una visita con inspección vinculada o registro de campo (estado distinto de PENDIENTE o mapa registrado) ya no se
 * reprograma ni se cancela: cambiarla rompería lo que el técnico registró para esa fecha.
 */
export function exigirVisitaEditable(visita: { editable: boolean }): void {
  if (!visita.editable) {
    throw new VisitaReglaError(
      'La visita ya tiene una inspección iniciada: no se puede reprogramar, cambiar ni cancelar.',
      'CONFLICTO',
    );
  }
}
