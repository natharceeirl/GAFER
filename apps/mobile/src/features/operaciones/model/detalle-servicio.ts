/**
 * Detalle propio de cada servicio (DSS, DSF, LRA, LTG), según el acta integral y el acta de limpieza de reservorios.
 *
 * Lo que ya capturan otros pasos NO se repite aquí: el método de aplicación vive en `metodos`, el producto, su lote y su
 * cantidad en `insumos` (el informe los toma de ahí). Este bloque guarda lo que solo existe en cada servicio: volumen de
 * solución, insecto u objetivo, trampas y estaciones de insectos, y los datos del reservorio o la trampa de grasa.
 *
 * Los nombres de campo son los que lee el informe (`registroDesdeServicio` en la API): `detalleServicio.tipo` discrimina.
 */
import type { TipoServicio } from '@gafer/contracts';

export const INSECTOS_OBJETIVO = [
  'Moscas y mosquitos',
  'Hormigas',
  'Cucarachas',
  'Arañas',
  'Gorgojos',
  'Polillas',
  'Chinches y chirimachas',
  'Otros',
] as const;

export const OBJETIVOS_DESINFECCION = ['Virus', 'Bacterias', 'Hongos', 'Otros'] as const;

export const TIPOS_RESERVORIO = ['Cisterna subterránea', 'Tanque elevado'] as const;
export const UBICACIONES_RESERVORIO = ['Elevado', 'Nivel del suelo', 'Subterráneo'] as const;

export const EPP_LRA = ['Botas blancas', 'Traje impermeable', 'Guantes', 'Mascarilla', 'Lentes'] as const;
export const EPP_LTG = ['Traje impermeable', 'Guantes', 'Mascarilla con filtro', 'Polo', 'Jean', 'Botas negras'] as const;

export const HERRAMIENTAS_LRA = [
  'Escobas',
  'Reflector',
  'Recogedor',
  'Extensiones',
  'Bombas sumergibles',
  'Escaleras',
  'Mangueras',
  'Presurizadores',
  'Esponjas',
  'Baldes',
] as const;
export const HERRAMIENTAS_LTG = ['Baldes', 'Espátula', 'Bolsas', 'Esponjas'] as const;

export const ESTADOS_DISPOSITIVO_INSECTOS = ['Instalada', 'Con mantenimiento', 'Dañada', 'Retirada'] as const;

/** Trampa de luz o estación de control de insectos. */
export interface DispositivoInsectos {
  /** Identificador local estable (no viaja como dato del servicio). */
  id: string;
  codigo: string;
  ubicacion: string;
  estado: string;
  /** Insectos capturados; vacío = no se contó. */
  capturas?: number;
}

export interface DetalleDss {
  tipo: 'DSS';
  /** Volumen de solución preparada, en litros (el "Vol. de solución" del acta). */
  volumenSolucionL?: number;
  insectosObjetivo: string[];
  /** Detalle cuando se marca "Otros". */
  insectoOtro: string;
  trampasLuz: DispositivoInsectos[];
  estacionesInsectos: DispositivoInsectos[];
}

export interface DetalleDsf {
  tipo: 'DSF';
  volumenSolucionL?: number;
  objetivos: string[];
  objetivoOtro: string;
}

export interface DetalleLra {
  tipo: 'LRA';
  tipoReservorio: string;
  ubicacion: string;
  /** N° de piso cuando el reservorio es elevado. */
  piso: string;
  capacidadM3?: number;
  epp: string[];
  herramientas: string[];
}

export interface DetalleLtg {
  tipo: 'LTG';
  capacidadL?: number;
  epp: string[];
  herramientas: string[];
}

export type DetalleServicio = DetalleDss | DetalleDsf | DetalleLra | DetalleLtg;

export type TipoServicioConDetalle = DetalleServicio['tipo'];

export function tieneDetalleServicio(tipo: TipoServicio): tipo is TipoServicioConDetalle {
  return tipo === 'DSS' || tipo === 'DSF' || tipo === 'LRA' || tipo === 'LTG';
}

/** Detalle vacío del servicio; `undefined` si el servicio no tiene bloque propio (DRT, LTS, LAM). */
export function detalleServicioVacio(tipo: TipoServicio): DetalleServicio | undefined {
  switch (tipo) {
    case 'DSS':
      return { tipo, insectosObjetivo: [], insectoOtro: '', trampasLuz: [], estacionesInsectos: [] };
    case 'DSF':
      return { tipo, objetivos: [], objetivoOtro: '' };
    case 'LRA':
      return { tipo, tipoReservorio: '', ubicacion: '', piso: '', epp: [], herramientas: [] };
    case 'LTG':
      return { tipo, epp: [], herramientas: [] };
    default:
      return undefined;
  }
}

/** Detalle del formulario listo para editar: el guardado si es del mismo servicio; si no, uno vacío. */
export function detalleServicioDe(tipo: TipoServicio, guardado: DetalleServicio | undefined): DetalleServicio | undefined {
  const vacio = detalleServicioVacio(tipo);
  if (!vacio) return undefined;
  return guardado && guardado.tipo === tipo ? ({ ...vacio, ...guardado } as DetalleServicio) : vacio;
}

function conTexto(v: string | undefined): boolean {
  return Boolean(v && v.trim() !== '');
}

function positivo(n: number | undefined): boolean {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

function negativo(n: number | undefined): boolean {
  return typeof n === 'number' && (!Number.isFinite(n) || n < 0);
}

/**
 * Faltantes del detalle por campo exacto (clave `detalle.*`), para marcar el control y contar por paso.
 * Obligatorio lo que el acta pide siempre: insecto u objetivo, tipo y capacidad del reservorio, capacidad de la trampa.
 * Opcional lo dudoso (volumen de solución, ubicación, EPP, herramientas, trampas y estaciones); lo escrito se valida.
 */
export function validarDetalleCampos(tipo: TipoServicio, detalle: DetalleServicio | undefined): Record<string, string> {
  const campos: Record<string, string> = {};
  const d = detalleServicioDe(tipo, detalle);
  if (!d) return campos;

  switch (d.tipo) {
    case 'DSS':
      if (d.insectosObjetivo.length === 0) campos['detalle.insectosObjetivo'] = 'Elija al menos un insecto objetivo.';
      else if (d.insectosObjetivo.includes('Otros') && !conTexto(d.insectoOtro)) {
        campos['detalle.insectoOtro'] = 'Indique cuál es el otro insecto.';
      }
      if (negativo(d.volumenSolucionL)) campos['detalle.volumenSolucionL'] = 'El volumen no puede ser negativo.';
      d.trampasLuz.forEach((t, i) => {
        if (negativo(t.capturas)) campos[`detalle.trampasLuz.${i}.capturas`] = 'Las capturas no pueden ser negativas.';
      });
      d.estacionesInsectos.forEach((t, i) => {
        if (negativo(t.capturas)) campos[`detalle.estacionesInsectos.${i}.capturas`] = 'Las capturas no pueden ser negativas.';
      });
      break;
    case 'DSF':
      if (d.objetivos.length === 0) campos['detalle.objetivos'] = 'Elija al menos un objetivo de la desinfección.';
      else if (d.objetivos.includes('Otros') && !conTexto(d.objetivoOtro)) {
        campos['detalle.objetivoOtro'] = 'Indique cuál es el otro objetivo.';
      }
      if (negativo(d.volumenSolucionL)) campos['detalle.volumenSolucionL'] = 'El volumen no puede ser negativo.';
      break;
    case 'LRA':
      if (!conTexto(d.tipoReservorio)) campos['detalle.tipoReservorio'] = 'Elija el tipo de reservorio.';
      if (!positivo(d.capacidadM3)) campos['detalle.capacidadM3'] = 'Ingrese la capacidad en m³ (mayor a 0).';
      break;
    case 'LTG':
      if (!positivo(d.capacidadL)) campos['detalle.capacidadL'] = 'Ingrese la capacidad en litros (mayor a 0).';
      break;
  }
  return campos;
}

/** Mensaje único del bloque `detalle` para el cierre (el primero de sus faltantes), o `undefined` si está completo. */
export function errorDetalleCierre(tipo: TipoServicio, detalle: DetalleServicio | undefined): string | undefined {
  return Object.values(validarDetalleCampos(tipo, detalle))[0];
}
