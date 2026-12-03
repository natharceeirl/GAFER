import type { EstadoEstacionPlanilla } from '@gafer/contracts';

/** Nombre de cada estado de estación, en palabras completas. */
export const ETIQUETA_ESTADO_ESTACION: Record<EstadoEstacionPlanilla, string> = {
  SIN_ACTIVIDAD: 'Intacta',
  CON_CONSUMO: 'Con consumo',
  SIN_ACCESO: 'Sin acceso',
  EXTRAVIADA: 'Extraviada',
};

export interface ResumenEstaciones {
  total: number;
  intactas: number;
  conConsumo: number;
  sinAcceso: number;
  extraviadas: number;
  incompletas: number;
}

function plural(n: number, singular: string, pluralTexto: string): string {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

/** "5 estaciones · 3 intactas · 1 con consumo · 1 sin acceso · 0 extraviadas · 2 incompletas" */
export function textoLeyendaEstaciones(r: ResumenEstaciones): string {
  return [
    plural(r.total, 'estación', 'estaciones'),
    plural(r.intactas, 'intacta', 'intactas'),
    `${r.conConsumo} con consumo`,
    `${r.sinAcceso} sin acceso`,
    plural(r.extraviadas, 'extraviada', 'extraviadas'),
    plural(r.incompletas, 'incompleta', 'incompletas'),
  ].join(' · ');
}
