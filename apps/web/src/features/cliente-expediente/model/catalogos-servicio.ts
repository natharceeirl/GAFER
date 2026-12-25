import type { ColorAura, EstadoActivoInactivo, EstadoVisibleTrabajo, FrecuenciaServicio, TipoServicio } from '@gafer/contracts';

/**
 * Único módulo donde el código del API se convierte en etiqueta de pantalla (y al revés) para los
 * servicios contratados: tipo, frecuencia, estado y estado de trabajo. Los componentes y las validaciones trabajan con
 * los códigos de `@gafer/contracts`; solo al dibujar el texto pasan por aquí.
 */

/** Los 7 tipos de servicio (§4). Solo el desarrollador los edita (§7.7), por eso son fijos en código. */
export const TIPOS_SERVICIO: Array<{ id: TipoServicio; nombre: string }> = [
  { id: 'DSF', nombre: 'Desinfección' },
  { id: 'DSS', nombre: 'Desinsectación' },
  { id: 'DRT', nombre: 'Desratización' },
  { id: 'LRA', nombre: 'Limpieza de reservorios de agua potable' },
  { id: 'LTG', nombre: 'Limpieza de trampas de grasa' },
  { id: 'LTS', nombre: 'Limpieza de tanques sépticos' },
  { id: 'LAM', nombre: 'Limpieza de ambientes' },
];

export const FRECUENCIAS: Array<{ codigo: FrecuenciaServicio; etiqueta: string }> = [
  { codigo: 'DIARIA', etiqueta: 'Diaria' },
  { codigo: 'SEMANAL', etiqueta: 'Semanal' },
  { codigo: 'DECADAL', etiqueta: 'Cada 10 días' },
  { codigo: 'QUINCENAL', etiqueta: 'Quincenal' },
  { codigo: 'MENSUAL', etiqueta: 'Mensual' },
  { codigo: 'BIMESTRAL', etiqueta: 'Bimestral' },
  { codigo: 'TRIMESTRAL', etiqueta: 'Trimestral' },
  { codigo: 'SEMESTRAL', etiqueta: 'Semestral' },
  { codigo: 'ANUAL', etiqueta: 'Anual' },
  { codigo: 'PUNTUAL', etiqueta: 'Puntual' },
];

export const ETIQUETA_ESTADO: Record<EstadoActivoInactivo, string> = { ACTIVO: 'Activo', INACTIVO: 'Inactivo' };

/**
 * Estado visible del trabajo del servicio (GAF-99), con el color de su insignia. PENDIENTE (naranja, el que más
 * llama la atención junto a Cancelado) es el derivado: programado cuya fecha ya pasó.
 */
export const ESTADOS_TRABAJO: Array<{ codigo: EstadoVisibleTrabajo; etiqueta: string; color: ColorAura }> = [
  { codigo: 'PROGRAMADO', etiqueta: 'Programado', color: 'SIN_COLOR' },
  { codigo: 'PENDIENTE', etiqueta: 'Pendiente', color: 'NARANJA' },
  { codigo: 'EJECUTADO', etiqueta: 'Ejecutado', color: 'AMARILLO' },
  { codigo: 'CONCLUIDO', etiqueta: 'Concluido', color: 'VERDE' },
  { codigo: 'CANCELADO', etiqueta: 'Cancelado', color: 'ROJO' },
];

export function etiquetaEstadoTrabajo(codigo: EstadoVisibleTrabajo): string {
  return ESTADOS_TRABAJO.find((e) => e.codigo === codigo)?.etiqueta ?? codigo;
}

export function colorEstadoTrabajo(codigo: EstadoVisibleTrabajo): ColorAura {
  return ESTADOS_TRABAJO.find((e) => e.codigo === codigo)?.color ?? 'SIN_COLOR';
}

export function etiquetaFrecuencia(codigo: FrecuenciaServicio): string {
  return FRECUENCIAS.find((f) => f.codigo === codigo)?.etiqueta ?? codigo;
}

export function etiquetaTipoServicio(id: TipoServicio): string {
  const tipo = TIPOS_SERVICIO.find((t) => t.id === id);
  return tipo ? `${tipo.id} — ${tipo.nombre}` : id;
}

/** Solo el nombre del tipo («Desratización»), para filas donde el código no aporta. */
export function nombreTipoServicio(id: TipoServicio): string {
  return TIPOS_SERVICIO.find((t) => t.id === id)?.nombre ?? id;
}
