import { useEffect } from 'react';
import type { Plano } from '@gafer/contracts';
import { MobileApiClient } from '../../../shared/api/api-client';
import { log } from '../../../shared/log';
import { obtenerFilesystem, type FilesystemPort } from '../../../shared/storage/filesystem';
import { cargarDatosPlano, type ClienteMapa } from './mapa-murino.service';
import { MapaVisitaCacheRepository } from './mapa-visita-cache.repository';
import { PlanosCacheRepository } from './planos-cache.repository';

export interface DepsPrecargaPlanos {
  api: ClienteMapa & { listarPlanos(proyectoId: string, token?: string): Promise<Plano[]> };
  token?: string;
  planosCache: Pick<PlanosCacheRepository, 'guardar'>;
  cacheMapa: MapaVisitaCacheRepository;
  fs: FilesystemPort;
  fetchFn?: typeof fetch;
}

/**
 * Con señal (al cargar la agenda), deja en el teléfono lo que el mapa necesita para trabajar sin conexión en el local
 * del cliente: la lista de planos de cada proyecto, la imagen vigente de cada plano y su último mapa de visita.
 * Nunca falla: lo que no se pueda descargar se resuelve al abrir el plano (o con la copia anterior).
 */
export async function precargarPlanosDeProyectos(proyectoIds: readonly string[], deps: DepsPrecargaPlanos): Promise<void> {
  for (const proyectoId of new Set(proyectoIds)) {
    let planos: Plano[];
    try {
      planos = await deps.api.listarPlanos(proyectoId, deps.token);
      await deps.planosCache.guardar(proyectoId, planos);
    } catch {
      continue;
    }
    for (const plano of planos) {
      await cargarDatosPlano(
        { id: plano.id, nombre: plano.nombre, servidor: plano, pendiente: false },
        { api: deps.api, token: deps.token, cache: deps.cacheMapa, fs: deps.fs, fetchFn: deps.fetchFn },
      ).catch(() => undefined);
    }
  }
}

/** Precarga los planos de los proyectos de la agenda cada vez que cambia ese conjunto (con sesión iniciada). */
export function usePrecargaPlanos(proyectoIds: readonly (string | null | undefined)[], token: string | null | undefined): void {
  const clave = [...new Set(proyectoIds.filter((id): id is string => Boolean(id)))].sort().join(',');
  useEffect(() => {
    if (!token || !clave) return;
    precargarPlanosDeProyectos(clave.split(','), {
      api: new MobileApiClient(),
      token,
      planosCache: new PlanosCacheRepository(),
      cacheMapa: new MapaVisitaCacheRepository(),
      fs: obtenerFilesystem(),
    }).catch((error) => log.warn('Precarga de planos:', error));
  }, [clave, token]);
}
