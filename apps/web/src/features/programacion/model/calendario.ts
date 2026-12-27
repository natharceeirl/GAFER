import type { FrecuenciaServicio } from '@gafer/contracts';

const DIAS_POR_FRECUENCIA: Record<FrecuenciaServicio, number | null> = {
  DIARIA: 1,
  SEMANAL: 7,
  DECADAL: 10,
  QUINCENAL: 15,
  MENSUAL: null,
  BIMESTRAL: null,
  TRIMESTRAL: null,
  SEMESTRAL: null,
  ANUAL: null,
  PUNTUAL: null,
};

const mesVisible = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const diaVisible = new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeZone: 'UTC' });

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

export function etiquetaDia(fecha: string): string {
  return diaVisible.format(fechaUtc(fecha));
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

/** Incluye el día de inicio y solo las repeticiones dentro de su mes. */
export function fechasPorFrecuencia(inicio: string, frecuencia: FrecuenciaServicio): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return [];
  const dia = fechaUtc(inicio);
  if (Number.isNaN(dia.getTime()) || fechaIso(dia) !== inicio) return [];

  const intervalo = DIAS_POR_FRECUENCIA[frecuencia];
  if (intervalo == null) return [inicio];

  const fechas: string[] = [];
  const mes = dia.getUTCMonth();
  while (dia.getUTCMonth() === mes) {
    fechas.push(fechaIso(dia));
    dia.setUTCDate(dia.getUTCDate() + intervalo);
  }
  return fechas;
}
