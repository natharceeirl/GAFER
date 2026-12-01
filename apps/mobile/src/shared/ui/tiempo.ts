/**
 * Cálculos de hora y fecha de los selectores (GAF-118). Sin dependencias nativas: se prueban en Node.
 * Formato único: hora "HH:MM" (24 h) y fecha "AAAA-MM-DD", como pide el contrato del acta.
 */

const RE_HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

export function esHoraValida(valor: string | undefined): valor is string {
  return typeof valor === 'string' && RE_HORA.test(valor);
}

/** Suma o resta minutos a una hora "HH:MM", dando la vuelta a las 24 h. Si la hora no es válida parte de las 00:00. */
export function ajustarHora(valor: string | undefined, deltaMinutos: number): string {
  const [h, m] = esHoraValida(valor) ? valor.split(':').map(Number) : [0, 0];
  const total = (((h * 60 + m + deltaMinutos) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function horaAhora(ahora: Date = new Date()): string {
  return `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
}

export function esFechaValida(valor: string | undefined): valor is string {
  if (typeof valor !== 'string') return false;
  const m = RE_FECHA.exec(valor);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(anio, mes - 1, dia);
  return d.getFullYear() === anio && d.getMonth() === mes - 1 && d.getDate() === dia;
}

function aIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Fecha local de hoy (no UTC: por la tarde en Perú UTC ya es el día siguiente). */
export function fechaHoy(ahora: Date = new Date()): string {
  return aIso(ahora);
}

/** Suma o resta días a una fecha "AAAA-MM-DD". Si la fecha no es válida parte de hoy. */
export function ajustarFecha(valor: string | undefined, deltaDias: number, ahora: Date = new Date()): string {
  const base = esFechaValida(valor) ? valor : fechaHoy(ahora);
  const [anio, mes, dia] = base.split('-').map(Number);
  return aIso(new Date(anio, mes - 1, dia + deltaDias));
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** "lun 30 nov 2026": se lee de un vistazo, sin interpretar guiones. */
export function fechaLegible(valor: string | undefined): string {
  if (!esFechaValida(valor)) return '';
  const [anio, mes, dia] = valor.split('-').map(Number);
  const d = new Date(anio, mes - 1, dia);
  return `${DIAS[d.getDay()]} ${dia} ${MESES[mes - 1]} ${anio}`;
}

/** "HH:MM" como fecha de hoy a esa hora (para abrir el reloj del sistema en el valor actual). */
export function horaADate(valor: string | undefined, ahora: Date = new Date()): Date {
  const [h, m] = esHoraValida(valor) ? valor.split(':').map(Number) : [ahora.getHours(), ahora.getMinutes()];
  return new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), h, m);
}

/** Hora local "HH:MM" de una fecha elegida en el reloj del sistema. */
export function dateAHora(d: Date): string {
  return horaAhora(d);
}

/** "AAAA-MM-DD" como fecha local (para abrir el calendario del sistema en el valor actual). */
export function fechaADate(valor: string | undefined, ahora: Date = new Date()): Date {
  const base = esFechaValida(valor) ? valor : fechaHoy(ahora);
  const [anio, mes, dia] = base.split('-').map(Number);
  return new Date(anio, mes - 1, dia);
}

/** Fecha local "AAAA-MM-DD" de una fecha elegida en el calendario del sistema. */
export function dateAFecha(d: Date): string {
  return fechaHoy(d);
}
