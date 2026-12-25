export interface Periodo {
  desde: string;
  hasta: string;
}

/** Período por defecto de las vistas del panel: del primer día del mes en curso hasta hoy. */
export function periodoDelMes(hoy: string): Periodo {
  return { desde: `${hoy.slice(0, 8)}01`, hasta: hoy };
}

/** Un período sin ambas fechas o invertido no se consulta: el API lo rechazaría. */
export function periodoValido(p: Periodo): boolean {
  return p.desde !== '' && p.hasta !== '' && p.desde <= p.hasta;
}

export const MENSAJE_PERIODO_INVALIDO = 'Indique un período válido: la fecha final no puede ser anterior a la inicial.';

/** Alcance del período de los gráficos: mes, trimestre o año en curso, o los últimos N meses (spec §10.1). */
export type AlcancePeriodo = 'mes' | 'trimestre' | 'anio' | '3' | '6' | '12';

export const ALCANCES_PERIODO: Array<{ valor: AlcancePeriodo; texto: string }> = [
  { valor: 'mes', texto: 'Mes actual' },
  { valor: 'trimestre', texto: 'Trimestre actual' },
  { valor: 'anio', texto: 'Año actual' },
  { valor: '3', texto: 'Últimos 3 meses' },
  { valor: '6', texto: 'Últimos 6 meses' },
  { valor: '12', texto: 'Últimos 12 meses' },
];

/** Del primer día del alcance hasta hoy; los últimos N meses incluyen el mes en curso. */
export function periodoDelAlcance(hoy: string, alcance: AlcancePeriodo): Periodo {
  const [anio, mes] = hoy.split('-').map(Number);
  const primerDia = (a: number, m: number) => {
    const fecha = new Date(Date.UTC(a, m - 1, 1));
    return `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, '0')}-01`;
  };
  if (alcance === 'mes') return { desde: primerDia(anio, mes), hasta: hoy };
  if (alcance === 'trimestre') return { desde: primerDia(anio, mes - ((mes - 1) % 3)), hasta: hoy };
  if (alcance === 'anio') return { desde: `${anio}-01-01`, hasta: hoy };
  return { desde: primerDia(anio, mes - Number(alcance) + 1), hasta: hoy };
}
