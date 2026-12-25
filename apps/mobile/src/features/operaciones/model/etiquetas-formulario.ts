import { useEffect, useState } from 'react';
import {
  CATALOGOS_TEXTO_DEFECTO,
  TipoCeboDrtSchema,
  etiquetaCodificada,
  opcionesCodificadas,
  type CatalogoEtiquetas,
  type TipoCeboDrt,
} from '@gafer/contracts';
import type { ConfiguracionFormularioCacheRepository } from './configuracion-formulario';

/**
 * Etiquetas editables de los códigos fijos (§13), de la última configuración descargada. La app guarda el código (por
 * ejemplo `BLOQUE_5G`); el texto que ve el técnico es el de Mantenimiento.
 */
interface EstadoEtiquetas {
  etiquetas: CatalogoEtiquetas[] | null;
  /** §5.1 — causas de malas condiciones de una estación (catálogo de texto descargado). */
  causasMalasCondiciones: string[];
  establecer: (etiquetas: CatalogoEtiquetas[] | null) => void;
  establecerCausas: (causas: string[]) => void;
}

let estado: EstadoEtiquetas;
const oyentes = new Set<() => void>();
const cambiar = (parcial: Partial<EstadoEtiquetas>) => {
  estado = { ...estado, ...parcial };
  oyentes.forEach((o) => o());
};
estado = {
  etiquetas: null,
  causasMalasCondiciones: [...CATALOGOS_TEXTO_DEFECTO['causas-malas-condiciones']],
  establecer: (etiquetas) => cambiar({ etiquetas }),
  establecerCausas: (causasMalasCondiciones) => {
    if (JSON.stringify(causasMalasCondiciones) !== JSON.stringify(estado.causasMalasCondiciones)) cambiar({ causasMalasCondiciones });
  },
};

/**
 * Almacén pequeño compartido por las pantallas del formulario (sin dependencias: funciona igual en las pruebas). El hook
 * vuelve a dibujar el componente cuando cambia lo descargado.
 */
export function useEtiquetasFormulario<T>(selector: (e: EstadoEtiquetas) => T): T {
  const [, forzar] = useState(0);
  useEffect(() => {
    const oyente = () => forzar((n) => n + 1);
    oyentes.add(oyente);
    return () => {
      oyentes.delete(oyente);
    };
  }, []);
  return selector(estado);
}
useEtiquetasFormulario.getState = (): EstadoEtiquetas => estado;

/** Lee la copia local (sin señal) y la deja en el almacén. Sin copia o con error se conservan las vigentes. */
export async function cargarEtiquetasFormulario(repo: Pick<ConfiguracionFormularioCacheRepository, 'obtener'>): Promise<void> {
  try {
    const configuracion = await repo.obtener();
    if (configuracion) useEtiquetasFormulario.getState().establecer(configuracion.etiquetas);
  } catch {
    // Sin acceso a la copia local se quedan las etiquetas de fábrica.
  }
}

export function etiquetasCebo(catalogos: readonly CatalogoEtiquetas[] | null): Record<TipoCeboDrt, string> {
  return Object.fromEntries(
    TipoCeboDrtSchema.options.map((codigo) => [codigo, etiquetaCodificada(catalogos, 'tipos-cebo', codigo)]),
  ) as Record<TipoCeboDrt, string>;
}

/** Opciones de tipo de cebo en el orden de Mantenimiento (solo los códigos que la app conoce). */
export function opcionesCebo(catalogos: readonly CatalogoEtiquetas[] | null): Array<{ valor: TipoCeboDrt; etiqueta: string }> {
  return opcionesCodificadas(catalogos, 'tipos-cebo').flatMap((o) => {
    const codigo = TipoCeboDrtSchema.safeParse(o.codigo);
    return codigo.success ? [{ valor: codigo.data, etiqueta: o.etiqueta }] : [];
  });
}
