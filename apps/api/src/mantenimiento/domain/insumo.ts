import { randomUUID } from 'crypto';

import { CategoriaToxicologicaSchema, FechaSchema, LARGOS_MAXIMOS_FICHA_TECNICA, vigenciaRegistro } from '@gafer/contracts';
import type {
  CategoriaToxicologica,
  EstadoActivoInactivo,
  IngredienteActivo,
  PresentacionInsumo,
  UnidadMedidaInsumo,
  VigenciaRegistro,
} from '@gafer/contracts';

export type { CategoriaToxicologica, IngredienteActivo, PresentacionInsumo, UnidadMedidaInsumo, VigenciaRegistro };
export type EstadoGeneral = EstadoActivoInactivo;

/** Datos de la ficha técnica y del registro sanitario; todos opcionales (los insumos antiguos no los tienen). */
export interface FichaTecnicaInsumo {
  resolucionRegistro?: string | null;
  fechaVencimientoRegistro?: string | null;
  categoriaToxicologica?: CategoriaToxicologica | null;
  antidoto?: string | null;
  periodoReingreso?: string | null;
  ingredientesActivos?: IngredienteActivo[];
  formulacion?: string | null;
  grupoQuimico?: string | null;
  modoAccion?: string | null;
  claseUso?: string | null;
  titularRegistro?: string | null;
  presentacionesComerciales?: string[];
}

const CAMPOS_TEXTO_FICHA = [
  'resolucionRegistro',
  'antidoto',
  'periodoReingreso',
  'formulacion',
  'grupoQuimico',
  'modoAccion',
  'claseUso',
  'titularRegistro',
] as const;
type CampoTextoFicha = (typeof CAMPOS_TEXTO_FICHA)[number];

const ETIQUETAS_TEXTO_FICHA: Record<CampoTextoFicha, string> = {
  resolucionRegistro: 'La resolución del registro',
  antidoto: 'El antídoto',
  periodoReingreso: 'El período de reingreso',
  formulacion: 'La formulación',
  grupoQuimico: 'El grupo químico',
  modoAccion: 'El modo de acción',
  claseUso: 'La clase de uso',
  titularRegistro: 'El titular del registro',
};

/** Texto opcional: recortado, y vacío cuenta como ausente. No supera el largo de su columna en la base. */
function textoOpcional(campo: CampoTextoFicha, valor: string | null | undefined): string | null {
  const limpio = valor?.trim() ?? '';
  if (limpio === '') return null;
  const maximo = (LARGOS_MAXIMOS_FICHA_TECNICA as Partial<Record<CampoTextoFicha, number>>)[campo];
  if (maximo !== undefined && limpio.length > maximo) {
    throw new Error(`${ETIQUETAS_TEXTO_FICHA[campo]} admite hasta ${maximo} caracteres (${campo})`);
  }
  return limpio;
}

function validarVencimiento(valor: string | null | undefined): string | null {
  if (valor === null || valor === undefined) return null;
  if (!FechaSchema.safeParse(valor).success) {
    throw new Error('La fecha de vencimiento del registro debe tener el formato AAAA-MM-DD y existir en el calendario');
  }
  return valor;
}

function validarCategoria(valor: CategoriaToxicologica | null | undefined): CategoriaToxicologica | null {
  if (valor === null || valor === undefined) return null;
  if (!CategoriaToxicologicaSchema.safeParse(valor).success) {
    throw new Error(`La categoría toxicológica "${String(valor)}" no pertenece a la clasificación OMS (Ia, Ib, II, III, U)`);
  }
  return valor;
}

function validarIngredientes(valor: IngredienteActivo[] | undefined): IngredienteActivo[] {
  return (valor ?? []).map((i) => {
    const nombre = i.nombre?.trim() ?? '';
    const concentracion = i.concentracion?.trim() ?? '';
    if (!nombre || !concentracion) throw new Error('Cada ingrediente activo necesita nombre y concentración');
    return { nombre, concentracion };
  });
}

function limpiarPresentaciones(valor: string[] | undefined): string[] {
  return (valor ?? []).map((p) => p.trim()).filter((p) => p !== '');
}

export interface InsumoProps extends FichaTecnicaInsumo {
  id?: string;
  nombreComercial: string;
  principioActivo: string;
  presentacion: PresentacionInsumo;
  unidadMedida: UnidadMedidaInsumo;
  registroDigesa: string;
  concentracion: string;
  dosisEstandar: string;
  fichaTecnicaKey: string;
  hojaMsdsKey: string;
  resolucionKey?: string | null;
  proveedor?: string | null;
  estado?: EstadoGeneral;
  /** Fecha de alta (la pone la base de datos); los listados la usan para «Más recientes». */
  creadoEn?: Date | null;
}

export class Insumo {
  public readonly id: string;
  public readonly creadoEn: Date | null;
  public nombreComercial: string;
  public principioActivo: string;
  public presentacion: PresentacionInsumo;
  public unidadMedida: UnidadMedidaInsumo;
  public registroDigesa: string;
  public concentracion: string;
  public dosisEstandar: string;
  public fichaTecnicaKey: string;
  public hojaMsdsKey: string;
  public resolucionKey: string | null;
  public proveedor: string | null;
  public resolucionRegistro: string | null = null;
  public fechaVencimientoRegistro: string | null;
  public categoriaToxicologica: CategoriaToxicologica | null;
  public antidoto: string | null = null;
  public periodoReingreso: string | null = null;
  public ingredientesActivos: IngredienteActivo[];
  public formulacion: string | null = null;
  public grupoQuimico: string | null = null;
  public modoAccion: string | null = null;
  public claseUso: string | null = null;
  public titularRegistro: string | null = null;
  public presentacionesComerciales: string[];
  private estado: EstadoGeneral;

  constructor(props: InsumoProps) {
    if (!props.nombreComercial || props.nombreComercial.trim().length === 0) {
      throw new Error('El nombre comercial del insumo es obligatorio');
    }

    if (!props.registroDigesa || props.registroDigesa.trim().length === 0) {
      throw new Error('El número de registro DIGESA es obligatorio para saneamiento ambiental');
    }

    this.id = props.id ?? randomUUID();
    this.creadoEn = props.creadoEn ?? null;
    this.nombreComercial = props.nombreComercial.trim();
    this.principioActivo = props.principioActivo.trim();
    this.presentacion = props.presentacion;
    this.unidadMedida = props.unidadMedida;
    this.registroDigesa = props.registroDigesa.trim();
    this.concentracion = props.concentracion.trim();
    this.dosisEstandar = props.dosisEstandar.trim();
    this.fichaTecnicaKey = props.fichaTecnicaKey;
    this.hojaMsdsKey = props.hojaMsdsKey;
    this.resolucionKey = props.resolucionKey ?? null;
    this.proveedor = props.proveedor ?? null;
    for (const campo of CAMPOS_TEXTO_FICHA) this[campo] = textoOpcional(campo, props[campo]);
    this.fechaVencimientoRegistro = validarVencimiento(props.fechaVencimientoRegistro);
    this.categoriaToxicologica = validarCategoria(props.categoriaToxicologica);
    this.ingredientesActivos = validarIngredientes(props.ingredientesActivos);
    this.presentacionesComerciales = limpiarPresentaciones(props.presentacionesComerciales);
    this.estado = props.estado ?? 'ACTIVO';
  }

  actualizar(props: Partial<Omit<InsumoProps, 'id' | 'estado'>>): void {
    if (props.nombreComercial !== undefined) {
      if (!props.nombreComercial.trim()) {
        throw new Error('El nombre comercial del insumo es obligatorio');
      }
      this.nombreComercial = props.nombreComercial.trim();
    }
    if (props.principioActivo !== undefined) {
      this.principioActivo = props.principioActivo.trim();
    }
    if (props.presentacion !== undefined) {
      this.presentacion = props.presentacion;
    }
    if (props.unidadMedida !== undefined) {
      this.unidadMedida = props.unidadMedida;
    }
    if (props.registroDigesa !== undefined) {
      if (!props.registroDigesa.trim()) {
        throw new Error('El número de registro DIGESA es obligatorio para saneamiento ambiental');
      }
      this.registroDigesa = props.registroDigesa.trim();
    }
    if (props.concentracion !== undefined) {
      this.concentracion = props.concentracion.trim();
    }
    if (props.dosisEstandar !== undefined) {
      this.dosisEstandar = props.dosisEstandar.trim();
    }
    if (props.fichaTecnicaKey !== undefined) {
      this.fichaTecnicaKey = props.fichaTecnicaKey;
    }
    if (props.hojaMsdsKey !== undefined) {
      this.hojaMsdsKey = props.hojaMsdsKey;
    }
    if (props.resolucionKey !== undefined) {
      this.resolucionKey = props.resolucionKey;
    }
    if (props.proveedor !== undefined) {
      this.proveedor = props.proveedor;
    }
    this.actualizarFicha(props);
  }

  /** Solo cambia lo que llega; un `null` quita el dato. Se valida todo antes de tocar el estado. */
  private actualizarFicha(props: FichaTecnicaInsumo): void {
    const vencimiento = props.fechaVencimientoRegistro !== undefined ? validarVencimiento(props.fechaVencimientoRegistro) : this.fechaVencimientoRegistro;
    const categoria = props.categoriaToxicologica !== undefined ? validarCategoria(props.categoriaToxicologica) : this.categoriaToxicologica;
    const ingredientes = props.ingredientesActivos !== undefined ? validarIngredientes(props.ingredientesActivos) : this.ingredientesActivos;

    const textos: Array<[CampoTextoFicha, string | null]> = CAMPOS_TEXTO_FICHA.filter((c) => props[c] !== undefined).map((c) => [c, textoOpcional(c, props[c])]);
    for (const [campo, valor] of textos) this[campo] = valor;
    this.fechaVencimientoRegistro = vencimiento;
    this.categoriaToxicologica = categoria;
    this.ingredientesActivos = ingredientes;
    if (props.presentacionesComerciales !== undefined) this.presentacionesComerciales = limpiarPresentaciones(props.presentacionesComerciales);
  }

  /** Vigencia del registro sanitario a la fecha `hoy` (AAAA-MM-DD). */
  vigenciaRegistro(hoy: string): VigenciaRegistro {
    return vigenciaRegistro(this.fechaVencimientoRegistro, hoy);
  }

  // Compatibilidad hacia atrás
  get nombreProducto(): string {
    return this.nombreComercial;
  }

  get dosisReferencial(): string {
    return this.dosisEstandar;
  }

  desactivar(): void {
    this.estado = 'INACTIVO';
  }

  activar(): void {
    this.estado = 'ACTIVO';
  }

  getEstado(): EstadoGeneral {
    return this.estado;
  }
}
