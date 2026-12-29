/**
 * Datos de la visita DRT que viven solo en el teléfono (no cambian el contrato del acta ni el payload de cierre):
 * - el cebo de la visita ("Control químico"), que es el valor por defecto de cada estación de cebo;
 * - qué estaciones tienen un cebo propio (distinto al de la visita);
 * - qué totales de "Resultados DRT" el técnico corrigió a mano (el resto se calcula desde las estaciones).
 */
import type {
  ActaServicioDrtBorrador,
  EspecieRoedorDrt,
  ItemEstacionPlanilla,
  LoteCeboDrt,
  LoteDisponibleAgenda,
  TipoCeboDrt,
  TipoTrampaDrt,
  UltimaVisitaServicio,
} from '@gafer/contracts';
import { TipoCeboDrtSchema } from '@gafer/contracts';
import { claveLote, loteSugerido } from './lotes-inventario';
import {
  calcularConsumoGramos,
  claveEstacion,
  esTrampa,
  tipoDispositivoEnPlanilla,
  type MetadataActualizacionEstacion,
} from './estaciones-drt';

export interface CeboVisita {
  tipoCebo?: TipoCeboDrt;
  /** Descripción del cebo cuando la formulación es OTRO. */
  tipoCeboOtro?: string;
  /** Componente (principio) activo del cebo. */
  componenteActivo?: string;
  /** Gramos por estación. */
  cantidadGramos?: number;
  lote: string;
  /** AAAA-MM-DD. */
  vencimiento?: string;
  /** Segundo lote opcional (el acta real admite hasta 2). Viaja en `lotes` del acta. */
  segundoLote: boolean;
  lote2: string;
  vencimiento2?: string;
}

export const CAMPOS_RESULTADO = [
  'cebosInstalados',
  'cebosConsumidos',
  'cebosRepuestos',
  'trampasInstaladas',
  'trampasActivadas',
] as const;
export type CampoResultado = (typeof CAMPOS_RESULTADO)[number];

export interface DrtLocal {
  ceboVisita: CeboVisita;
  /** Claves (plano#número) de las estaciones de cebo con un valor propio (no siguen el cebo de la visita). */
  ceboPropio: string[];
  /** Totales corregidos a mano; los demás se calculan desde las estaciones. */
  resultadosManual: CampoResultado[];
  /** D2b: el técnico eligió a mano «Sin aplicación en esta visita» (sí o no): ya no se propone sola. */
  sinAplicacionManual?: boolean;
  /** D2a-11: último nivel de infestación propuesto; si el técnico elige otro, ya no se cambia solo. */
  nivelSugerido?: string;
}

export const CEBO_VISITA_VACIO: CeboVisita = {
  lote: '',
  segundoLote: false,
  lote2: '',
};

export const DRT_LOCAL_VACIO: DrtLocal = {
  ceboVisita: CEBO_VISITA_VACIO,
  ceboPropio: [],
  resultadosManual: [],
};

/** Valores por defecto que copia una estación de cebo (lo que el contrato sí lleva por estación). */
export type CeboEstacion = Pick<ItemEstacionPlanilla, 'tipoCebo' | 'cantidadGramos' | 'lote' | 'vencimiento'>;

function texto(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function numeroOUndefined(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
}

/**
 * Formato actual: claves `plano#número`. Formato viejo: números sueltos; cada uno pasa a la clave de las estaciones sin
 * plano con ese número y, si no hay ninguna, a la de la primera estación con ese número (sin planilla, a `#número`).
 */
function ceboPropioDesdeGuardado(crudo: unknown, estaciones: readonly ItemEstacionPlanilla[]): string[] {
  if (!Array.isArray(crudo)) return [];
  const claves = new Set<string>();
  for (const v of crudo) {
    if (typeof v === 'string' && /^.*#\d+$/.test(v)) claves.add(v);
    else if (typeof v === 'number' && Number.isInteger(v)) {
      const est = estaciones.find((e) => !e.planoId && e.numero === v) ?? estaciones.find((e) => e.numero === v);
      claves.add(claveEstacion(est ?? { numero: v }));
    }
  }
  return [...claves];
}

/** Lee lo guardado en el borrador con tolerancia: un borrador viejo (sin estos datos) abre con los valores por defecto. */
export function normalizarDrtLocal(crudo: unknown, estaciones: readonly ItemEstacionPlanilla[] = []): DrtLocal {
  if (!crudo || typeof crudo !== 'object') return DRT_LOCAL_VACIO;
  const c = crudo as Partial<Record<keyof DrtLocal, unknown>>;
  const cv = (c.ceboVisita && typeof c.ceboVisita === 'object' ? c.ceboVisita : {}) as Record<string, unknown>;
  const tipo = TipoCeboDrtSchema.safeParse(cv.tipoCebo);
  return {
    ceboVisita: {
      tipoCebo: tipo.success ? tipo.data : undefined,
      ...(texto(cv.tipoCeboOtro) ? { tipoCeboOtro: texto(cv.tipoCeboOtro) } : {}),
      ...(texto(cv.componenteActivo) ? { componenteActivo: texto(cv.componenteActivo) } : {}),
      cantidadGramos: numeroOUndefined(cv.cantidadGramos),
      lote: texto(cv.lote),
      vencimiento: texto(cv.vencimiento) || undefined,
      segundoLote: cv.segundoLote === true,
      lote2: texto(cv.lote2),
      vencimiento2: texto(cv.vencimiento2) || undefined,
    },
    ceboPropio: ceboPropioDesdeGuardado(c.ceboPropio, estaciones),
    resultadosManual: Array.isArray(c.resultadosManual)
      ? c.resultadosManual.filter((k): k is CampoResultado => (CAMPOS_RESULTADO as readonly string[]).includes(k as string))
      : [],
    ...(c.sinAplicacionManual === true ? { sinAplicacionManual: true } : {}),
    ...(texto(c.nivelSugerido) ? { nivelSugerido: texto(c.nivelSugerido) } : {}),
  };
}

/**
 * La estación `anterior` pasó a llamarse `nueva` (se ubicó en un plano y, si su número estaba ocupado, se renumeró):
 * su marca de cebo propio la acompaña. Sin la clave vieja devuelve la misma lista.
 */
export function renombrarClaveCeboPropio(propias: readonly string[], anterior: string, nueva: string): string[] {
  if (anterior === nueva || !propias.includes(anterior)) return propias as string[];
  const resultado: string[] = [];
  for (const c of propias) {
    const clave = c === anterior ? nueva : c;
    if (!resultado.includes(clave)) resultado.push(clave);
  }
  return resultado;
}

/** Cebo que copia una estación nueva; undefined si la visita aún no tiene ningún dato de cebo. */
export function ceboParaEstacion(cebo: CeboVisita | undefined): Partial<CeboEstacion> {
  if (!cebo) return {};
  return {
    ...(cebo.tipoCebo ? { tipoCebo: cebo.tipoCebo } : {}),
    ...(cebo.cantidadGramos !== undefined && cebo.cantidadGramos > 0 ? { cantidadGramos: cebo.cantidadGramos } : {}),
    ...(cebo.lote.trim() ? { lote: cebo.lote } : {}),
    ...(cebo.vencimiento ? { vencimiento: cebo.vencimiento } : {}),
  };
}

/** La estación tiene exactamente el cebo indicado (vacío cuenta como igual a vacío). */
export function estacionCoincideConCebo(est: ItemEstacionPlanilla, cebo: CeboVisita): boolean {
  return (
    (est.tipoCebo ?? '') === (cebo.tipoCebo ?? '') &&
    (est.cantidadGramos ?? 0) === (cebo.cantidadGramos ?? 0) &&
    (est.lote ?? '') === cebo.lote &&
    (est.vencimiento ?? '') === (cebo.vencimiento ?? '')
  );
}

function estacionSinCebo(est: ItemEstacionPlanilla): boolean {
  return !est.tipoCebo?.trim() && !(est.cantidadGramos && est.cantidadGramos > 0) && !est.lote?.trim() && !est.vencimiento;
}

/** La estación de cebo sigue el cebo de la visita: no tiene marca propia y coincide con él. */
export function estacionUsaCeboVisita(
  est: ItemEstacionPlanilla,
  cebo: CeboVisita,
  propias: readonly string[],
): boolean {
  return !esTrampa(est) && !propias.includes(claveEstacion(est)) && estacionCoincideConCebo(est, cebo);
}

/** Pone en la estación el cebo de la visita; si ya tenía consumo, recalcula los gramos con el nuevo peso base. */
export function aplicarCeboAEstacion(
  est: ItemEstacionPlanilla,
  cebo: CeboVisita,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla {
  const gramos = cebo.cantidadGramos;
  // Cambiar solo el lote o la formulación no toca lo consumido ni lo que el técnico repuso.
  const recalcular = gramos !== est.cantidadGramos && Boolean(est.huboConsumo && est.porcentajeConsumo && gramos && gramos > 0);
  const consumo = recalcular ? calcularConsumoGramos(gramos as number, est.porcentajeConsumo as NonNullable<typeof est.porcentajeConsumo>) : undefined;
  return {
    ...est,
    tipoCebo: cebo.tipoCebo,
    cantidadGramos: gramos,
    lote: cebo.lote,
    vencimiento: cebo.vencimiento,
    ...(consumo !== undefined ? { consumoGramos: consumo, repuestoGramos: consumo, cantidadReposicion: consumo } : {}),
    actualizadoEn: meta?.actualizadoEn ?? new Date().toISOString(),
    ...(meta?.actualizadoPor !== undefined ? { actualizadoPor: meta.actualizadoPor } : {}),
  };
}

/**
 * Al cambiar el cebo de la visita, actualiza las estaciones de cebo que lo siguen: las que tenían el cebo anterior
 * (o ninguno) y no están marcadas con cebo propio. Devuelve el mismo arreglo si no cambió nada.
 */
export function propagarCeboVisita(
  estaciones: ItemEstacionPlanilla[],
  anterior: CeboVisita,
  nuevo: CeboVisita,
  propias: readonly string[],
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla[] {
  let cambio = false;
  const resultado = estaciones.map((est) => {
    if (esTrampa(est) || propias.includes(claveEstacion(est))) return est;
    if (!estacionCoincideConCebo(est, anterior) && !estacionSinCebo(est)) return est;
    if (estacionCoincideConCebo(est, nuevo)) return est;
    cambio = true;
    return aplicarCeboAEstacion(est, nuevo, meta);
  });
  return cambio ? resultado : estaciones;
}

// ---------------------------------------------------------------------------------------------------------------
// Resultados DRT calculados desde las estaciones

const TIPOS_TRAMPA_POR_DISPOSITIVO = {
  TRAMPA_GOMA: 'PEGATINA',
  TRAMPA_GOLPE: 'MECANICA',
  TRAMPA_CAPTURA: 'JAULA',
} as const;

/** Deriva el tipo de trampa predominante desde las estaciones activas de la planilla. */
export function inferirTipoTrampaDesdeEstaciones(
  estaciones: readonly Pick<ItemEstacionPlanilla, 'retirada' | 'tipoDispositivo' | 'tipoEstacion'>[],
): TipoTrampaDrt | 'OTRA' | undefined {
  let inferido: TipoTrampaDrt | undefined;
  for (const estacion of estaciones) {
    if (estacion.retirada) continue;
    // El selector de dispositivo solo lee tipoDispositivo y tipoEstacion.
    const dispositivo = tipoDispositivoEnPlanilla(estacion as ItemEstacionPlanilla);
    if (!dispositivo || dispositivo === 'CEBO_RATICIDA') {
      inferido ??= 'NINGUNA';
      continue;
    }
    const tipo = TIPOS_TRAMPA_POR_DISPOSITIVO[dispositivo];
    if (inferido && inferido !== 'NINGUNA' && inferido !== tipo) return 'OTRA';
    inferido = tipo;
  }
  return inferido;
}

/**
 * Tipo de trampa del acta según las estaciones. `origen` es quién lo puso en esta sesión: lo elegido por el técnico no se
 * toca; lo propuesto sigue a las estaciones; de un borrador reabierto solo se corrige «Ninguna» si ya hay trampas.
 * Con tipos mezclados queda sin definir para que el técnico elija el principal.
 */
export function tipoTrampaSegunEstaciones(
  actual: TipoTrampaDrt | undefined,
  estaciones: Parameters<typeof inferirTipoTrampaDesdeEstaciones>[0],
  origen: 'auto' | 'manual' | undefined,
): TipoTrampaDrt | undefined {
  if (origen === 'manual') return actual;
  const inferido = inferirTipoTrampaDesdeEstaciones(estaciones);
  if (!inferido) return actual;
  const contradice = actual === 'NINGUNA' && inferido !== 'NINGUNA';
  if (actual && origen !== 'auto' && !contradice) return actual;
  return inferido === 'OTRA' ? undefined : inferido;
}

export interface ResultadosCalculados extends Record<CampoResultado, number> {
  totalEstaciones: number;
  sinActividad: number;
  /** Estaciones de cebo con consumo. */
  conConsumo: number;
  /** Estaciones de trampa con captura. */
  conCaptura: number;
  sinAcceso: number;
  extraviadas: number;
}

/**
 * Totales del acta calculados desde la planilla (las estaciones retiradas no cuentan):
 * - cebos instalados: estaciones de cebo; consumidos: las de cebo con consumo; repuestos: las de cebo con reposición;
 * - trampas instaladas: estaciones de trampa; activadas: las de trampa con captura.
 */
export function calcularResultadosDrt(estaciones: readonly ItemEstacionPlanilla[]): ResultadosCalculados {
  const r: ResultadosCalculados = {
    cebosInstalados: 0,
    cebosConsumidos: 0,
    cebosRepuestos: 0,
    trampasInstaladas: 0,
    trampasActivadas: 0,
    totalEstaciones: 0,
    sinActividad: 0,
    conConsumo: 0,
    conCaptura: 0,
    sinAcceso: 0,
    extraviadas: 0,
  };
  for (const est of estaciones) {
    if (est.retirada) continue;
    r.totalEstaciones++;
    if (est.estado === 'SIN_ACTIVIDAD') r.sinActividad++;
    else if (est.estado === 'CON_CONSUMO') {
      // El estado CON_CONSUMO también marca la captura de una trampa: se cuenta aparte del consumo de cebo.
      if (esTrampa(est)) r.conCaptura++;
      else r.conConsumo++;
    }
    else if (est.estado === 'SIN_ACCESO') r.sinAcceso++;
    else if (est.estado === 'EXTRAVIADA') r.extraviadas++;

    if (esTrampa(est)) {
      r.trampasInstaladas++;
      if (est.estado === 'CON_CONSUMO') r.trampasActivadas++;
    } else {
      r.cebosInstalados++;
      if (est.estado === 'CON_CONSUMO') r.cebosConsumidos++;
      // También se repone un cebo en mal estado sin consumo.
      if ((est.cantidadReposicion ?? est.repuestoGramos ?? 0) > 0) r.cebosRepuestos++;
    }
  }
  return r;
}

/** Acta con los totales calculados, salvo los que el técnico corrigió a mano. */
export function aplicarResultadosCalculados(
  acta: ActaServicioDrtBorrador,
  manuales: readonly CampoResultado[],
): ActaServicioDrtBorrador {
  const calculados = calcularResultadosDrt(acta.planillaEstaciones ?? []);
  let resultado = acta;
  for (const campo of CAMPOS_RESULTADO) {
    if (manuales.includes(campo)) continue;
    if (acta[campo] === calculados[campo]) continue;
    resultado = resultado === acta ? { ...acta } : resultado;
    resultado[campo] = calculados[campo];
  }
  return resultado;
}

// ---------------------------------------------------------------------------------------------------------------
// Prellenado desde el insumo raticida autorizado

const PRINCIPIOS_RATICIDA = [
  'brodifacoum',
  'flocoumafen',
  'difetialona',
  'bromadiolona',
  'difenacoum',
  'difacinona',
  'warfarina',
];

function normalizar(t: string): string {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

interface InsumoConfigLeve {
  insumoId?: string;
  nombreComercial?: string;
  principioActivo?: string;
  dosisReferencial?: string;
}

function esRaticida(i: InsumoConfigLeve): boolean {
  const t = normalizar(`${i.nombreComercial ?? ''} ${i.principioActivo ?? ''}`);
  return t.includes('raticida') || PRINCIPIOS_RATICIDA.some((p) => t.includes(p));
}

function formulacionDe(i: InsumoConfigLeve): TipoCeboDrt | undefined {
  const presentacion = texto((i as Record<string, unknown>).presentacion);
  const t = normalizar(`${presentacion} ${i.nombreComercial ?? ''} ${i.dosisReferencial ?? ''}`);
  if (/\bpellets?\b/.test(t)) return 'PELLETS';
  if (/\bpasta\b/.test(t)) return 'PASTA';
  if (/\bliquido\b/.test(t)) return 'LIQUIDO';
  if (/bloque/.test(t)) {
    if (/\b5\s*g\b/.test(t)) return 'BLOQUE_5G';
    return 'BLOQUE_10G';
  }
  return undefined;
}

/** Principios activos únicos de los insumos raticidas autorizados para el servicio. */
export function componentesRaticidaAutorizados(
  insumos: ReadonlyArray<string | InsumoConfigLeve> | undefined,
): string[] {
  const vistos = new Set<string>();
  const resultado: string[] = [];
  for (const item of insumos ?? []) {
    if (typeof item !== 'object' || item === null || !esRaticida(item)) continue;
    const principio = item.principioActivo?.trim();
    if (!principio) continue;
    const clave = principio.toLowerCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    resultado.push(principio);
  }
  return resultado;
}

/**
 * Cebo de la visita a partir del insumo raticida autorizado del servicio y del cebo de la última visita (§8.2). La
 * formulación y los gramos salen de la última visita (o de la dosis del catálogo); el lote, del que vence primero en el
 * inventario o, sin inventario descargado, del de la última visita (D2a-2).
 */
export function ceboVisitaDesdeInsumos(
  insumos: ReadonlyArray<string | InsumoConfigLeve> | undefined,
  previo?: UltimaVisitaServicio['cebo'],
  hoy: string = new Date().toISOString().slice(0, 10),
): CeboVisita {
  const raticida = (insumos ?? [])
    .filter((i): i is InsumoConfigLeve => typeof i === 'object' && i !== null)
    .find(esRaticida);
  if (!raticida && !previo) return CEBO_VISITA_VACIO;
  const extra = (raticida ?? {}) as Record<string, unknown>;
  const vencimientoCatalogo = texto(extra.vencimiento);
  const gramosPorEstacion = /(\d+(?:[.,]\d+)?)\s*g\b(?=\D*estaci)/i.exec(raticida?.dosisReferencial ?? '');
  const tipoPrevio = TipoCeboDrtSchema.safeParse(previo?.tipoCebo);
  const lotes = Array.isArray(extra.lotesDisponibles) ? (extra.lotesDisponibles as LoteDisponibleAgenda[]) : undefined;
  const loteCatalogo = texto(extra.lote)
    ? { lote: texto(extra.lote), ...(/^\d{4}-\d{2}-\d{2}$/.test(vencimientoCatalogo) ? { vencimiento: vencimientoCatalogo } : {}) }
    : undefined;
  const lote = loteSugerido(lotes, previo?.lote ? { lote: previo.lote, vencimiento: previo.vencimiento } : loteCatalogo, hoy);
  const componente = previo?.componenteActivo?.trim() || raticida?.principioActivo?.trim();
  const tipoCebo = tipoPrevio.success ? tipoPrevio.data : raticida ? formulacionDe(raticida) : undefined;
  return {
    ...CEBO_VISITA_VACIO,
    ...(componente ? { componenteActivo: componente } : {}),
    tipoCebo,
    ...(tipoCebo === 'OTRO' && previo?.tipoCeboOtro ? { tipoCeboOtro: previo.tipoCeboOtro } : {}),
    cantidadGramos: previo?.cantidadGramos ?? (gramosPorEstacion ? Number(gramosPorEstacion[1].replace(',', '.')) : undefined),
    lote: lote?.lote ?? '',
    vencimiento: lote?.vencimiento,
  };
}

/**
 * Borrador anterior a este cambio: el cebo de la visita se toma del acta y de la primera estación de cebo con
 * datos; las estaciones que difieren quedan marcadas con cebo propio, para no pisarlas.
 */
export function drtLocalDesdeActa(acta: ActaServicioDrtBorrador | undefined): DrtLocal {
  if (!acta) return DRT_LOCAL_VACIO;
  const estaciones = (acta.planillaEstaciones ?? []).filter((e) => !esTrampa(e));
  const ref = estaciones.find((e) => e.lote?.trim() || e.vencimiento || (e.cantidadGramos ?? 0) > 0);
  const cebo: CeboVisita = {
    ...CEBO_VISITA_VACIO,
    tipoCebo: acta.tipoCebo,
    cantidadGramos: ref?.cantidadGramos && ref.cantidadGramos > 0 ? ref.cantidadGramos : undefined,
    lote: ref?.lote ?? '',
    vencimiento: ref?.vencimiento,
  };
  const propias = estaciones.filter((e) => !estacionSinCebo(e) && !estacionCoincideConCebo(e, cebo)).map(claveEstacion);
  return { ceboVisita: cebo, ceboPropio: propias, resultadosManual: [] };
}

/** Texto corto de una fecha AAAA-MM-DD como MM/AAAA. */
export function mesAnio(fecha: string | undefined): string {
  const m = fecha ? /^(\d{4})-(\d{2})-\d{2}$/.exec(fecha) : null;
  return m ? `${m[2]}/${m[1]}` : '';
}

/** Primer dato obligatorio que le falta al cebo de la visita, con su artículo; `undefined` si está completo. */
export function faltaEnCeboVisita(
  cebo: Pick<CeboVisita, 'tipoCebo' | 'cantidadGramos' | 'lote' | 'vencimiento'>,
): string | undefined {
  if (!cebo.tipoCebo) return 'la formulación';
  if (!(cebo.cantidadGramos && cebo.cantidadGramos > 0)) return 'la cantidad';
  if (!cebo.lote.trim()) return 'el lote';
  return cebo.vencimiento ? undefined : 'el vencimiento del lote';
}

/** "Bloque 10g · 20 g · Lote X · vence 05/2027"; lo que falta se omite. */
export function resumenCebo(
  cebo: Pick<CeboVisita, 'tipoCebo' | 'cantidadGramos' | 'lote' | 'vencimiento'>,
  etiquetaTipo: (t: TipoCeboDrt) => string,
): string {
  const partes: string[] = [];
  if (cebo.tipoCebo) partes.push(etiquetaTipo(cebo.tipoCebo));
  if (cebo.cantidadGramos !== undefined && cebo.cantidadGramos > 0) partes.push(`${cebo.cantidadGramos} g`);
  if (cebo.lote.trim()) partes.push(`Lote ${cebo.lote.trim()}`);
  const venc = mesAnio(cebo.vencimiento);
  if (venc) partes.push(`vence ${venc}`);
  return partes.length > 0 ? partes.join(' · ') : 'sin datos todavía';
}

/** Cebo puesto o repuesto en la visita con un mismo lote. */
export interface CeboDeLote {
  clave: string;
  lote: string;
  vencimiento?: string;
  gramos: number;
  /** Gramos por formulación: cada una puede tener otro peso por bloque. */
  porTipo: Map<TipoCeboDrt | string | undefined, number>;
}

/**
 * Cebo de la visita agrupado por lote, desde las estaciones. El primero es siempre el lote principal de la visita
 * (aunque no se haya usado: 0 g); una estación sin lote propio usa ese. El vencimiento de los demás es el declarado como
 * segundo lote o, si no, el de la estación.
 */
export function cebosPorLote(
  acta: Pick<ActaServicioDrtBorrador, 'planillaEstaciones' | 'primeraVisita'>,
  cebo: CeboVisita,
): CeboDeLote[] {
  const principal: CeboDeLote = {
    clave: claveLote(cebo.lote),
    lote: cebo.lote.trim(),
    vencimiento: cebo.vencimiento,
    gramos: 0,
    porTipo: new Map(),
  };
  const lotes = new Map([[principal.clave, principal]]);
  for (const est of acta.planillaEstaciones) {
    const tipo = est.tipoCebo?.trim() ? est.tipoCebo : cebo.tipoCebo;
    if (est.retirada || esTrampa(est) || tipo === 'NINGUNO') continue;
    const gramos = ((est.esInstalacion ?? acta.primeraVisita)
      ? est.cantidadGramos
      : est.cantidadReposicion ?? est.repuestoGramos ?? est.consumoGramos) ?? 0;
    if (!(gramos > 0)) continue;
    const lote = est.lote?.trim() || principal.lote;
    const clave = claveLote(lote);
    const grupo: CeboDeLote = lotes.get(clave) ?? { clave, lote, gramos: 0, porTipo: new Map() };
    const declarado = cebo.segundoLote && claveLote(cebo.lote2) === clave ? cebo.vencimiento2 : undefined;
    grupo.vencimiento ||= declarado || est.vencimiento || undefined;
    grupo.gramos += gramos;
    grupo.porTipo.set(tipo, (grupo.porTipo.get(tipo) ?? 0) + gramos);
    lotes.set(clave, grupo);
  }
  return [...lotes.values()];
}

/** El contrato del acta admite hasta 2 lotes. */
const MAX_LOTES_ACTA = 2;

/** Lotes del cebo de la visita para el acta: el primero y, si se marcó, el segundo (los que tienen número). */
export function lotesDeCebo(cebo: CeboVisita): LoteCeboDrt[] {
  const lotes: LoteCeboDrt[] = [];
  if (cebo.lote.trim()) lotes.push({ lote: cebo.lote.trim(), ...(cebo.vencimiento ? { vencimiento: cebo.vencimiento } : {}) });
  if (cebo.segundoLote && cebo.lote2.trim()) {
    lotes.push({ lote: cebo.lote2.trim(), ...(cebo.vencimiento2 ? { vencimiento: cebo.vencimiento2 } : {}) });
  }
  return lotes;
}

/**
 * Datos del cebo de la visita que viajan en el acta (requisito 10): lotes con vencimiento, componente activo y la
 * descripción de "otro". Lo vacío no se envía.
 */
export function ceboVisitaEnActa(
  acta: ActaServicioDrtBorrador,
  cebo: CeboVisita | undefined,
): ActaServicioDrtBorrador {
  if (!cebo) return acta;
  const { lotes: _l, componenteActivo: _c, tipoCeboOtro: _o, ...resto } = acta;
  const usados = cebosPorLote(acta, cebo);
  // El lote declara lo aplicado: sin cebo instalado ni repuesto (evaluación, visita sin consumo) no se declara ninguno.
  const nadaAplicado = acta.planillaEstaciones.length > 0 && !usados.some((u) => u.gramos > 0);
  const lotes = nadaAplicado ? [] : lotesDeCebo(cebo);
  // Un lote usado solo en alguna estación también se lista.
  for (const usado of usados) {
    if (!(usado.gramos > 0) || !usado.lote || lotes.some((l) => claveLote(l.lote) === usado.clave)) continue;
    lotes.push({ lote: usado.lote, ...(usado.vencimiento ? { vencimiento: usado.vencimiento } : {}) });
  }
  lotes.splice(MAX_LOTES_ACTA);
  const componente = cebo.componenteActivo?.trim();
  const otro = cebo.tipoCebo === 'OTRO' ? cebo.tipoCeboOtro?.trim() : undefined;
  return {
    ...resto,
    // A bait suggested from the previous visit shows as selected without being tapped: the record must carry it too.
    ...(cebo.tipoCebo ? { tipoCebo: cebo.tipoCebo } : {}),
    ...(lotes.length > 0 ? { lotes } : {}),
    ...(componente ? { componenteActivo: componente } : {}),
    ...(otro ? { tipoCeboOtro: otro } : {}),
  };
}

/**
 * Cantidad de roedores capturados de una especie (requisito 10). Una especie con capturas queda marcada como
 * detectada; en cero se quita la captura, pero la especie sigue detectada (puede haber indicios sin capturas).
 */
export function cambiarCapturaEspecie(
  acta: ActaServicioDrtBorrador,
  especie: EspecieRoedorDrt,
  cantidad: number,
): ActaServicioDrtBorrador {
  const n = Number.isFinite(cantidad) ? Math.max(0, Math.floor(cantidad)) : 0;
  const otras = (acta.capturasPorEspecie ?? []).filter((c) => c.especie !== especie);
  const capturas = n > 0 ? [...otras, { especie, cantidad: n }] : otras;
  const { capturasPorEspecie: _previas, ...resto } = acta;
  const marcada = acta.roedoresDetectados.includes(especie);
  return {
    ...resto,
    roedoresDetectados: n > 0 && !marcada ? [...acta.roedoresDetectados, especie] : acta.roedoresDetectados,
    ...(capturas.length > 0 ? { capturasPorEspecie: capturas } : {}),
  };
}

/** Marca o desmarca una especie detectada; al desmarcarla se quitan sus capturas. */
export function alternarEspecieRoedor(acta: ActaServicioDrtBorrador, especie: EspecieRoedorDrt): ActaServicioDrtBorrador {
  if (!acta.roedoresDetectados.includes(especie)) {
    return { ...acta, roedoresDetectados: [...acta.roedoresDetectados, especie] };
  }
  const sinEspecie = cambiarCapturaEspecie(acta, especie, 0);
  return { ...sinEspecie, roedoresDetectados: acta.roedoresDetectados.filter((e) => e !== especie) };
}

const SINONIMOS_NIVEL: Record<'NULO' | 'BAJO' | 'MODERADO' | 'ALTO', readonly string[]> = {
  NULO: ['nulo', 'ninguno', 'sin infestacion'],
  BAJO: ['bajo', 'leve'],
  MODERADO: ['moderado', 'medio'],
  ALTO: ['alto', 'severo'],
};

export interface NivelSugerido {
  nivel: string;
  /** Estaciones con consumo o captura. */
  activas: number;
  /** Estaciones evaluadas (sin contar sin acceso, extraviadas ni retiradas). */
  evaluadas: number;
}

/**
 * D2a-11: nivel de infestación sugerido por la proporción de estaciones con actividad (consumo de cebo o captura):
 * 0 % nulo, hasta 10 % bajo, hasta 30 % moderado y más alto. Se elige la opción equivalente del catálogo; en la
 * instalación (no se evalúa consumo) o sin estaciones evaluadas no se sugiere.
 */
export function nivelInfestacionSugerido(
  estaciones: readonly ItemEstacionPlanilla[],
  opciones: readonly string[],
  primeraVisita: boolean | undefined,
): NivelSugerido | undefined {
  if (primeraVisita) return undefined;
  const evaluadas = estaciones.filter((e) => !e.retirada && (e.estado === 'SIN_ACTIVIDAD' || e.estado === 'CON_CONSUMO'));
  if (evaluadas.length === 0) return undefined;
  const activas = evaluadas.filter((e) => e.estado === 'CON_CONSUMO').length;
  const proporcion = activas / evaluadas.length;
  const clave = activas === 0 ? 'NULO' : proporcion <= 0.1 ? 'BAJO' : proporcion <= 0.3 ? 'MODERADO' : 'ALTO';
  const nivel = opciones.find((o) => SINONIMOS_NIVEL[clave].includes(normalizar(o).toLowerCase().trim()));
  return nivel ? { nivel, activas, evaluadas: evaluadas.length } : undefined;
}

/** Propone el nivel sugerido mientras el técnico no haya elegido otro. Devuelve el mismo objeto si no cambia. */
export function proponerNivelInfestacionDrt<F extends { tipoServicio: string; nivelInfestacion: string; drtLocal?: DrtLocal }>(
  formulario: F,
  acta: Pick<ActaServicioDrtBorrador, 'planillaEstaciones' | 'primeraVisita'>,
  opciones: readonly string[],
): F {
  if (formulario.tipoServicio !== 'DRT' || !formulario.drtLocal) return formulario;
  const actual = formulario.nivelInfestacion.trim();
  if (actual && actual !== formulario.drtLocal.nivelSugerido) return formulario;
  const sugerido = nivelInfestacionSugerido(acta.planillaEstaciones, opciones, acta.primeraVisita)?.nivel;
  if (!sugerido || sugerido === actual) return formulario;
  return { ...formulario, nivelInfestacion: sugerido, drtLocal: { ...formulario.drtLocal, nivelSugerido: sugerido } };
}
