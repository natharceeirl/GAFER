import { z } from 'zod';
import type { EstadoEstacionPlanilla, EstadoFisicoEstacion } from './inspeccion';

export const ColorAuraSchema = z.enum(['SIN_COLOR', 'VERDE', 'AMARILLO', 'NARANJA', 'ROJO']);
export type ColorAura = z.infer<typeof ColorAuraSchema>;

export const ColorIconoSchema = z.enum(['VERDE', 'ROJO']);
export type ColorIcono = z.infer<typeof ColorIconoSchema>;

/**
 * Spec Mapas §5.2 — forma del ícono anterior a GAF-102: círculo para cebo raticida, cuadrado para otro tipo de trampa.
 * Se conserva para las apps y los reportes anteriores; el mapa dibuja ahora el tipo de dispositivo (`TipoDispositivo`).
 */
export const TipoEstacionSchema = z.enum(['CEBO_RATICIDA', 'TRAMPA_MECANICA']);
export type TipoEstacion = z.infer<typeof TipoEstacionSchema>;

/** GAF-102 — tipos de dispositivo de la leyenda de los reportes de GAFER (triángulo de color), en el orden de la leyenda. */
export const TIPOS_DISPOSITIVO = ['CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA'] as const;

/** Lo que el técnico elige en la app para una estación. */
export const TipoDispositivoElegibleSchema = z.enum(TIPOS_DISPOSITIVO);
export type TipoDispositivoElegible = z.infer<typeof TipoDispositivoElegibleSchema>;

/**
 * Tipo de dispositivo de una estación del mapa. `TRAMPA_SIN_ESPECIFICAR` es provisional: las estaciones registradas antes
 * de GAF-102 como "otra trampa" (cuadrado) no dicen de qué trampa se trata; quedan así hasta que el técnico elija su tipo.
 */
export const TipoDispositivoSchema = z.enum([...TIPOS_DISPOSITIVO, 'TRAMPA_SIN_ESPECIFICAR']);
export type TipoDispositivo = z.infer<typeof TipoDispositivoSchema>;

/** GAF-102 — estado de la estación en la visita (círculo de color de la leyenda de GAFER). */
export const EstadoVisitaEstacionSchema = z.enum(['SIN_ACTIVIDAD', 'CON_ACTIVIDAD', 'SIN_INSPECCION', 'CAMBIO_CEBO']);
export type EstadoVisitaEstacion = z.infer<typeof EstadoVisitaEstacionSchema>;

export const EstacionSchema = z.object({
  id: z.string().uuid(),
  numero: z.number().int().positive(),
  tipoEstacion: TipoEstacionSchema,
  colorIcono: ColorIconoSchema,
  colorAura: ColorAuraSchema,
  /** GAF-102: el servidor siempre lo envía; falta en los reportes congelados antes (se lee de `tipoEstacion`). */
  tipoDispositivo: TipoDispositivoSchema.optional(),
  /** GAF-102: el servidor siempre lo envía; falta en los reportes congelados antes (se lee de `colorIcono`). */
  estadoVisita: EstadoVisitaEstacionSchema.optional(),
});
export type Estacion = z.infer<typeof EstacionSchema>;

/** Una estación registrada como círculo es cebo raticida; como cuadrado, una trampa que no se especificó. */
export function tipoDispositivoDesdeTipoEstacion(tipo: TipoEstacion): TipoDispositivo {
  return tipo === 'CEBO_RATICIDA' ? 'CEBO_RATICIDA' : 'TRAMPA_SIN_ESPECIFICAR';
}

/** Forma anterior que corresponde a un tipo de dispositivo: solo el cebo raticida es círculo. */
export function tipoEstacionDe(tipo: TipoDispositivo): TipoEstacion {
  return tipo === 'CEBO_RATICIDA' ? 'CEBO_RATICIDA' : 'TRAMPA_MECANICA';
}

/**
 * Tipo de dispositivo de una estación en una visita.
 * - Si se declara `tipoDispositivo`, ese (el técnico puede corregirlo o cambiar el dispositivo en cualquier visita).
 * - Una app anterior a GAF-102 solo envía la forma (`tipoEstacion`): si coincide con la del tipo que la estación ya tenía,
 *   lo conserva; si no, toma el tipo de esa forma.
 * - Sin nada declarado, el que la estación ya tenía (`previo`), o `undefined` si es nueva.
 */
export function resolverTipoDispositivo(
  declarado: { tipoDispositivo?: TipoDispositivo; tipoEstacion?: TipoEstacion },
  previo?: TipoDispositivo,
): TipoDispositivo | undefined {
  if (declarado.tipoDispositivo) return declarado.tipoDispositivo;
  if (declarado.tipoEstacion) {
    return previo && tipoEstacionDe(previo) === declarado.tipoEstacion ? previo : tipoDispositivoDesdeTipoEstacion(declarado.tipoEstacion);
  }
  return previo;
}

/** Lo de la inspección de una estación que decide su estado en la visita. */
export interface DatosEstadoVisita {
  huboConsumo: boolean;
  estadoFisico?: EstadoFisicoEstacion;
  /** Estado que el técnico marcó en la planilla DRT; falta en las inspecciones sincronizadas antes de GAF-102. */
  estadoEstacion?: EstadoEstacionPlanilla;
}

/**
 * Estado de la estación en la visita, derivado de lo que registra la planilla DRT. Precedencia:
 *  1. SIN_INSPECCION: la planilla la marca sin acceso o extraviada (no se pudo revisar).
 *  2. CON_ACTIVIDAD: hubo consumo (cebo consumido o trampa con captura).
 *  3. CAMBIO_CEBO: sin consumo pero en malas condiciones (el cebo se cambia por mal estado).
 *  4. SIN_ACTIVIDAD: lo demás, incluida la visita de instalación (`null`: cebo nuevo, sin inspección que evaluar).
 */
export function estadoVisitaDe(inspeccion: DatosEstadoVisita | null): EstadoVisitaEstacion {
  if (!inspeccion) return 'SIN_ACTIVIDAD';
  if (inspeccion.estadoEstacion === 'SIN_ACCESO' || inspeccion.estadoEstacion === 'EXTRAVIADA') return 'SIN_INSPECCION';
  if (inspeccion.huboConsumo || inspeccion.estadoEstacion === 'CON_CONSUMO') return 'CON_ACTIVIDAD';
  if (inspeccion.estadoFisico === 'MALAS_CONDICIONES') return 'CAMBIO_CEBO';
  return 'SIN_ACTIVIDAD';
}

/** Estado de una estación ya calculada; las guardadas antes de GAF-102 lo toman del ícono (rojo = con consumo). */
export function estadoVisitaDeEstacion(estacion: Pick<Estacion, 'colorIcono' | 'estadoVisita'>): EstadoVisitaEstacion {
  return estacion.estadoVisita ?? (estacion.colorIcono === 'ROJO' ? 'CON_ACTIVIDAD' : 'SIN_ACTIVIDAD');
}

/** Tipo de una estación ya calculada; las guardadas antes de GAF-102 lo toman de su forma. */
export function tipoDispositivoDeEstacion(estacion: Pick<Estacion, 'tipoEstacion' | 'tipoDispositivo'>): TipoDispositivo {
  return estacion.tipoDispositivo ?? tipoDispositivoDesdeTipoEstacion(estacion.tipoEstacion);
}

export interface EntradaLeyenda {
  texto: string;
  /** Color de la leyenda impresa de GAFER (hex), el mismo en la web y en el PDF. */
  color: string;
}

/** Triángulo: tipo de dispositivo. */
export const LEYENDA_TIPO_DISPOSITIVO: Record<TipoDispositivo, EntradaLeyenda> = {
  CEBO_RATICIDA: { texto: 'Cebo raticida', color: '#d32f2f' },
  TRAMPA_GOMA: { texto: 'Trampa de goma', color: '#f2c200' },
  TRAMPA_GOLPE: { texto: 'Trampa de golpe', color: '#1c1c1c' },
  TRAMPA_CAPTURA: { texto: 'Trampa de captura', color: '#ef6c00' },
  TRAMPA_SIN_ESPECIFICAR: { texto: 'Trampa sin especificar', color: '#8a8f98' },
};

/** Círculo: estado en la visita. */
export const LEYENDA_ESTADO_VISITA: Record<EstadoVisitaEstacion, EntradaLeyenda> = {
  SIN_ACTIVIDAD: { texto: 'Sin actividad', color: '#2e9d4f' },
  CON_ACTIVIDAD: { texto: 'Con actividad', color: '#f06ba8' },
  SIN_INSPECCION: { texto: 'Sin inspección', color: '#f3e3b5' },
  CAMBIO_CEBO: { texto: 'Cambio de cebo por mal estado', color: '#4fc3f7' },
};
