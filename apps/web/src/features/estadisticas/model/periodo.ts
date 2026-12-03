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
