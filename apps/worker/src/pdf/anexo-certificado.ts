import type { DatosInformePdf } from '@gafer/api';

const NOMBRE = 'Certificado de saneamiento ambiental';

function fecha(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/**
 * Cómo figura el certificado de saneamiento en los anexos del informe. El PDF de un informe se emite al aprobarlo, antes
 * de que exista su certificado; por eso solo un informe cuyo PDF se genera después (p. ej. reabierto y aprobado de
 * nuevo) lo lleva adjunto. Un PDF ya emitido no se regenera.
 */
export function lineaAnexoCertificado(d: DatosInformePdf): string {
  const c = d.certificadoAnexo;
  if (!c) return `${NOMBRE}  —  Anexo pendiente`;
  const titulo = `${NOMBRE} N° ${c.codigo} (vigente hasta el ${fecha(c.vigenteHasta)})`;
  return c.storageKey ? `${titulo}  —  Adjunto al final, según el índice de anexos` : `${titulo}  —  Emitido; se entrega por separado`;
}

/** Estado del certificado de saneamiento en el índice de anexos del informe. */
export type EstadoAnexoCertificado =
  | { estado: 'PENDIENTE' }
  | { estado: 'SIN_PDF' }
  | { estado: 'ADJUNTO'; paginas: number }
  | { estado: 'NO_DISPONIBLE' }
  | { estado: 'OMITIDO' };

/** Renglón del certificado en el índice de anexos. */
export function lineaIndiceCertificado(d: DatosInformePdf, e: EstadoAnexoCertificado): string {
  const c = d.certificadoAnexo;
  const titulo = c ? `${NOMBRE} N° ${c.codigo} (vigente hasta el ${fecha(c.vigenteHasta)})` : NOMBRE;
  switch (e.estado) {
    case 'PENDIENTE':
      return `${titulo}: Pendiente de emisión.`;
    case 'SIN_PDF':
      return `${titulo}: Emitido; se entrega por separado.`;
    case 'ADJUNTO':
      return `${titulo}: Adjunto (${e.paginas} ${e.paginas === 1 ? 'pág.' : 'págs.'}), a continuación de este índice.`;
    case 'NO_DISPONIBLE':
      return `${titulo}: No disponible (el archivo no se encontró o no es un PDF legible).`;
    case 'OMITIDO':
      return `${titulo}: Omitido (supera el tope de anexos).`;
  }
}
