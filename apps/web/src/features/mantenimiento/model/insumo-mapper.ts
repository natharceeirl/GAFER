import type { CategoriaToxicologica, Insumo, InsumoActualizacion, InsumoRegistro, PresentacionInsumo, UnidadMedidaInsumo } from '@gafer/contracts';
import { repartirError, type ErroresDeServidor } from '../../cliente-expediente/model/errores-servidor';

/**
 * Traducción entre el API de insumos (`/mantenimiento/insumos`) y el formulario.
 *  - El proveedor nulo se muestra como texto vacío y, vacío, se manda como nulo (para poder quitarlo).
 *  - El estado no viaja en el alta ni en la edición: tiene sus propias rutas (`activar` / `desactivar`).
 *  - La autorización DIGESA (`resolucionKey`, resolución directoral en PDF) es obligatoria en el alta (spec §7.4). Un
 *    insumo antiguo sin ella se sigue editando: vacía, la edición no la manda.
 *  - Ficha técnica: todo opcional. Un texto vacío viaja como nulo (borra el dato); las presentaciones comerciales
 *    se escriben separadas por comas; una fila de ingrediente activo totalmente vacía se descarta.
 */

export interface IngredienteFormulario {
  nombre: string;
  concentracion: string;
}

/** Campos de la ficha técnica y del registro sanitario, tal como los edita el formulario. */
export interface DatosFichaTecnica {
  resolucionRegistro: string;
  /** AAAA-MM-DD o vacío. */
  fechaVencimientoRegistro: string;
  categoriaToxicologica: CategoriaToxicologica | '';
  antidoto: string;
  periodoReingreso: string;
  ingredientesActivos: IngredienteFormulario[];
  formulacion: string;
  grupoQuimico: string;
  modoAccion: string;
  claseUso: string;
  titularRegistro: string;
  /** Envases separados por comas: "1 L, 4 L". */
  presentacionesComerciales: string;
}

export const FICHA_TECNICA_VACIA: DatosFichaTecnica = {
  resolucionRegistro: '',
  fechaVencimientoRegistro: '',
  categoriaToxicologica: '',
  antidoto: '',
  periodoReingreso: '',
  ingredientesActivos: [],
  formulacion: '',
  grupoQuimico: '',
  modoAccion: '',
  claseUso: '',
  titularRegistro: '',
  presentacionesComerciales: '',
};

const TEXTOS_FICHA = ['resolucionRegistro', 'antidoto', 'periodoReingreso', 'formulacion', 'grupoQuimico', 'modoAccion', 'claseUso', 'titularRegistro'] as const;

export interface DatosInsumo extends DatosFichaTecnica {
  nombreComercial: string;
  principioActivo: string;
  presentacion: PresentacionInsumo | '';
  unidadMedida: UnidadMedidaInsumo | '';
  registroDigesa: string;
  concentracion: string;
  dosisEstandar: string;
  proveedor: string;
  /** Clave de la ficha técnica en el almacenamiento; vacía mientras no se haya subido el PDF. */
  fichaTecnicaKey: string;
  /** Clave de la hoja MSDS en el almacenamiento; vacía mientras no se haya subido el PDF. */
  hojaMsdsKey: string;
  /** Clave del PDF de la autorización DIGESA (resolución directoral); vacía si aún no se subió. */
  resolucionKey: string;
}

export function datosDeInsumo(i: Insumo): DatosInsumo {
  return {
    nombreComercial: i.nombreComercial.trim(),
    principioActivo: i.principioActivo,
    presentacion: i.presentacion,
    unidadMedida: i.unidadMedida,
    registroDigesa: i.registroDigesa,
    concentracion: i.concentracion,
    dosisEstandar: i.dosisEstandar,
    proveedor: i.proveedor ?? '',
    fichaTecnicaKey: i.fichaTecnicaKey,
    hojaMsdsKey: i.hojaMsdsKey,
    resolucionKey: i.resolucionKey ?? '',
    ...fichaDeInsumo(i),
  };
}

function fichaDeInsumo(i: Insumo): DatosFichaTecnica {
  const ficha: DatosFichaTecnica = {
    ...FICHA_TECNICA_VACIA,
    fechaVencimientoRegistro: i.fechaVencimientoRegistro ?? '',
    categoriaToxicologica: i.categoriaToxicologica ?? '',
    ingredientesActivos: (i.ingredientesActivos ?? []).map((x) => ({ ...x })),
    presentacionesComerciales: (i.presentacionesComerciales ?? []).join(', '),
  };
  for (const campo of TEXTOS_FICHA) ficha[campo] = i[campo] ?? '';
  return ficha;
}

const nulo = (texto: string): string | null => (texto.trim() === '' ? null : texto.trim());

/** Ficha técnica del cuerpo: los textos vacíos como nulo, sin filas de ingrediente vacías. */
function fichaDelCuerpo(d: DatosFichaTecnica) {
  const textos = Object.fromEntries(TEXTOS_FICHA.map((c) => [c, nulo(d[c])])) as Record<(typeof TEXTOS_FICHA)[number], string | null>;
  return {
    ...textos,
    fechaVencimientoRegistro: nulo(d.fechaVencimientoRegistro),
    categoriaToxicologica: d.categoriaToxicologica === '' ? null : d.categoriaToxicologica,
    ingredientesActivos: d.ingredientesActivos
      .map((x) => ({ nombre: x.nombre.trim(), concentracion: x.concentracion.trim() }))
      .filter((x) => x.nombre !== '' || x.concentracion !== ''),
    presentacionesComerciales: d.presentacionesComerciales
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p !== ''),
  };
}

/** Cuerpo común del alta y la edición. La presentación y la unidad ya se validaron como elegidas antes de llegar aquí. */
function ficha(d: DatosInsumo): InsumoRegistro {
  const proveedor = d.proveedor.trim();
  return {
    nombreComercial: d.nombreComercial.trim(),
    principioActivo: d.principioActivo.trim(),
    presentacion: d.presentacion as PresentacionInsumo,
    unidadMedida: d.unidadMedida as UnidadMedidaInsumo,
    registroDigesa: d.registroDigesa.trim(),
    concentracion: d.concentracion.trim(),
    dosisEstandar: d.dosisEstandar.trim(),
    fichaTecnicaKey: d.fichaTecnicaKey,
    hojaMsdsKey: d.hojaMsdsKey,
    resolucionKey: d.resolucionKey,
    proveedor: proveedor === '' ? null : proveedor,
    ...fichaDelCuerpo(d),
  };
}

/** Cuerpo de `POST /mantenimiento/insumos`; el estado inicial lo fija el servidor (ACTIVO). */
export function registroDeInsumo(d: DatosInsumo): InsumoRegistro {
  return ficha(d);
}

/** Cuerpo de `PATCH /mantenimiento/insumos/:id`; sin resolución adjunta no se manda (insumo antiguo). */
export function actualizacionDeInsumo(d: DatosInsumo): InsumoActualizacion {
  const { resolucionKey, ...resto } = ficha(d);
  return resolucionKey === '' ? resto : { ...resto, resolucionKey };
}

/** Campo del formulario al que corresponde una ruta del cuerpo del API. */
export function campoDeRutaInsumo(ruta: string): keyof DatosInsumo | null {
  const campos: Array<keyof DatosInsumo> = [
    'nombreComercial',
    'principioActivo',
    'presentacion',
    'unidadMedida',
    'registroDigesa',
    'concentracion',
    'dosisEstandar',
    'proveedor',
    'fichaTecnicaKey',
    'hojaMsdsKey',
    'resolucionKey',
    ...TEXTOS_FICHA,
    'fechaVencimientoRegistro',
    'categoriaToxicologica',
    'ingredientesActivos',
    'presentacionesComerciales',
  ];
  return campos.find((c) => c === ruta) ?? null;
}

/** Reparte un error del API entre los campos del formulario del insumo y un mensaje general. */
export function camposDeErrorInsumo(error: unknown): ErroresDeServidor<keyof DatosInsumo> {
  return repartirError(error, campoDeRutaInsumo, (mensaje) => {
    if (/digesa/i.test(mensaje)) return { registroDigesa: 'Ya existe un insumo con ese registro DIGESA.' };
    return /unidad de medida/i.test(mensaje) ? { unidadMedida: mensaje } : null;
  });
}
