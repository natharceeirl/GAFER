import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';
import { log } from '../../../shared/log';

/** Antirrebote: las redes móviles oscilan al reconectar; una sola pasada tras este silencio. */
export const ANTIRREBOTE_RECONEXION_MS = 2_000;

/** "Conectado" = hay red y, si el sistema lo sabe, hay salida a internet. */
export function hayConexion(estado: Pick<NetworkState, 'isConnected' | 'isInternetReachable'>): boolean {
  return estado.isConnected === true && estado.isInternetReachable !== false;
}

/**
 * Llama a `alReconectar` cuando la red pasa de sin conexión a conectada (con antirrebote). La pasada
 * única del sincronizador (`sincronizarAhora`) ya ignora llamadas simultáneas. Devuelve la función
 * que cancela la suscripción y cualquier pasada pendiente.
 */
export function sincronizarAlReconectar(alReconectar: () => void, antirreboteMs = ANTIRREBOTE_RECONEXION_MS): () => void {
  // Estado previo desconocido hasta la primera lectura: no se dispara por la lectura inicial.
  let conectado: boolean | null = null;
  let temporizador: ReturnType<typeof setTimeout> | null = null;
  let activo = true;

  const cancelarPendiente = () => {
    if (temporizador !== null) {
      clearTimeout(temporizador);
      temporizador = null;
    }
  };

  const procesar = (estado: Pick<NetworkState, 'isConnected' | 'isInternetReachable'>) => {
    if (!activo) return;
    const ahora = hayConexion(estado);
    const reconecto = conectado === false && ahora;
    conectado = ahora;
    if (!ahora) {
      cancelarPendiente();
      return;
    }
    if (!reconecto) return;
    cancelarPendiente();
    temporizador = setTimeout(() => {
      temporizador = null;
      if (activo) alReconectar();
    }, antirreboteMs);
  };

  const suscripcion = addNetworkStateListener(procesar);
  getNetworkStateAsync()
    .then((estado) => {
      // Si ya llegó un evento, ese es más reciente que esta lectura inicial.
      if (conectado === null) procesar(estado);
    })
    .catch((error) => log.warn('No se pudo leer el estado de la red:', error));

  return () => {
    activo = false;
    cancelarPendiente();
    suscripcion.remove();
  };
}
