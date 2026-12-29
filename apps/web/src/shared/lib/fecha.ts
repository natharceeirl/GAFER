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

/** `YYYY-MM-DD` como «28 dic»; cualquier otro texto se devuelve tal cual. */
export function diaMes(fecha: string): string {
  const partes = /^\d{4}-(\d{2})-(\d{2})$/.exec(fecha);
  return partes ? `${Number(partes[2])} ${MESES_CORTOS[Number(partes[1]) - 1]}` : fecha;
}

/**
 * Único formato de fecha en pantalla: «28 dic 2026». Acepta `YYYY-MM-DD` o un instante ISO (que se lee en la fecha de
 * Lima); cualquier otro texto se devuelve tal cual. Con `hoy` dice «Hoy» o «Ayer» cuando corresponde: solo para listas
 * y avisos de actividad reciente.
 */
export function fechaCorta(fecha: string, hoy?: string): string {
  const instante = fecha.length > 10 ? new Date(fecha) : null;
  const dia = instante && !Number.isNaN(instante.getTime()) ? fechaHoraLima(instante).slice(0, 10) : fecha;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return fecha;
  if (hoy && dia === hoy) return 'Hoy';
  if (hoy && dia === diaAnterior(hoy)) return 'Ayer';
  return `${diaMes(dia)} ${dia.slice(0, 4)}`;
}

/** Instante ISO con su hora de Lima: «28 dic 2026, 19:31» («Hoy, 19:31» con `hoy`). Otro texto se devuelve igual. */
export function fechaHoraCorta(iso: string, hoy?: string): string {
  const instante = new Date(iso);
  if (Number.isNaN(instante.getTime())) return iso;
  const [dia, hora] = fechaHoraLima(instante).split('T');
  return `${fechaCorta(dia, hoy)}, ${hora}`;
}

/** Texto que redacta el API con fechas `YYYY-MM-DD` dentro (alertas, historial, errores), con esas fechas en el formato de pantalla. */
export function fechasLegibles(texto: string): string {
  return texto.replace(/(?<![\w-])\d{4}-\d{2}-\d{2}(?![\w-])/g, (fecha) => fechaCorta(fecha));
}
