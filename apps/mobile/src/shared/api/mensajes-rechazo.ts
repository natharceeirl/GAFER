/**
 * D1: cada rechazo del servidor se muestra con qué pasó y qué hacer, sin identificadores ni códigos HTTP. Se traduce por
 * el `codigo` estable del cuerpo del error y, si no viene (servidor anterior o motivo ya guardado en el teléfono), por el
 * texto conocido del mensaje.
 */
import { CODIGOS_RECHAZO_OPERACION, type CodigoRechazoOperacion } from '@gafer/contracts';

const ACCION_SUPERVISOR = 'Avise a su supervisor y toque Reintentar cuando lo resuelva.';

export const MENSAJES_RECHAZO: Record<CodigoRechazoOperacion, string> = {
  VISITA_INEXISTENTE: 'La visita ya no existe en el sistema: toque Descartar.',
  VISITA_DE_OTRO_TECNICO: 'La visita está asignada a otro técnico. Avise a su supervisor; cuando se la asigne, toque Reintentar.',
  SERVICIO_INACTIVO: 'El servicio ya no está activo. Avise a su supervisor: si lo reactiva, toque Reintentar; si no, toque Descartar.',
  NO_PARTICIPA: 'Usted no figura como participante de este servicio. Avise a su supervisor; cuando lo agregue, toque Reintentar.',
  INSPECCION_CERRADA: 'El servicio ya fue cerrado por otro técnico: sus cambios no se pueden enviar. Toque Descartar.',
  INSPECCION_DE_OTRA_VISITA: 'El servicio tiene abierta la visita de otro técnico. Espere a que la cierre y toque Reintentar.',
  TECNICO_NO_REGISTRADO: 'Su usuario no figura en Personal. Avise al administrador; cuando lo registre, toque Reintentar.',
  INSPECCION_INEXISTENTE: 'El servicio ya no existe en el sistema: toque Descartar.',
};

/** Textos que el servidor enviaba antes de los códigos (y que pueden estar guardados en el teléfono). */
const PATRONES: Array<[RegExp, CodigoRechazoOperacion]> = [
  [/la visita .*no existe|no pertenece al servicio/i, CODIGOS_RECHAZO_OPERACION.VISITA_INEXISTENTE],
  [/asignada a otro t[eé]cnico/i, CODIGOS_RECHAZO_OPERACION.VISITA_DE_OTRO_TECNICO],
  [/abierta la (inspecci[oó]n|visita) de (otra visita|una visita asignada|otro t[eé]cnico)/i, CODIGOS_RECHAZO_OPERACION.INSPECCION_DE_OTRA_VISITA],
  [/servicio (ya )?no est[aá] activo/i, CODIGOS_RECHAZO_OPERACION.SERVICIO_INACTIVO],
  [/no participa en esta inspecci[oó]n|servicios de otros t[eé]cnicos|no figura como participante/i, CODIGOS_RECHAZO_OPERACION.NO_PARTICIPA],
  [/inspecci[oó]n (ya )?est[aá] cerrada|ya fue cerrado/i, CODIGOS_RECHAZO_OPERACION.INSPECCION_CERRADA],
  [/no existe en el personal|no figura en personal/i, CODIGOS_RECHAZO_OPERACION.TECNICO_NO_REGISTRADO],
  [/inspecci[oó]n .*no encontrada|servicio ya no existe/i, CODIGOS_RECHAZO_OPERACION.INSPECCION_INEXISTENTE],
];

const UUID = /\s*\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

function esCodigo(codigo: unknown): codigo is CodigoRechazoOperacion {
  return typeof codigo === 'string' && codigo in MENSAJES_RECHAZO;
}

/** Mensaje para el técnico de un rechazo del servidor: por código, por texto conocido o, si no, el motivo limpio. */
export function traducirRechazo({ codigo, mensaje }: { codigo?: unknown; mensaje: string | null | undefined }): string {
  if (esCodigo(codigo)) return MENSAJES_RECHAZO[codigo];
  const texto = (mensaje ?? '').trim();
  const conocido = PATRONES.find(([patron]) => patron.test(texto));
  if (conocido) return MENSAJES_RECHAZO[conocido[1]];
  if (texto.endsWith(ACCION_SUPERVISOR)) return texto;
  const limpio = texto.replace(/^HTTP \d{3}:\s*/i, '').replace(UUID, '').replace(/\s{2,}/g, ' ').trim().replace(/[.:;,\s]+$/, '');
  return `${limpio || 'El servidor rechazó el envío'}. ${ACCION_SUPERVISOR}`;
}
