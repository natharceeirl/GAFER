import { CodigoCatalogoMantenimientoSchema, etiquetaCodificada, opcionesCodificadas, type CatalogoEtiquetas } from '@gafer/contracts';
import type {
  CargoPersonal,
  CatalogoEtiquetasId,
  OpcionEtiquetada,
  EstadoActivoInactivo,
  EstadoOperativoEquipo,
  PresentacionInsumo,
  TipoEquipo,
  UnidadMedidaInsumo,
} from '@gafer/contracts';

/**
 * Único módulo donde los códigos de la base de datos (los de `@gafer/contracts`) se convierten en la etiqueta
 * que ve la persona usuaria: estado operativo y tipo de equipo, presentación y unidad de los insumos, y estado
 * activo. El dominio y los formularios trabajan con códigos; solo al dibujar el texto pasan por aquí.
 */

interface Entrada<C extends string> {
  codigo: C;
  etiqueta: string;
}

export interface OpcionPersonalizada extends OpcionEtiquetada {
  activo: boolean;
}

export type CatalogosPersonalizados = Partial<Record<CatalogoEtiquetasId, OpcionPersonalizada[]>>;

export function normalizarCodigoPersonalizado(valor: string): string {
  return valor.trim().toUpperCase();
}

/** El código de la base es `FUERA_SERVICIO`; la pantalla dice "Fuera de servicio". */
export const ESTADOS_OPERATIVOS: Array<Entrada<EstadoOperativoEquipo>> = [
  { codigo: 'OPERATIVO', etiqueta: 'Operativo' },
  { codigo: 'MANTENIMIENTO', etiqueta: 'En mantenimiento' },
  { codigo: 'FUERA_SERVICIO', etiqueta: 'Fuera de servicio' },
];

/**
 * Tipos de equipo y presentaciones de insumo: sus etiquetas se editan en Mantenimiento (§13). Son enlaces vivos que se
 * reemplazan cuando llegan las etiquetas del API (`establecerEtiquetasVigentes`); hasta entonces, las de fábrica.
 */
const entradas = <C extends string>(catalogos: readonly CatalogoEtiquetas[] | null, id: 'tipos-equipo' | 'presentaciones-insumo') =>
  opcionesCodificadas(catalogos, id).map((o) => ({ codigo: o.codigo as C, etiqueta: o.etiqueta }));

let vigentes: CatalogoEtiquetas[] | null = null;
export let TIPOS_EQUIPO: Array<Entrada<TipoEquipo>> = entradas<TipoEquipo>(null, 'tipos-equipo');
export let PRESENTACIONES: Array<Entrada<PresentacionInsumo>> = entradas<PresentacionInsumo>(null, 'presentaciones-insumo');

export function opcionesCatalogoMantenimiento(
  id: 'tipos-equipo' | 'presentaciones-insumo',
  personalizadas: CatalogosPersonalizados | undefined,
  seleccionado: string,
): OpcionEtiquetada[] {
  const opciones = [...(id === 'tipos-equipo' ? TIPOS_EQUIPO : PRESENTACIONES)];
  const opcionesPersonalizadas = personalizadas?.[id] ?? [];
  for (const opcion of opcionesPersonalizadas) {
    if (opcion.activo && CodigoCatalogoMantenimientoSchema.safeParse(opcion.codigo).success && !opciones.some(({ codigo }) => codigo === opcion.codigo)) {
      opciones.push(opcion);
    }
  }

  // Al editar, el registro puede conservar una opción desactivada o ausente del catálogo.
  if (seleccionado && !opciones.some(({ codigo }) => codigo === seleccionado)) {
    const etiqueta = opcionesPersonalizadas.find(({ codigo }) => codigo === seleccionado)?.etiqueta ?? seleccionado;
    opciones.push({ codigo: seleccionado, etiqueta });
  }
  return opciones;
}

/** Etiquetas editadas en Mantenimiento (las entrega `useEtiquetasCatalogo`). */
export function establecerEtiquetasVigentes(catalogos: CatalogoEtiquetas[]): void {
  vigentes = catalogos;
  TIPOS_EQUIPO = entradas<TipoEquipo>(catalogos, 'tipos-equipo');
  PRESENTACIONES = entradas<PresentacionInsumo>(catalogos, 'presentaciones-insumo');
}

export const UNIDADES_MEDIDA: Array<Entrada<UnidadMedidaInsumo>> = [
  { codigo: 'ML', etiqueta: 'Mililitros (ml)' },
  { codigo: 'L', etiqueta: 'Litros (L)' },
  { codigo: 'G', etiqueta: 'Gramos (g)' },
  { codigo: 'KG', etiqueta: 'Kilogramos (kg)' },
  { codigo: 'SOBRE', etiqueta: 'Sobres' },
  { codigo: 'BLOQUE', etiqueta: 'Bloques' },
  { codigo: 'UNIDAD', etiqueta: 'Unidades' },
];

/** Cargo del personal (§7.6); el código de la base es `TECNICO_OPERADOR`. */
export const CARGOS_PERSONAL: Array<Entrada<CargoPersonal>> = [
  { codigo: 'ADMINISTRADOR', etiqueta: 'Administrador' },
  { codigo: 'SUPERVISOR', etiqueta: 'Supervisor' },
  { codigo: 'TECNICO_OPERADOR', etiqueta: 'Técnico Operador' },
];

const ESTADOS_ACTIVOS: Array<Entrada<EstadoActivoInactivo>> = [
  { codigo: 'ACTIVO', etiqueta: 'Activo' },
  { codigo: 'INACTIVO', etiqueta: 'Inactivo' },
];

/** Etiqueta de un código; si el API entrega uno que la pantalla no conoce, se muestra tal cual. */
function etiquetaDe<C extends string>(lista: Array<Entrada<C>>, codigo: C): string {
  return lista.find((e) => e.codigo === codigo)?.etiqueta ?? codigo;
}

export const etiquetaEstadoOperativo = (codigo: EstadoOperativoEquipo) => etiquetaDe(ESTADOS_OPERATIVOS, codigo);
export const etiquetaTipoEquipo = (codigo: TipoEquipo) => etiquetaCodificada(vigentes, 'tipos-equipo', codigo);
export const etiquetaPresentacion = (codigo: PresentacionInsumo) => etiquetaCodificada(vigentes, 'presentaciones-insumo', codigo);
export const etiquetaCebo = (codigo: string) => etiquetaCodificada(vigentes, 'tipos-cebo', codigo);
export const etiquetaUnidad = (codigo: UnidadMedidaInsumo) => etiquetaDe(UNIDADES_MEDIDA, codigo);
export const etiquetaEstadoActivo = (codigo: EstadoActivoInactivo) => etiquetaDe(ESTADOS_ACTIVOS, codigo);
export const etiquetaCargo = (codigo: CargoPersonal) => etiquetaDe(CARGOS_PERSONAL, codigo);
