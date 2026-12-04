import { describe, expect, it } from 'vitest';
import { EstadoVisibleTrabajoSchema, FrecuenciaServicioSchema, TipoServicioSchema } from '@gafer/contracts';
import {
  ESTADOS_TRABAJO,
  ETIQUETA_ESTADO,
  FRECUENCIAS,
  TIPOS_SERVICIO,
  colorEstadoTrabajo,
  etiquetaEstadoTrabajo,
  etiquetaFrecuencia,
  etiquetaTipoServicio,
  nombreTipoServicio,
} from './catalogos-servicio';

describe('catálogos de servicio: código del API ↔ etiqueta de pantalla', () => {
  it('ofrece todas las frecuencias del contrato, con su etiqueta capitalizada', () => {
    expect(FRECUENCIAS.map((f) => f.codigo)).toEqual(FrecuenciaServicioSchema.options);
    expect(etiquetaFrecuencia('QUINCENAL')).toBe('Quincenal');
    expect(etiquetaFrecuencia('PUNTUAL')).toBe('Puntual');
  });

  it('ofrece los 7 tipos del contrato y arma la etiqueta "CÓDIGO — nombre"', () => {
    expect(TIPOS_SERVICIO.map((t) => t.id)).toEqual(TipoServicioSchema.options);
    expect(etiquetaTipoServicio('DRT')).toBe('DRT — Desratización');
  });

  it('da el nombre del tipo en palabras, sin el código', () => {
    expect(nombreTipoServicio('DRT')).toBe('Desratización');
    expect(nombreTipoServicio('LRA')).toBe('Limpieza de reservorios de agua potable');
  });

  it('etiqueta el estado', () => {
    expect(ETIQUETA_ESTADO.ACTIVO).toBe('Activo');
    expect(ETIQUETA_ESTADO.INACTIVO).toBe('Inactivo');
  });

  it('etiqueta los cuatro estados de trabajo del contrato y les da color (GAF-99)', () => {
    expect(ESTADOS_TRABAJO.map((e) => e.codigo)).toEqual(EstadoVisibleTrabajoSchema.options);
    expect(etiquetaEstadoTrabajo('PROGRAMADO')).toBe('Programado');
    expect(etiquetaEstadoTrabajo('PENDIENTE')).toBe('Pendiente');
    expect(etiquetaEstadoTrabajo('EJECUTADO')).toBe('Ejecutado');
    expect(etiquetaEstadoTrabajo('CONCLUIDO')).toBe('Concluido');
    expect(etiquetaEstadoTrabajo('CANCELADO')).toBe('Cancelado');
    expect(colorEstadoTrabajo('CONCLUIDO')).toBe('VERDE');
    expect(colorEstadoTrabajo('PENDIENTE')).toBe('NARANJA');
    expect(colorEstadoTrabajo('PROGRAMADO')).toBe('SIN_COLOR');
    expect(colorEstadoTrabajo('CANCELADO')).toBe('ROJO');
  });
});
