import { LIMITES_IMAGEN_PLANO, type ReporteRoedores } from '@gafer/contracts';
import { esImagenFirma } from './firma-imagen';
import type { LectorAnexosPort } from './ports/pdf.ports';

/**
 * Bytes de la imagen de fondo de cada plano del Reporte de Inspección de Roedores (GAF-63 / GAF-101), por `planoId`,
 * leídos con la clave congelada al crear el reporte y con el mismo tope de 10 MB que admite la subida.
 *
 * Una imagen que no existe, que supera el tope o que no es PNG/JPEG se omite con un aviso: ese plano se dibuja sobre
 * la cuadrícula y el PDF lo indica. Un error pasajero del almacenamiento se propaga, igual que con los anexos: la cola
 * reintenta en vez de emitir un PDF inmutable sin la imagen.
 */
export async function imagenesDelReporteRoedores(
  reporte: ReporteRoedores,
  lector: LectorAnexosPort,
  avisar: (mensaje: string) => void,
): Promise<Record<string, Buffer>> {
  const imagenes: Record<string, Buffer> = {};
  for (const plano of reporte.planos) {
    const clave = plano.imagen?.storageKey;
    if (!clave) continue;
    const bytes = await leerImagen(clave, plano.nombre, lector, avisar);
    if (bytes) imagenes[plano.planoId] = bytes;
  }
  return imagenes;
}

/**
 * Spec §10.2 (mapa murino comparativo): bytes de la imagen con que se ve cada plano en su visita anterior, por
 * `planoId`, con las mismas reglas. Si es la misma imagen que la actual, se reutilizan sus bytes (`actuales`).
 */
export async function imagenesAnterioresDelReporteRoedores(
  reporte: ReporteRoedores,
  lector: LectorAnexosPort,
  avisar: (mensaje: string) => void,
  actuales: Readonly<Record<string, Buffer>>,
): Promise<Record<string, Buffer>> {
  const imagenes: Record<string, Buffer> = {};
  for (const plano of reporte.planos) {
    const clave = plano.anterior?.imagen?.storageKey;
    if (!clave) continue;
    const reutilizada = clave === plano.imagen?.storageKey ? actuales[plano.planoId] : undefined;
    const bytes = reutilizada ?? (await leerImagen(clave, `${plano.nombre} (visita anterior)`, lector, avisar));
    if (bytes) imagenes[plano.planoId] = bytes;
  }
  return imagenes;
}

async function leerImagen(clave: string, plano: string, lector: LectorAnexosPort, avisar: (mensaje: string) => void): Promise<Buffer | null> {
  const lectura = await lector.leer(clave, LIMITES_IMAGEN_PLANO.maxBytes);
  if (lectura.estado === 'NO_EXISTE') {
    avisar(`La imagen ${clave} del plano ${plano} no existe en el almacenamiento: se dibuja la cuadrícula`);
  } else if (lectura.estado === 'EXCEDE_LIMITE') {
    avisar(`La imagen ${clave} del plano ${plano} supera los 10 MB: se dibuja la cuadrícula`);
  } else if (!esImagenFirma(lectura.contenido)) {
    avisar(`La imagen ${clave} del plano ${plano} no es PNG/JPEG válido: se dibuja la cuadrícula`);
  } else {
    return lectura.contenido;
  }
  return null;
}
