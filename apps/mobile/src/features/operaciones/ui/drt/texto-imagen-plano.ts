import type { EstadoImagenPlano } from '../../model/mapa-marco';

export const TEXTO_PLANO_CARGANDO = 'Cargando la imagen del plano...';
export const TEXTO_PLANO_SIN_CONEXION = 'La imagen del plano no está disponible sin conexión.';
export const TEXTO_PLANO_SIN_FOTO = 'Este plano no tiene foto. Tome una con ＋ Plano.';

/** Aviso sobre la base del plano; null si no hay nada que avisar (hay foto, o se dibuja el contorno). */
export function textoEstadoImagen(estado: EstadoImagenPlano): string | null {
  switch (estado) {
    case 'cargando':
      return TEXTO_PLANO_CARGANDO;
    case 'sin-conexion':
      return TEXTO_PLANO_SIN_CONEXION;
    case 'sin-foto':
      return TEXTO_PLANO_SIN_FOTO;
    default:
      return null;
  }
}
