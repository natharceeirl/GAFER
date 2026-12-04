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
    const lectura = await lector.leer(clave, LIMITES_IMAGEN_PLANO.maxBytes);
    if (lectura.estado === 'NO_EXISTE') {
      avisar(`La imagen ${clave} del plano ${plano.nombre} no existe en el almacenamiento: se dibuja la cuadrícula`);
    } else if (lectura.estado === 'EXCEDE_LIMITE') {
      avisar(`La imagen ${clave} del plano ${plano.nombre} supera los 10 MB: se dibuja la cuadrícula`);
    } else if (!esImagenFirma(lectura.contenido)) {
      avisar(`La imagen ${clave} del plano ${plano.nombre} no es PNG/JPEG válido: se dibuja la cuadrícula`);
    } else {
      imagenes[plano.planoId] = lectura.contenido;
    }
  }
  return imagenes;
}
