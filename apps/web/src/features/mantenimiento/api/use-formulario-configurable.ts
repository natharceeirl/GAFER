import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CampoPersonalizadoActualizacion, CampoPersonalizadoRegistro, CatalogoEtiquetasId, OpcionEtiquetada } from '@gafer/contracts';
import { establecerEtiquetasVigentes } from '../model/catalogos-etiquetas';
import {
  actualizarCampoPersonalizado,
  actualizarEtiquetasCatalogo,
  agregarOpcionPersonalizada,
  crearCampoPersonalizado,
  editarOpcionPersonalizada,
  listarCatalogosPersonalizados,
  listarCamposPersonalizados,
  listarEtiquetasCatalogo,
} from './formulario-configurable-api';

export const formularioConfigurableKeys = {
  etiquetas: ['mantenimiento', 'etiquetas-catalogo'] as const,
  catalogosPersonalizados: ['mantenimiento', 'catalogos-personalizados'] as const,
  campos: ['mantenimiento', 'campos-personalizados'] as const,
};

/**
 * Etiquetas de los códigos fijos. Al llegar, las pantallas que muestran presentaciones y tipos de equipo usan las
 * editadas (ver `catalogos-etiquetas`).
 */
export function useEtiquetasCatalogo(habilitado = true) {
  const consulta = useQuery({ queryKey: formularioConfigurableKeys.etiquetas, queryFn: listarEtiquetasCatalogo, enabled: habilitado });
  useEffect(() => {
    if (consulta.data) establecerEtiquetasVigentes(consulta.data);
  }, [consulta.data]);
  return consulta;
}

export function useActualizarEtiquetasCatalogo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, opciones }: { id: CatalogoEtiquetasId; opciones: OpcionEtiquetada[] }) => actualizarEtiquetasCatalogo(id, opciones),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: formularioConfigurableKeys.etiquetas, refetchType: 'all' }),
  });
}

export function useCatalogosPersonalizados() {
  return useQuery({ queryKey: formularioConfigurableKeys.catalogosPersonalizados, queryFn: listarCatalogosPersonalizados });
}

export function useGuardarOpcionPersonalizada(id: CatalogoEtiquetasId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (datos: OpcionEtiquetada | { codigo: string; cambios: Parameters<typeof editarOpcionPersonalizada>[2] }) =>
      'cambios' in datos ? editarOpcionPersonalizada(id, datos.codigo, datos.cambios) : agregarOpcionPersonalizada(id, datos),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: formularioConfigurableKeys.catalogosPersonalizados }),
  });
}

export function useCamposPersonalizados(habilitado = true) {
  return useQuery({ queryKey: formularioConfigurableKeys.campos, queryFn: listarCamposPersonalizados, enabled: habilitado });
}

function useInvalidarCampos() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: formularioConfigurableKeys.campos, refetchType: 'all' });
}

export function useCrearCampoPersonalizado() {
  const invalidar = useInvalidarCampos();
  return useMutation({ mutationFn: (datos: CampoPersonalizadoRegistro) => crearCampoPersonalizado(datos), onSuccess: invalidar });
}

export function useActualizarCampoPersonalizado() {
  const invalidar = useInvalidarCampos();
  return useMutation({
    mutationFn: ({ id, cambios }: { id: string; cambios: CampoPersonalizadoActualizacion }) => actualizarCampoPersonalizado(id, cambios),
    onSuccess: invalidar,
  });
}
