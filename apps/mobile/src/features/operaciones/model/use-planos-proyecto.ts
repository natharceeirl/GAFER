import { useEffect, useState } from 'react';
import { Plano } from '@gafer/contracts';
import { useSincronizacionStore } from './use-sincronizacion-store';

export interface FuentePlanos {
  obtener: (proyectoId: string) => Promise<Plano[]>;
  cache: {
    guardar: (proyectoId: string, planos: Plano[]) => Promise<void>;
    obtener: (proyectoId: string) => Promise<Plano[] | null>;
  };
}

export interface EstadoPlanos {
  planos: Plano[];
  cargando: boolean;
  /** true si se muestran los planos guardados porque no se pudo consultar al servidor. */
  desactualizados: boolean;
}

/**
 * Planos del proyecto de la visita. Con conexión se piden y se guardan; sin conexión se usa la última lista guardada;
 * sin ninguna, la lista queda vacía y la estación se registra sin plano (no se inventa uno).
 */
export async function cargarPlanosProyecto(proyectoId: string, fuente: FuentePlanos): Promise<Omit<EstadoPlanos, 'cargando'>> {
  try {
    const planos = await fuente.obtener(proyectoId);
    await fuente.cache.guardar(proyectoId, planos).catch(() => undefined);
    return { planos, desactualizados: false };
  } catch {
    const guardados = await fuente.cache.obtener(proyectoId).catch(() => null);
    return { planos: guardados ?? [], desactualizados: guardados !== null };
  }
}

export function usePlanosProyecto(proyectoId: string | undefined, fuente: FuentePlanos | undefined): EstadoPlanos {
  const [estado, setEstado] = useState<EstadoPlanos>({ planos: [], cargando: Boolean(proyectoId && fuente), desactualizados: false });
  // Tras cada pasada de sincronización un plano creado en el teléfono pudo quedar en el servidor (o la web subió uno).
  const ultimaPasada = useSincronizacionStore((s) => s.ultimaPasada);

  useEffect(() => {
    if (!proyectoId || !fuente) {
      setEstado({ planos: [], cargando: false, desactualizados: false });
      return;
    }
    let vigente = true;
    setEstado((e) => ({ ...e, cargando: true }));
    cargarPlanosProyecto(proyectoId, fuente).then((r) => {
      if (vigente) setEstado({ ...r, cargando: false });
    });
    return () => {
      vigente = false;
    };
    // La fuente se arma en el componente padre; importa cambiar de proyecto y cada pasada de sincronización.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyectoId, ultimaPasada]);

  return estado;
}
