import {
  CambiosContenidoInformeSchema,
  type CambiosContenidoInforme,
  type ContenidoEditableInforme,
} from '@gafer/contracts';

/** Formularios que cambian lo que dirá el PDF (contenido, anexos y fotografías): aprobar los cierra. */
export const AMBITO_CONTENIDO = 'contenido-del-documento';

/** Insumo tal como se edita: los números y fechas como texto de los controles. */
export interface InsumoFormulario {
  insumoId: string;
  nombre: string;
  unidad: string | null;
  lote: string;
  vencimiento: string;
  cantidad: string;
  concentracion: string;
  dosis: string;
  zonas: string;
}

/** Integrante: `actual` es su posición en el informe; uno agregado del personal activo lleva su id. */
export interface IntegranteFormulario {
  actual?: number;
  personalId: string | null;
  nombre: string;
  cargo: string | null;
}

export interface FormularioContenido {
  areas: string;
  metodos: string;
  temperatura: string;
  humedad: string;
  viento: string;
  estadoGeneral: string;
  nivelInfestacion: string;
  /** §4.12 — vacío si no se registró. */
  tipoInfestacion: string;
  hallazgos: string;
  detalle: string;
  accionesCorrectivas: string;
  observaciones: string;
  recomendaciones: string;
  insumos: InsumoFormulario[];
  /** Ids de los equipos marcados. */
  equipos: string[];
  personal: IntegranteFormulario[];
}

const lineas = (textos: string[]) => textos.join('\n');

export function formularioDesde(v: ContenidoEditableInforme): FormularioContenido {
  return {
    areas: v.areas ?? '',
    metodos: lineas(v.metodos),
    temperatura: v.condicionesAmbientales.temperatura ?? '',
    humedad: v.condicionesAmbientales.humedad ?? '',
    viento: v.condicionesAmbientales.viento ?? '',
    estadoGeneral: v.diagnostico.estadoGeneral ?? '',
    nivelInfestacion: v.diagnostico.nivelInfestacion ?? '',
    tipoInfestacion: v.diagnostico.tipoInfestacion ?? '',
    hallazgos: lineas(v.diagnostico.hallazgos),
    detalle: v.diagnostico.detalle ?? '',
    accionesCorrectivas: lineas(v.accionesCorrectivas),
    observaciones: lineas(v.observaciones),
    recomendaciones: lineas(v.recomendaciones),
    insumos: v.insumos.map((i) => ({
      insumoId: i.insumoId ?? '',
      nombre: i.nombre ?? '',
      unidad: i.unidad,
      lote: i.lote ?? '',
      vencimiento: i.vencimiento ?? '',
      cantidad: i.cantidad === null ? '' : String(i.cantidad),
      concentracion: i.concentracion ?? '',
      dosis: i.dosis ?? '',
      zonas: i.zonas ?? '',
    })),
    equipos: v.equipos.flatMap((e) => (e.equipoId ? [e.equipoId] : [])),
    personal: v.personal.map((p, actual) => ({ actual, personalId: p.personalId, nombre: p.nombre, cargo: p.cargo })),
  };
}

function lista(texto: string): string[] {
  return texto.split('\n').map((l) => l.trim()).filter((l) => l !== '');
}

function opcional(texto: string): string | null {
  return texto.trim() === '' ? null : texto.trim();
}

/** Todas las secciones con la forma del API (sin validar). */
function secciones(f: FormularioContenido) {
  return {
    areas: opcional(f.areas),
    metodos: lista(f.metodos),
    condicionesAmbientales: { temperatura: opcional(f.temperatura), humedad: opcional(f.humedad), viento: opcional(f.viento) },
    diagnostico: {
      estadoGeneral: opcional(f.estadoGeneral),
      nivelInfestacion: opcional(f.nivelInfestacion),
      tipoInfestacion: opcional(f.tipoInfestacion),
      hallazgos: lista(f.hallazgos),
      detalle: opcional(f.detalle),
    },
    accionesCorrectivas: lista(f.accionesCorrectivas),
    observaciones: lista(f.observaciones),
    recomendaciones: lista(f.recomendaciones),
    insumos: f.insumos.map((i) => ({
      insumoId: i.insumoId,
      lote: i.lote.trim(),
      vencimiento: i.vencimiento,
      cantidad: i.cantidad.trim() === '' ? Number.NaN : Number(i.cantidad),
      concentracion: opcional(i.concentracion),
      dosis: opcional(i.dosis),
      zonas: i.zonas.trim(),
    })),
    equipos: f.equipos.map((equipoId) => ({ equipoId })),
    personal: f.personal.map((p) => (p.actual !== undefined ? { actual: p.actual } : { personalId: p.personalId ?? '' })),
  };
}

/** Solo las secciones que cambiaron respecto de los valores leídos: lo demás no se envía ni se audita. */
export function cambiosDelFormulario(f: FormularioContenido, originales: ContenidoEditableInforme): CambiosContenidoInforme {
  const nuevas = secciones(f);
  const leidas = secciones(formularioDesde(originales));
  const cambios: Record<string, unknown> = {};
  for (const clave of Object.keys(nuevas) as Array<keyof typeof nuevas>) {
    if (JSON.stringify(nuevas[clave]) !== JSON.stringify(leidas[clave])) cambios[clave] = nuevas[clave];
  }
  return cambios as CambiosContenidoInforme;
}

/** Errores por campo (`insumos.0.lote`), con las mismas reglas que aplica el API. */
export function validarFormulario(cambios: CambiosContenidoInforme): Record<string, string> {
  const resultado = CambiosContenidoInformeSchema.safeParse(cambios);
  if (resultado.success) return {};
  const errores: Record<string, string> = {};
  for (const { path, message } of resultado.error.issues) {
    const campo = path.join('.');
    if (!(campo in errores)) errores[campo] = message;
  }
  return errores;
}

const ETIQUETAS: Record<string, string> = {
  areas: 'Áreas atendidas',
  metodos: 'Método de aplicación',
  'condicionesAmbientales.temperatura': 'Temperatura',
  'condicionesAmbientales.humedad': 'Humedad relativa',
  'condicionesAmbientales.viento': 'Viento',
  'diagnostico.estadoGeneral': 'Estado general de áreas',
  'diagnostico.nivelInfestacion': 'Nivel de infestación',
  'diagnostico.tipoInfestacion': 'Tipo de infestación',
  'diagnostico.hallazgos': 'Hallazgos',
  'diagnostico.detalle': 'Detalle del diagnóstico',
  accionesCorrectivas: 'Acciones correctivas',
  observaciones: 'Observaciones',
  recomendaciones: 'Recomendaciones',
  equipos: 'Equipos utilizados',
  personal: 'Personal que intervino',
};

const ETIQUETAS_INSUMO: Record<string, string> = {
  lote: 'lote', vencimiento: 'vencimiento', cantidad: 'cantidad', concentracion: 'concentración', dosis: 'dosis', zonas: 'zonas',
};

/** Nombre legible del campo corregido (`insumos[0].lote` → «Insumo 1: lote»). */
export function etiquetaCampo(campo: string): string {
  const insumo = /^insumos\[(\d+)\](?:\.(\w+))?$/.exec(campo);
  if (insumo) {
    const titulo = `Insumo ${Number(insumo[1]) + 1}`;
    return insumo[2] ? `${titulo}: ${ETIQUETAS_INSUMO[insumo[2]] ?? insumo[2]}` : titulo;
  }
  return ETIQUETAS[campo] ?? campo;
}

/** Valor anterior o nuevo de una corrección, en texto. */
export function textoValor(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return 'Sin dato';
  if (Array.isArray(valor)) {
    if (valor.length === 0) return 'Sin dato';
    return valor.map((v) => (typeof v === 'object' && v !== null && 'nombre' in v ? String(v.nombre) : String(v))).join(', ');
  }
  if (typeof valor === 'object') {
    const { nombre, lote } = valor as { nombre?: unknown; lote?: unknown };
    return [nombre ? String(nombre) : null, lote ? `lote ${String(lote)}` : null].filter(Boolean).join(', ') || 'Sin dato';
  }
  return String(valor);
}

/**
 * Opciones de un catálogo editable (§13): las vigentes que entrega el API (o las iniciales si el servidor es anterior),
 * más el valor registrado si ya no está en el catálogo, para no perderlo al corregir.
 */
export function opcionesConActual(vigentes: readonly string[] | undefined, actual: string, iniciales: readonly string[]): string[] {
  const base = [...(vigentes ?? iniciales)];
  return actual && !base.includes(actual) ? [...base, actual] : base;
}
