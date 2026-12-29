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

/**
 * "5 estaciones · 3 intactas · 1 con consumo · 1 incompleta". Los estados cuentan solo estaciones completas;
 * las incompletas solo suman en "incompletas". Los conteos en cero no se muestran.
 */
export function textoLeyendaEstaciones(r: ResumenEstaciones): string {
  const partes = [plural(r.total, 'estación', 'estaciones')];
  if (r.intactas > 0) partes.push(plural(r.intactas, 'intacta', 'intactas'));
  if (r.conConsumo > 0) partes.push(`${r.conConsumo} con consumo`);
  if (r.sinAcceso > 0) partes.push(`${r.sinAcceso} sin acceso`);
  if (r.extraviadas > 0) partes.push(plural(r.extraviadas, 'extraviada', 'extraviadas'));
  if (r.incompletas > 0) partes.push(plural(r.incompletas, 'incompleta', 'incompletas'));
  return partes.join(' · ');
}

/** El ejemplo acompaña a lo que se pregunta: no se sugiere una tapa rota cuando falta el motivo de acceso. */
export function ejemploObservacion(est: { estado?: string | null; estadoFisico?: string | null }): string {
  if (est.estado === 'SIN_ACCESO') return 'Ej. Área cerrada con llave';
  if (est.estado === 'EXTRAVIADA') return 'Ej. No está en su lugar; se avisó al encargado';
  return 'Ej. Tapa rota por golpe de montacargas';
}
