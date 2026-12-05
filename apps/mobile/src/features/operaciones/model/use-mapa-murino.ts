import { useCallback, useEffect, useRef, useState } from 'react';
import type { Plano } from '@gafer/contracts';
import { useSincronizacionStore } from './use-sincronizacion-store';
import type { FilesystemPort } from '../../../shared/storage/filesystem';
import type { CapturadorImagenPlanoPort, OrigenImagenPlano } from './captura-plano';
import {
  cargarDatosPlano,
  crearPlanoLocal,
  fusionarPlanos,
  type ClienteMapa,
  type DatosPlanoMapa,
  type PlanoMapa,
} from './mapa-murino.service';
import type { MapaVisitaCacheRepository } from './mapa-visita-cache.repository';
import type { PlanoLocal, PlanosLocalesRepository } from './planos-locales.repository';

/** Todo lo que el mapa necesita del teléfono y del servidor; se arma en la pantalla (y se sustituye en las pruebas). */
export interface DepsMapa {
  api: ClienteMapa;
  token?: string;
  planosLocales: Pick<PlanosLocalesRepository, 'crear' | 'listarPorProyecto'> & Partial<Pick<PlanosLocalesRepository, 'reintentarConNombre'>>;
  cacheMapa: Pick<MapaVisitaCacheRepository, 'guardar' | 'obtener'>;
  fs: FilesystemPort;
  capturador: CapturadorImagenPlanoPort;
  fetchFn?: typeof fetch;
  /** Se llama tras crear un plano para subirlo cuanto antes (sin señal falla en silencio y queda en cola). */
  alCrearPlano?: () => void;
}

export interface EstadoMapaMurino {
  planos: PlanoMapa[];
  datos: Record<string, DatosPlanoMapa | undefined>;
  cargandoDatos: boolean;
  error: string | null;
  cargarDatos: (plano: PlanoMapa) => void;
  crearPlano: (nombre: string, origen: OrigenImagenPlano) => Promise<PlanoMapa | null>;
  /** Plano rechazado por el servidor: lo renombra, lo devuelve a la cola y pide subirlo. */
  reintentarPlano: (planoId: string, nombre: string) => Promise<void>;
}

/** Planos del proyecto (servidor + creados en el teléfono) y datos de dibujo del plano elegido. */
export function useMapaMurino(
  proyectoId: string | undefined,
  planosServidor: readonly Plano[],
  deps: DepsMapa | undefined,
): EstadoMapaMurino {
  const [locales, setLocales] = useState<PlanoLocal[]>([]);
  const [datos, setDatos] = useState<Record<string, DatosPlanoMapa | undefined>>({});
  const [cargandoDatos, setCargandoDatos] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Tras cada pasada de sincronización el estado de los planos locales pudo cambiar (ya subieron o fueron rechazados).
  const ultimaPasada = useSincronizacionStore((s) => s.ultimaPasada);
  const depsRef = useRef(deps);
  depsRef.current = deps;

  useEffect(() => {
    if (!proyectoId || !depsRef.current) {
      setLocales([]);
      return;
    }
    let vigente = true;
    depsRef.current.planosLocales
      .listarPorProyecto(proyectoId)
      .then((l) => {
        if (vigente) setLocales(l);
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [proyectoId, ultimaPasada]);

  const planos = fusionarPlanos(planosServidor, locales);

  const cargarDatos = useCallback((plano: PlanoMapa) => {
    const d = depsRef.current;
    if (!d) return;
    setCargandoDatos(true);
    cargarDatosPlano(plano, { api: d.api, token: d.token, cache: d.cacheMapa as MapaVisitaCacheRepository, fs: d.fs, fetchFn: d.fetchFn })
      .then((r) => setDatos((prev) => ({ ...prev, [plano.id]: r })))
      .catch(() => setDatos((prev) => ({ ...prev, [plano.id]: { imagenUri: null, estaciones: [], desactualizado: true } })))
      .finally(() => setCargandoDatos(false));
  }, []);

  const crearPlano = useCallback(
    async (nombre: string, origen: OrigenImagenPlano): Promise<PlanoMapa | null> => {
      const d = depsRef.current;
      if (!d || !proyectoId) return null;
      setError(null);
      try {
        const imagen = await d.capturador.capturar(origen);
        if (!imagen) return null;
        const local = await crearPlanoLocal({ repo: d.planosLocales as PlanosLocalesRepository, fs: d.fs }, { proyectoId, nombre, imagen });
        setLocales((prev) => [...prev, local]);
        d.alCrearPlano?.();
        return { id: local.id, nombre: local.nombre, local, pendiente: true };
      } catch (e) {
        setError(e instanceof Error ? e.message : 'No se pudo crear el plano.');
        return null;
      }
    },
    [proyectoId],
  );

  const reintentarPlano = useCallback(
    async (planoId: string, nombre: string): Promise<void> => {
      const d = depsRef.current;
      if (!d?.planosLocales.reintentarConNombre || !proyectoId) return;
      await d.planosLocales.reintentarConNombre(planoId, nombre);
      setLocales(await d.planosLocales.listarPorProyecto(proyectoId));
      d.alCrearPlano?.();
    },
    [proyectoId],
  );

  return { planos, datos, cargandoDatos, error, cargarDatos, crearPlano, reintentarPlano };
}
