import { MENSAJE_SESION_VENCIDA } from '../../../shared/api/api-client';
import { MENSAJE_CIERRE_DENEGADO, MENSAJE_SIN_PERMISO, type ResultadoSincronizacionServicio } from './sincronizador';

export type TonoSincronizacion = 'ok' | 'espera' | 'error';

export interface DescripcionSincronizacion {
  texto: string;
  tono: TonoSincronizacion;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const dondeEstaGuardado = (n: number) =>
  n === 1
    ? 'Está guardado en el teléfono y se envía solo con señal.'
    : 'Están guardados en el teléfono y se envían solos con señal.';

export interface ResumenSincronizacion {
  texto: string;
  tono: TonoSincronizacion;
}

const estadosRechazados = new Set<ResultadoSincronizacionServicio['estado']>([
  'CIERRE_DENEGADO', 'INSPECCION_CERRADA', 'SIN_PERMISO', 'DATOS_RECHAZADOS',
]);

/**
 * Estado global de envío para la barra fija de la app (auditoría UX, Fase A): el técnico debe saber siempre si
 * lo registrado ya llegó al servidor o sigue guardado solo en el teléfono. Sin señal no es un error: es la
 * condición normal de trabajo, así que se informa en tono de espera.
 */
export function resumirSincronizacion(entrada: {
  sincronizando: boolean;
  colaEnvioPendiente: boolean;
  ultimaPasada: string | null;
  /** La última pasada no logró hablar con el servidor. */
  sinConexion?: boolean;
  resultados: Record<string, ResultadoSincronizacionServicio>;
  /** Planos creados en el teléfono que aún no terminan de subir (PENDIENTE_CREAR / PENDIENTE_IMAGEN). */
  planosPendientes?: number;
  /** Planos que el servidor rechazó (ERROR_DEFINITIVO). */
  planosConError?: number;
  /** Operaciones apartadas (FAILED): rechazadas por el servidor o sin permiso; esperan "Reintentar". */
  operacionesFallidas?: number;
  rechazos?: readonly { servicioId: string }[];
}): ResumenSincronizacion {
  if (entrada.sincronizando) return { tono: 'espera', texto: 'Enviando datos al servidor…' };

  const resultados = Object.values(entrada.resultados);
  // Con la sesión vencida no se envía nada hasta volver a iniciar sesión: nunca se dice "Todo enviado".
  if (resultados.some((r) => r.estado === 'SESION_VENCIDA')) {
    return { tono: 'error', texto: MENSAJE_SESION_VENCIDA };
  }
  const rechazados = new Set([
    ...resultados.filter((r) => estadosRechazados.has(r.estado)).map((r) => r.servicioId),
    ...(entrada.rechazos ?? []).map((r) => r.servicioId),
  ]).size;
  if (rechazados > 0) {
    return {
      tono: 'error',
      texto: `El servidor no aceptó ${plural(rechazados, 'servicio', 'servicios')}. Revise el aviso en la agenda.`,
    };
  }

  const operacionesFallidas = entrada.operacionesFallidas ?? 0;
  if (operacionesFallidas > 0) {
    return {
      tono: 'error',
      texto: `${plural(operacionesFallidas, 'dato no se pudo enviar y sigue guardado', 'datos no se pudieron enviar y siguen guardados')} en el teléfono. Toque "Reintentar".`,
    };
  }

  const planosConError = entrada.planosConError ?? 0;
  if (planosConError > 0) {
    return {
      tono: 'error',
      texto: `El servidor no aceptó ${plural(planosConError, 'plano', 'planos')}. Revise el aviso en el paso Estaciones.`,
    };
  }

  const conProblema = Object.values(entrada.resultados).filter(
    (r) => r.estado === 'ERROR' || r.estado === 'ARCHIVOS_PENDIENTES',
  ).length;

  if (conProblema > 0) {
    return {
      tono: 'espera',
      texto: `Sin enviar: ${plural(conProblema, 'servicio', 'servicios')}. ${dondeEstaGuardado(conProblema)}`,
    };
  }
  const planosPendientes = entrada.planosPendientes ?? 0;
  if (planosPendientes > 0) {
    return {
      tono: 'espera',
      texto: `Sin enviar: ${plural(planosPendientes, 'plano', 'planos')}. ${dondeEstaGuardado(planosPendientes)}`,
    };
  }
  if (entrada.colaEnvioPendiente) {
    return { tono: 'espera', texto: 'Guardado en el teléfono. Se envía solo con señal.' };
  }
  if (entrada.sinConexion) {
    return { tono: 'espera', texto: 'Sin conexión. Nada pendiente de enviar.' };
  }
  if (entrada.ultimaPasada) {
    const hora = new Date(entrada.ultimaPasada);
    const hh = String(hora.getHours()).padStart(2, '0');
    const mm = String(hora.getMinutes()).padStart(2, '0');
    return { tono: 'ok', texto: `Todo enviado · ${hh}:${mm}` };
  }
  return { tono: 'espera', texto: 'Aún no se conecta con el servidor.' };
}

/**
 * Lo que el técnico necesita saber de un servicio tras la última pasada de sincronización (GAF-111): si llegó al
 * servidor, si faltan archivos, si el servicio se cerró y cómo quedó el Mapa Murino. null si no hay nada que decir.
 */
export function describirSincronizacion(r: ResultadoSincronizacionServicio | undefined): DescripcionSincronizacion | null {
  if (!r || r.estado === 'SIN_PENDIENTES') return null;

  switch (r.estado) {
    case 'ARCHIVOS_PENDIENTES': {
      const faltan = r.archivosFallidos?.length ?? 0;
      return {
        tono: 'espera',
        texto: `Faltan subir ${plural(faltan, 'archivo', 'archivos')}: se reintenta solo al recuperar señal.`,
      };
    }
    case 'INSPECCION_CERRADA':
      return { tono: 'error', texto: r.error ?? 'El servicio ya está cerrado en el servidor: no admite más cambios.' };
    case 'CERRADO':
      return r.aviso
        ? { tono: 'espera', texto: `Servicio cerrado y enviado a revisión. ${r.aviso}` }
        : { tono: 'ok', texto: 'Servicio cerrado y enviado a revisión.' };
    case 'CIERRE_DENEGADO':
      return { tono: 'error', texto: r.error ?? MENSAJE_CIERRE_DENEGADO };
    case 'SIN_PERMISO':
      return { tono: 'error', texto: r.error ?? MENSAJE_SIN_PERMISO };
    case 'DATOS_RECHAZADOS':
      return { tono: 'error', texto: r.error ?? 'El servidor rechazó datos de este servicio.' };
    case 'SESION_VENCIDA':
      return { tono: 'error', texto: MENSAJE_SESION_VENCIDA };
    case 'ERROR':
      return { tono: 'espera', texto: 'No se pudo enviar todavía: se reintenta solo.' };
    case 'SINCRONIZADO': {
      const partes = ['Enviado al servidor'];
      if (r.mapa?.estado === 'ACTUALIZADO') partes.push('mapa murino actualizado');
      if (r.mapa?.estado === 'PENDIENTE') {
        partes.push(`mapa murino pendiente${r.mapa.motivos.length ? ` (${r.mapa.motivos.join('; ')})` : ''}`);
      }
      if (r.conflictos) partes.push(`${plural(r.conflictos, 'conflicto', 'conflictos')} por revisar`);
      const requiereAtencion = r.mapa?.estado === 'PENDIENTE' || Boolean(r.conflictos);
      return { tono: requiereAtencion ? 'espera' : 'ok', texto: `${partes.join(' · ')}.` };
    }
  }
}
