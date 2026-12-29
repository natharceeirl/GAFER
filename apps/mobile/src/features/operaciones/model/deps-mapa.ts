import { MobileApiClient } from '../../../shared/api/api-client';
import { obtenerFilesystem } from '../../../shared/storage/filesystem';
import { obtenerCapturadorImagenPlano } from './captura-plano';
import { MapaVisitaCacheRepository } from './mapa-visita-cache.repository';
import { PlanosLocalesRepository } from './planos-locales.repository';
import { useSincronizacionStore } from './use-sincronizacion-store';
import type { DepsMapa } from './use-mapa-murino';
import { log } from '../../../shared/log';

/** Dependencias reales del Mapa Murino (SQLite, documentos de la app, cámara y servidor). */
export function crearDepsMapaPorDefecto(token: string | null | undefined, usuarioId?: string): DepsMapa | undefined {
  if (!usuarioId) return undefined;
  return {
    api: new MobileApiClient(),
    token: token || undefined,
    planosLocales: new PlanosLocalesRepository(usuarioId),
    cacheMapa: new MapaVisitaCacheRepository(),
    fs: obtenerFilesystem(),
    capturador: obtenerCapturadorImagenPlano(),
    // Sube el plano cuanto antes; sin señal falla en silencio y queda en la cola de sincronización.
    alCrearPlano: () => {
      if (!token) return;
      useSincronizacionStore
        .getState()
        .sincronizarAhora({ token, usuarioId })
        .catch((error) => log.warn('Sincronización de plano pendiente:', error));
    },
  };
}
