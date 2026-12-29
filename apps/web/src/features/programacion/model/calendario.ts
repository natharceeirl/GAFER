import type { FrecuenciaServicio } from '@gafer/contracts';
import { fechaCorta } from '../../../shared/lib/fecha';

/** Cada cuánto se repite: en días corridos o en meses calendario. PUNTUAL no se repite. */
type Intervalo = { dias: number } | { meses: number };

const INTERVALOS: Record<FrecuenciaServicio, Intervalo | null> = {
  DIARIA: { dias: 1 },
  SEMANAL: { dias: 7 },
  DECADAL: { dias: 10 },
  QUINCENAL: { dias: 15 },
  MENSUAL: { meses: 1 },
  BIMESTRAL: { meses: 2 },
  TRIMESTRAL: { meses: 3 },
  SEMESTRAL: { meses: 6 },
  ANUAL: { meses: 12 },
  PUNTUAL: null,
};

/** Máximo de fechas por envío: cubre un año semanal (53) sin lanzar cientos de altas de una frecuencia diaria. */
export const MAXIMO_FECHAS = 60;
const MESES_MAXIMOS = 12;

const mesVisible = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const diaVisible = new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeZone: 'UTC' });
const diaSemana = new Intl.DateTimeFormat('es-PE', { weekday: 'long', timeZone: 'UTC' });

function fechaUtc(fecha: string): Date {
  return new Date(`${fecha}T00:00:00Z`);
}

function fechaIso(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

export function primerDiaDelMes(fecha: string, desplazamiento = 0): string {
  const inicio = fechaUtc(`${fecha.slice(0, 7)}-01`);
  inicio.setUTCMonth(inicio.getUTCMonth() + desplazamiento);
  return fechaIso(inicio);
}

export function ultimoDiaDelMes(fecha: string): string {
  const fin = fechaUtc(primerDiaDelMes(fecha));
  fin.setUTCMonth(fin.getUTCMonth() + 1, 0);
  return fechaIso(fin);
}

export function etiquetaMes(fecha: string): string {
  return mesVisible.format(fechaUtc(fecha));
}

/** Día completo para lectores de pantalla: «lunes, 28 de diciembre de 2026». */
export function etiquetaDia(fecha: string): string {
  return diaVisible.format(fechaUtc(fecha));
}

/** Día en pantalla cuando importa el día de la semana: «lunes, 28 dic 2026». */
export function etiquetaDiaCorta(fecha: string): string {
  return `${diaSemana.format(fechaUtc(fecha))}, ${fechaCorta(fecha)}`;
}

/** Semanas de lunes a domingo, con espacios vacíos fuera del mes. */
export function semanasDelMes(mes: string): Array<Array<string | null>> {
  const inicio = primerDiaDelMes(mes);
  const fin = Number(ultimoDiaDelMes(mes).slice(8));
  const primerDia = (fechaUtc(inicio).getUTCDay() + 6) % 7;
  const filas = Math.ceil((primerDia + fin) / 7);
  return Array.from({ length: filas }, (_, semana) => Array.from({ length: 7 }, (_, columna) => {
    const dia = semana * 7 + columna - primerDia + 1;
    return dia >= 1 && dia <= fin ? `${inicio.slice(0, 7)}-${String(dia).padStart(2, '0')}` : null;
  }));
}

export function esFechaValida(fecha: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const dia = fechaUtc(fecha);
  return !Number.isNaN(dia.getTime()) && fechaIso(dia) === fecha;
}

/** Mismo día `meses` después; si ese mes es más corto, su último día (31 ene → 28 feb). */
function sumarMeses(fecha: string, meses: number): string {
  const ultimo = ultimoDiaDelMes(primerDiaDelMes(fecha, meses));
  return `${ultimo.slice(0, 8)}${String(Math.min(Number(fecha.slice(8)), Number(ultimo.slice(8)))).padStart(2, '0')}`;
}

/** Repetición número `n` contada siempre desde el inicio, para que un mes corto no corra las fechas siguientes. */
function repeticion(inicio: string, intervalo: Intervalo, n: number): string {
  if ('meses' in intervalo) return sumarMeses(inicio, intervalo.meses * n);
  const dia = fechaUtc(inicio);
  dia.setUTCDate(dia.getUTCDate() + intervalo.dias * n);
  return fechaIso(dia);
}

/** Última fecha que se puede elegir en «Programar hasta»: doce meses desde el inicio. */
export function limiteProgramacion(inicio: string): string {
  return sumarMeses(inicio, MESES_MAXIMOS);
}

/** Fin propuesto: el último día del mes de inicio o, si en ese mes no cabe otra visita, la segunda fecha. */
export function hastaPredeterminado(inicio: string, frecuencia: FrecuenciaServicio): string {
  const intervalo = INTERVALOS[frecuencia];
  if (!intervalo) return inicio;
  const segunda = repeticion(inicio, intervalo, 1);
  const finDeMes = ultimoDiaDelMes(inicio);
  return segunda > finDeMes ? segunda : finDeMes;
}

export interface FechasPrevistas {
  fechas: string[];
  /** Primera fecha que ya no entra (por «Programar hasta» o por el máximo); null si el servicio no se repite. */
  siguiente: string | null;
  /** true si dentro del rango había más fechas que el máximo por envío. */
  recortada: boolean;
}

/** Todas las repeticiones desde el inicio hasta `hasta`, ambos inclusive, con un máximo por envío. */
export function fechasPorFrecuencia(inicio: string, frecuencia: FrecuenciaServicio, hasta: string): FechasPrevistas {
  if (!esFechaValida(inicio) || !esFechaValida(hasta) || hasta < inicio) return { fechas: [], siguiente: null, recortada: false };
  const intervalo = INTERVALOS[frecuencia];
  if (!intervalo) return { fechas: [inicio], siguiente: null, recortada: false };

  const fechas: string[] = [];
  let siguiente = inicio;
  while (siguiente <= hasta && fechas.length < MAXIMO_FECHAS) {
    fechas.push(siguiente);
    siguiente = repeticion(inicio, intervalo, fechas.length);
  }
  return { fechas, siguiente, recortada: siguiente <= hasta };
}

/** Cómo se calculan las fechas, en una frase para quien programa. */
export function explicacionFrecuencia(frecuencia: FrecuenciaServicio): string {
  const intervalo = INTERVALOS[frecuencia];
  if (!intervalo) return 'El servicio es puntual: se atiende una sola vez, por eso solo se programa la fecha elegida.';
  if ('dias' in intervalo) {
    return `Se programa una visita ${intervalo.dias === 1 ? 'cada día' : `cada ${intervalo.dias} días`}, contando desde la fecha de inicio.`;
  }
  const cada = intervalo.meses === 1 ? 'cada mes' : intervalo.meses === 12 ? 'cada año' : `cada ${intervalo.meses} meses`;
  return `Se programa una visita ${cada}, el mismo día del mes que la fecha de inicio (o el último día, si el mes es más corto).`;
}
