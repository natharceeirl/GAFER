const dos = (n: number) => String(n).padStart(2, '0');

/** Fecha local YYYY-MM-DD, desplazada en días si se indica. */
export function fechaLocal(desplazamientoDias = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + desplazamientoDias);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

const ZONA_LIMA = 'America/Lima';
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Fecha y hora de Lima de un instante, como `YYYY-MM-DDTHH:mm`: se compara como texto con una fecha y hora del API. */
export function fechaHoraLima(instante: Date): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_LIMA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instante);
  const parte = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${parte('year')}-${parte('month')}-${parte('day')}T${parte('hour')}:${parte('minute')}`;
}

/** Día anterior a una fecha `YYYY-MM-DD`, sin depender de la zona horaria del navegador. */
function diaAnterior(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number);
  const previo = new Date(Date.UTC(a, m - 1, d - 1));
  return `${previo.getUTCFullYear()}-${dos(previo.getUTCMonth() + 1)}-${dos(previo.getUTCDate())}`;
}

/**
 * Fecha de lista en español y corta: «Hoy», «Ayer» o «3 dic 2026». Acepta `YYYY-MM-DD` o un instante ISO (que se lee
 * en la fecha de Lima); cualquier otro texto se devuelve tal cual.
 */
export function fechaCorta(fecha: string, hoy: string): string {
  const instante = fecha.length > 10 ? new Date(fecha) : null;
  const dia = instante && !Number.isNaN(instante.getTime()) ? fechaHoraLima(instante).slice(0, 10) : fecha;
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  if (!partes) return fecha;
  if (dia === hoy) return 'Hoy';
  if (dia === diaAnterior(hoy)) return 'Ayer';
  return `${Number(partes[3])} ${MESES_CORTOS[Number(partes[2]) - 1]} ${partes[1]}`;
}
