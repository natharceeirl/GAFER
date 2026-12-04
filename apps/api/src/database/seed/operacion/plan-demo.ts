/**
 * plan-demo.ts
 * Planificación PURA de la demo de operación (seed-operacion-demo): fechas relativas a hoy, identificadores
 * deterministas (para que re-ejecutar el seed reenvíe las mismas operaciones y el servidor las ignore por idempotencia),
 * el patrón de consumo de cada estación por visita y el destino de cada documento.
 */
import type { EstadoFisicoEstacion, TipoDispositivoElegible } from '@gafer/contracts';
import { createHash } from 'crypto';

/** Etiqueta que llevan las observaciones de las visitas que crea el seed: así se reconocen al re-ejecutarlo. */
export const ETIQUETA_SEED = 'SEED-OP';

export function marcaVisita(clave: string): string {
  return `[${ETIQUETA_SEED}:${clave}]`;
}

/** Suma días a una fecha AAAA-MM-DD (calendario, sin zona horaria). */
export function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split('-').map(Number);
  const t = new Date(Date.UTC(a, m - 1, d + dias));
  return t.toISOString().slice(0, 10);
}

/** Instante ISO de una fecha y hora de Lima (UTC-5, sin horario de verano). */
export function instanteLima(fecha: string, hora: string): string {
  return new Date(`${fecha}T${hora.length === 5 ? `${hora}:00` : hora}-05:00`).toISOString();
}

/** Suma minutos a una hora HH:mm (sin pasar de 23:59). */
export function sumarMinutos(hora: string, minutos: number): string {
  const [h, m] = hora.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + minutos);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** UUID v4 con formato válido derivado de una clave: misma clave, mismo UUID. */
export function uuidDeterminista(clave: string): string {
  const h = createHash('sha256').update(`gafer-seed-operacion:${clave}`).digest();
  h[6] = (h[6] & 0x0f) | 0x40;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/** Semilla numérica estable para las imágenes de una clave. */
export function semillaDe(clave: string): number {
  return createHash('sha256').update(clave).digest().readUInt32BE(0);
}

export type EstadoPlanilla = 'SIN_ACTIVIDAD' | 'CON_CONSUMO' | 'SIN_ACCESO' | 'EXTRAVIADA';

/**
 * Qué se ve en la estación `numero` (1..8) en la visita `visita` (0 = instalación). `rotacion` desplaza los patrones
 * entre proyectos para que no todos los mapas se vean iguales. Con 6 visitas los patrones dan auras variadas:
 * dos estaciones consumen en las últimas 4 inspecciones seguidas (aura ROJA), otras suben, bajan o nunca consumen.
 */
export function estadoEstacion(numero: number, visita: number, rotacion = 0): EstadoPlanilla {
  if (visita === 0) return 'SIN_ACTIVIDAD';
  const patron = patronDe(numero, rotacion);
  const consume = (desde: number[]) => (desde.includes(visita) ? 'CON_CONSUMO' : 'SIN_ACTIVIDAD');
  switch (patron) {
    case 1:
      return 'CON_CONSUMO';
    case 2:
      return consume([2, 3, 4, 5]);
    case 3:
      return consume([3, 4, 5]);
    case 4:
      return consume([1, 2]);
    case 5:
      return 'SIN_ACTIVIDAD';
    case 6:
      return consume([1, 3, 5]);
    case 7:
      return visita === 3 ? 'SIN_ACCESO' : visita === 5 ? 'EXTRAVIADA' : 'SIN_ACTIVIDAD';
    default:
      return consume([5]);
  }
}

function patronDe(numero: number, rotacion: number): number {
  return ((numero - 1 + rotacion) % 8) + 1;
}

/**
 * Tipo de dispositivo (GAF-102) de la estación `numero` (1..8) de un plano: mayoría de cebo raticida y una trampa de cada
 * tipo. Sigue al patrón de consumo (misma `rotacion`), así cada trampa tiene alguna captura y cada plano los ubica distinto.
 */
export function tipoDispositivoEstacion(numero: number, rotacion = 0): TipoDispositivoElegible {
  switch (patronDe(numero, rotacion)) {
    case 4:
      return 'TRAMPA_GOMA';
    case 6:
      return 'TRAMPA_GOLPE';
    case 8:
      return 'TRAMPA_CAPTURA';
    default:
      return 'CEBO_RATICIDA';
  }
}

/**
 * Estado físico de la estación en la visita. Sin acceso o extraviada queda en malas condiciones (el servidor la muestra
 * "sin inspección"); además, algunos cebos sin consumo se encuentran en mal estado y se cambian ("cambio de cebo por mal
 * estado" en la leyenda): el patrón 5 en las visitas 2 y 4, y el 3 en la visita 1.
 */
export function estadoFisicoEstacion(numero: number, visita: number, rotacion = 0): EstadoFisicoEstacion {
  const estado = estadoEstacion(numero, visita, rotacion);
  if (estado === 'SIN_ACCESO' || estado === 'EXTRAVIADA') return 'MALAS_CONDICIONES';
  const patron = patronDe(numero, rotacion);
  const ceboMalo = (patron === 5 && (visita === 2 || visita === 4)) || (patron === 3 && visita === 1);
  return ceboMalo && estado === 'SIN_ACTIVIDAD' ? 'MALAS_CONDICIONES' : 'BUENAS_CONDICIONES';
}

/** Aura esperada tras recorrer los estados de una estación (misma regla del servidor, §5.3), para el resumen. */
export function auraEsperada(estados: readonly EstadoPlanilla[]): string {
  const niveles = ['SIN_COLOR', 'VERDE', 'AMARILLO', 'NARANJA', 'ROJO'];
  let i = 0;
  estados.slice(1).forEach((e) => {
    i = Math.min(4, Math.max(0, i + (e === 'CON_CONSUMO' ? 1 : -1)));
  });
  return niveles[i];
}

export type DestinoDocumento = 'EN_REVISION' | 'OBSERVADO' | 'APROBADO' | 'ENVIADO' | 'REABIERTO';

/**
 * Estado final del documento según la antigüedad del servicio: lo reciente (menos de 10 días) queda en revisión
 * (lo de 3 a 9 días dispara la alerta de más de 48 h), lo intermedio aprobado y lo antiguo ya enviado al cliente.
 * Las claves de `especiales` fuerzan OBSERVADO o REABIERTO.
 */
export function destinoDocumento(diasAtras: number, especial?: 'OBSERVADO' | 'REABIERTO'): DestinoDocumento {
  if (especial) return especial;
  if (diasAtras < 10) return 'EN_REVISION';
  if (diasAtras < 40) return 'APROBADO';
  return 'ENVIADO';
}

/**
 * Momentos de las transiciones de un documento ya ordenadas: las tres del cierre (borrador, cerrado, en revisión)
 * al terminar el servicio y cada una de las siguientes un día después de la anterior, sin pasar de `tope`.
 */
export function momentosTransiciones(cantidad: number, cierre: string, tope: string): string[] {
  const base = new Date(cierre).getTime();
  const limite = new Date(tope).getTime();
  const momentos: string[] = [];
  for (let i = 0; i < cantidad; i++) {
    const t = i < 3 ? base + i * 1000 : base + (i - 2) * 86_400_000 + i * 60_000;
    momentos.push(new Date(Math.min(t, limite - (cantidad - i) * 60_000)).toISOString());
  }
  return momentos;
}

/**
 * Informes a los que el seed emite el certificado de saneamiento: el más reciente de cada servicio (es el que manda en
 * el vencimiento del panel de control), de los más recientes a los más antiguos, hasta `tope`.
 */
export function informesACertificar(filas: ReadonlyArray<{ informeId: string; servicioId: string; fecha: string }>, tope: number): string[] {
  const ultimo = new Map<string, { informeId: string; fecha: string }>();
  for (const f of filas) {
    const actual = ultimo.get(f.servicioId);
    if (!actual || f.fecha > actual.fecha) ultimo.set(f.servicioId, { informeId: f.informeId, fecha: f.fecha });
  }
  return [...ultimo.values()]
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .slice(0, tope)
    .map((f) => f.informeId);
}
