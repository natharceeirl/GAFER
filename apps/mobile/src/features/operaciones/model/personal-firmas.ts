/**
 * Personal que ejecutó el servicio (nombre, cargo y DNI) y firmas del acta (GAFER, B4).
 * Las actas reales listan al personal con cargo y DNI y llevan tres firmas: cliente, técnico responsable y
 * supervisor de campo. El formulario conserva `personal` (solo nombres) por compatibilidad y suma el detalle.
 */
import type { FormularioCampo } from './formulario-campo';

export interface IntegrantePersonal {
  nombre: string;
  cargo: string;
  /** 8 dígitos. Vacío mientras no se haya escrito. */
  dni: string;
}

export const CARGO_TECNICO = 'Técnico';
export const CARGO_SUPERVISOR = 'Supervisor de campo';
export const CARGO_AYUDANTE = 'Ayudante';
/** Cargos que se ofrecen como botones; cualquier otro texto se escribe a mano. */
export const CARGOS_PERSONAL: readonly string[] = [CARGO_TECNICO, CARGO_SUPERVISOR, CARGO_AYUDANTE];

const REGEX_DNI = /^\d{8}$/;

export function esDniValido(dni: string | null | undefined): boolean {
  return REGEX_DNI.test((dni ?? '').trim());
}

/** Deja solo dígitos (máximo 8): lo que se escribe o se pega en el campo de DNI. */
export function limpiarDni(texto: string): string {
  return texto.replace(/\D/g, '').slice(0, 8);
}

export function esCargoSupervisor(cargo: string | null | undefined): boolean {
  return (cargo ?? '').trim().toLowerCase().startsWith('supervisor');
}

/** Cargo con el que se prellena al técnico que inició sesión, según su rol en el sistema. */
export function cargoDesdeRolSesion(rol: string | null | undefined): string {
  return rol === 'SUPERVISOR' ? CARGO_SUPERVISOR : CARGO_TECNICO;
}

/** Integrantes del servicio; un formulario viejo (solo nombres) los muestra con cargo y DNI por completar. */
export function integrantesDe(f: Pick<FormularioCampo, 'personal' | 'personalDetalle'>): IntegrantePersonal[] {
  if (f.personalDetalle) return f.personalDetalle;
  return f.personal.map((nombre) => ({ nombre, cargo: '', dni: '' }));
}

/** Guarda los integrantes y mantiene `personal` (nombres) en sintonía. */
export function conIntegrantes(f: FormularioCampo, integrantes: IntegrantePersonal[]): FormularioCampo {
  return { ...f, personalDetalle: integrantes, personal: integrantes.map((i) => i.nombre) };
}

export function hayIntegranteSupervisor(f: Pick<FormularioCampo, 'personal' | 'personalDetalle'>): boolean {
  return integrantesDe(f).some((i) => esCargoSupervisor(i.cargo));
}

/** Quién firma como técnico responsable: el primer integrante con cargo Técnico, o el primero de la lista. */
export function tecnicoResponsableDe(f: Pick<FormularioCampo, 'personal' | 'personalDetalle'>): IntegrantePersonal | null {
  const lista = integrantesDe(f);
  return lista.find((i) => i.cargo.trim() === CARGO_TECNICO) ?? lista[0] ?? null;
}

export function supervisorDe(f: Pick<FormularioCampo, 'personal' | 'personalDetalle'>): IntegrantePersonal | null {
  return integrantesDe(f).find((i) => esCargoSupervisor(i.cargo)) ?? null;
}

/** Primer problema del personal (cargo o DNI de algún integrante), o null si todo está completo. */
export function problemaDePersonal(integrantes: readonly IntegrantePersonal[]): string | null {
  if (integrantes.some((i) => !i.cargo.trim())) return 'Indique el cargo de cada integrante del personal.';
  if (integrantes.some((i) => !esDniValido(i.dni))) return 'El DNI de cada integrante debe tener 8 dígitos.';
  return null;
}

/**
 * Prellena cargo y DNI del técnico que inició sesión. Solo toca un campo si está vacío o si todavía tiene el valor
 * con el que se prellenó desde la sesión (`deSesion`): lo que el técnico escribió nunca se pisa.
 * Devuelve el mismo objeto si no hay nada que completar.
 */
export function prellenarTecnico(
  f: FormularioCampo,
  nombreTecnico: string,
  porDefecto: { cargo?: string; dni?: string },
  deSesion: { cargo?: string; dni?: string } = {},
): FormularioCampo {
  const cargo = porDefecto.cargo?.trim() ?? '';
  const dni = esDniValido(porDefecto.dni) ? (porDefecto.dni as string).trim() : '';
  let cambio = false;
  const lista = integrantesDe(f).map((i) => {
    if (i.nombre !== nombreTecnico) return i;
    const siguiente = { ...i };
    if (cargo && (!i.cargo.trim() || i.cargo === deSesion.cargo)) siguiente.cargo = cargo;
    if (dni && (!i.dni.trim() || i.dni === deSesion.dni)) siguiente.dni = dni;
    if (siguiente.cargo !== i.cargo || siguiente.dni !== i.dni) cambio = true;
    return siguiente;
  });
  return cambio ? conIntegrantes(f, lista) : f;
}
