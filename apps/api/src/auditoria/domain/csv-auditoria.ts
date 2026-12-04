import type { EventoAuditoriaListado } from '@gafer/contracts';

/**
 * CSV del registro de auditoría (GAF-75), pensado para abrirse con doble clic en Excel en español:
 *   * UTF-8 con BOM: sin él Excel lo lee como ANSI y rompe tildes y eñes.
 *   * Separador punto y coma: con la configuración regional de Perú/España Excel usa la coma como separador decimal
 *     y el punto y coma como separador de listas; con coma, todo quedaría en una sola columna.
 *   * Fin de línea CRLF y comillas dobles duplicadas (RFC 4180).
 *   * Un valor que empieza con = + - @ (o tabulador/retorno) se antepone con apóstrofo para que Excel no lo ejecute
 *     como fórmula (inyección CSV).
 */
const BOM = '﻿';
const SEPARADOR = ';';
const FIN_DE_LINEA = '\r\n';
const ZONA_HORARIA = 'America/Lima';

const COLUMNAS = [
  'Fecha (Lima)',
  'Usuario',
  'Rol',
  'Módulo',
  'Acción',
  'Entidad',
  'ID entidad',
  'Valor anterior',
  'Valor nuevo',
  'Detalles',
  'ID evento',
];

function celda(valor: string): string {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[;"\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

function json(valor: Record<string, unknown> | null): string {
  return valor === null ? '' : JSON.stringify(valor);
}

/** Partes de una fecha en hora de Lima (año, mes, día, hora, minuto, segundo). */
function partesEnLima(fecha: Date): Record<string, string> {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(fecha);
  return Object.fromEntries(partes.map((p) => [p.type, p.value]));
}

/** "AAAA-MM-DD HH:MM:SS" en hora de Lima. */
export function fechaHoraLima(fecha: Date): string {
  const p = partesEnLima(fecha);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

export function nombreArchivoExportacion(ahora: Date): string {
  const p = partesEnLima(ahora);
  return `auditoria-${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}.csv`;
}

export function generarCsvAuditoria(eventos: readonly EventoAuditoriaListado[]): string {
  const lineas = [COLUMNAS.map(celda).join(SEPARADOR)];
  for (const e of eventos) {
    lineas.push(
      [
        fechaHoraLima(new Date(e.createdAt)),
        e.actorUsuario,
        e.actorRol,
        e.modulo,
        e.accion,
        e.entidad,
        e.entidadId,
        json(e.payloadAnterior),
        json(e.payloadNuevo),
        json(e.detalles),
        e.id,
      ]
        .map(celda)
        .join(SEPARADOR),
    );
  }
  return `${BOM}${lineas.join(FIN_DE_LINEA)}${FIN_DE_LINEA}`;
}
