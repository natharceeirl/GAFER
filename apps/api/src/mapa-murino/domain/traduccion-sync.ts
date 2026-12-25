import {
  faltantesCeboDe,
  InspeccionEntradaSchema,
  PayloadEstacionSyncSchema,
  resolverTipoDispositivo,
  tipoDispositivoDeEstacion,
  tipoEstacionDe,
} from '@gafer/contracts';
import type {
  EstacionVisitaEntrada,
  InspeccionEntrada,
  PayloadEstacionSync,
  PosicionEnImagen,
  TipoDispositivo,
  TipoEstacion,
} from '@gafer/contracts';
import { EstacionEnMapa, Punto } from './mapa';

/**
 * Traducción pura de lo sincronizado desde el campo (sync.v1) al registro del Mapa Murino de una visita (GAF-62).
 *
 * Reglas:
 *  - Cada lote se suma a lo ya sincronizado de la inspección: el mapa se calcula con el estado ACUMULADO de cada
 *    estación (último valor de cada campo), no solo con el lote que llega.
 *  - Una estación que no llegó NO se da por retirada: si a un plano le faltan estaciones de la visita anterior,
 *    el mapa queda pendiente hasta que lleguen o se declaren `retirada: true`.
 *  - No se inventan datos: sin plano resoluble, sin posición o sin datos de inspección, la visita queda pendiente
 *    con un motivo visible.
 *  - GAF-102: el cebo (tipo, gramos, lote y vencimiento) solo se exige al cebo raticida; una trampa no lo lleva.
 */

export const TIPOS_OPERACION_ESTACION = ['REGISTRO_ESTACION', 'ACTUALIZACION_ESTACION'] as const;

export interface OperacionEstacionSync {
  tipo: string;
  payload: Record<string, unknown>;
}

/** Un plano del proyecto con lo necesario para ubicar estaciones en él. */
export interface PlanoParaSync {
  id: string;
  nombre: string;
  /** Estado del plano al cierre de la visita registrada más reciente, sin contar la visita que se sincroniza. */
  previo: EstacionEnMapa[];
  /** Estaciones que alguna vez ocuparon un número en el plano (incluidas las retiradas y las de esta visita). */
  registradas: { id: string; numero: number; tipoEstacion: TipoEstacion; tipoDispositivo?: TipoDispositivo }[];
  /**
   * Ubicaciones vigentes de las estaciones sobre la imagen actual del plano (0 a 1). La web mueve estaciones solo
   * aquí; la reubicación se decide contra esta ubicación cuando la estación la tiene, no contra la cuadrícula.
   */
  ubicacionesImagen?: UbicacionSyncPlano[];
}

export interface UbicacionSyncPlano {
  estacionId: string;
  posicion: PosicionEnImagen;
}

export type TraduccionMapa =
  | { tipo: 'LISTA'; porPlano: { planoId: string; estaciones: EstacionVisitaEntrada[]; ubicacionesEnImagen?: UbicacionSyncPlano[] }[] }
  | { tipo: 'PENDIENTE'; motivos: string[] };

const esTipoEstacion = (tipo: string) => (TIPOS_OPERACION_ESTACION as readonly string[]).includes(tipo);
/**
 * Tolerancia ante un toque tembloroso: la app ignora movimientos menores a 0.003 de la imagen (3 en la cuadrícula
 * 0..1000). Dentro de ella la estación no se movió y conserva su posición anterior.
 */
export const TOLERANCIA_IMAGEN = 0.003;
const TOLERANCIA_CUADRICULA = TOLERANCIA_IMAGEN * 1000;
const cerca = (a: Punto, b: Punto, tolerancia: number) => Math.hypot(a.x - b.x, a.y - b.y) <= tolerancia + 1e-9;
const CAMPOS_PAYLOAD = new Set(Object.keys(PayloadEstacionSyncSchema.shape));

/** Clave de una estación en la inspección: (planoId, número). Sin planoId, solo el número. */
export const claveEstacion = (planoId: string | undefined | null, numero: number) => `${planoId ?? ''}|${numero}`;

/**
 * Estado acumulado de cada estación de la inspección, por (planoId, número), en el orden en que llegaron.
 * Una operación sin planoId se suma a la estación con ese número si es única; si el número ya existe en
 * varios planos queda aparte, y `traducirAlMapa` la deja pendiente (ambigua), nunca la fusiona.
 */
export function acumularEstaciones(operaciones: readonly OperacionEstacionSync[]): Map<string, Record<string, unknown>> {
  const acumulado = new Map<string, Record<string, unknown>>();
  for (const op of operaciones) {
    if (!esTipoEstacion(op.tipo)) continue;
    const numero = op.payload?.numeroEstacion;
    if (typeof numero !== 'number' || !Number.isInteger(numero)) continue;
    const campos = Object.fromEntries(Object.entries(op.payload).filter(([k, v]) => CAMPOS_PAYLOAD.has(k) && v !== undefined));
    const planoId = typeof op.payload.planoId === 'string' && op.payload.planoId ? op.payload.planoId : undefined;
    let clave = claveEstacion(planoId, numero);
    if (!planoId && !acumulado.has(clave)) {
      const mismos = [...acumulado].filter(([, v]) => v.numeroEstacion === numero);
      if (mismos.length === 1) clave = mismos[0][0];
    }
    acumulado.set(clave, { ...(acumulado.get(clave) ?? {}), ...campos });
  }
  return acumulado;
}

/** Lleva lo acumulado de la inspección a las entradas de `RegistrarVisitaMapa`, agrupadas por plano. */
export function traducirAlMapa(
  estaciones: ReadonlyMap<string, Record<string, unknown>>,
  planos: readonly PlanoParaSync[],
  nuevoId: () => string,
): TraduccionMapa {
  const motivos: string[] = [];
  const porPlano = new Map<string, EstacionVisitaEntrada[]>();
  const ubicacionesPorPlano = new Map<string, UbicacionSyncPlano[]>();
  const retiradasPorPlano = new Map<string, Set<number>>();

  for (const crudo of estaciones.values()) {
    const numero = crudo.numeroEstacion as number;
    const parseo = PayloadEstacionSyncSchema.safeParse(crudo);
    if (!parseo.success) {
      motivos.push(`Los datos de la estación ${numero} no son válidos: ${parseo.error.issues.map((i) => i.path.join('.') || i.message).join(', ')}`);
      continue;
    }
    const p = parseo.data;

    const plano = resolverPlano(p, planos, motivos);
    if (!plano) continue;
    const anterior = plano.previo.find((e) => e.estacion.numero === numero);

    if (p.retirada) {
      if (anterior) retiradasPorPlano.set(plano.id, (retiradasPorPlano.get(plano.id) ?? new Set()).add(numero));
      continue;
    }

    const construida = construirEntrada(p, plano, anterior, nuevoId, motivos);
    if (construida) {
      const { entrada, conservaUbicacionEnImagen } = construida;
      porPlano.set(plano.id, [...(porPlano.get(plano.id) ?? []), entrada]);
      // Dentro de la tolerancia la ubicación vigente en la imagen se conserva: no se pisa lo ubicado en la web ni se
      // deja que temblores sucesivos la corran de a poco.
      if (p.posicionEnImagen && !conservaUbicacionEnImagen) {
        ubicacionesPorPlano.set(plano.id, [
          ...(ubicacionesPorPlano.get(plano.id) ?? []),
          { estacionId: entrada.estacionId, posicion: p.posicionEnImagen },
        ]);
      }
    }
  }

  for (const plano of planos) {
    if (!porPlano.has(plano.id) && !retiradasPorPlano.has(plano.id)) continue;
    const recibidas = new Set([...(porPlano.get(plano.id) ?? []).map((e) => e.numero), ...(retiradasPorPlano.get(plano.id) ?? [])]);
    const faltan = plano.previo.map((e) => e.estacion.numero).filter((n) => !recibidas.has(n)).sort((a, b) => a - b);
    if (faltan.length > 0) {
      motivos.push(
        `Faltan sincronizar las estaciones ${faltan.join(', ')} del plano "${plano.nombre}": el mapa de la visita se registra cuando ` +
          'llegan todas (una estación que no se envía no se da por retirada; para retirarla envíe retirada: true)',
      );
    }
  }

  if (motivos.length > 0) return { tipo: 'PENDIENTE', motivos };
  return {
    tipo: 'LISTA',
    porPlano: planos.filter((p) => porPlano.has(p.id)).map((p) => {
      const ubicacionesEnImagen = ubicacionesPorPlano.get(p.id);
      return {
        planoId: p.id,
        estaciones: porPlano.get(p.id)!,
        ...(ubicacionesEnImagen?.length ? { ubicacionesEnImagen } : {}),
      };
    }),
  };
}

function resolverPlano(p: PayloadEstacionSync, planos: readonly PlanoParaSync[], motivos: string[]): PlanoParaSync | null {
  const n = p.numeroEstacion;
  if (planos.length === 0) {
    motivos.push(`El proyecto no tiene planos: cree el plano antes de llevar la estación ${n} al mapa`);
    return null;
  }
  if (p.planoId) {
    const plano = planos.find((pl) => pl.id === p.planoId);
    if (!plano) motivos.push(`La estación ${n} indica un plano que no es del proyecto de la inspección`);
    return plano ?? null;
  }
  if (!p.esInstalacion) {
    const conEseNumero = planos.filter((pl) => pl.previo.some((e) => e.estacion.numero === n));
    if (conEseNumero.length === 1) return conEseNumero[0];
    if (conEseNumero.length > 1) {
      motivos.push(`La estación ${n} existe en ${conEseNumero.length} planos y no se sabe a cuál corresponde: envíe planoId`);
      return null;
    }
  }
  if (planos.length === 1) return planos[0];
  motivos.push(`No se sabe en qué plano está la estación ${n}: el proyecto tiene ${planos.length} planos; envíe planoId`);
  return null;
}

function construirEntrada(
  p: PayloadEstacionSync,
  plano: PlanoParaSync,
  anterior: EstacionEnMapa | undefined,
  nuevoId: () => string,
  motivos: string[],
): { entrada: EstacionVisitaEntrada; conservaUbicacionEnImagen: boolean } | null {
  const n = p.numeroEstacion;
  const registrada = plano.registradas.find((r) => r.numero === n);
  const idConocido = anterior?.estacion.id ?? registrada?.id;
  if (p.estacionId && idConocido && p.estacionId !== idConocido) {
    motivos.push(`La estación ${n} ya figura en el plano "${plano.nombre}" con otro identificador`);
    return null;
  }

  const instalada = p.esInstalacion ?? !anterior;
  // GAF-102: el tipo declarado prevalece; si no, el que la estación ya tenía (en el plano o registrado con su número).
  const tipoPrevio = anterior ? tipoDispositivoDeEstacion(anterior.estacion) : registrada ? tipoDispositivoDeEstacion(registrada) : undefined;
  const tipoDispositivo = resolverTipoDispositivo(p, tipoPrevio);
  if (!tipoDispositivo) {
    motivos.push(`La estación ${n} es nueva en el plano "${plano.nombre}" y no indica su tipoDispositivo (o tipoEstacion)`);
    return null;
  }
  const posicionDerivada = p.posicionEnImagen
    ? { x: Math.round(p.posicionEnImagen.x * 1000), y: Math.round(p.posicionEnImagen.y * 1000) }
    : undefined;
  const enImagen = idConocido ? plano.ubicacionesImagen?.find((u) => u.estacionId === idConocido)?.posicion : undefined;
  // Sin posición en la cuadrícula: si la estación ya tiene lugar en la imagen vigente, se compara contra él (la web
  // pudo moverla allí sin tocar la cuadrícula); si no, contra la cuadrícula anterior. Dentro de la tolerancia no se movió.
  const sinMoverse =
    anterior !== undefined &&
    !p.posicion &&
    p.posicionEnImagen !== undefined &&
    (enImagen ? cerca(enImagen, p.posicionEnImagen, TOLERANCIA_IMAGEN) : cerca(anterior.posicion, posicionDerivada!, TOLERANCIA_CUADRICULA));
  const posicion = sinMoverse ? anterior.posicion : (p.posicion ?? posicionDerivada ?? anterior?.posicion);
  if (!posicion) {
    motivos.push(`La estación ${n} es nueva en el plano "${plano.nombre}" y no trae su posición`);
    return null;
  }

  let inspeccion: InspeccionEntrada | null = null;
  if (!instalada) {
    const datos = inspeccionDe(p);
    const r = InspeccionEntradaSchema.safeParse(datos);
    const faltan = new Set(r.success ? [] : r.error.issues.map((i) => i.path.join('.')));
    for (const campo of faltantesCeboDe(tipoDispositivo, datos)) faltan.add(campo);
    if (!r.success || faltan.size > 0) {
      motivos.push(`Faltan datos de la inspección de la estación ${n}: ${[...faltan].join(', ')}`);
      return null;
    }
    inspeccion = r.data;
  }

  const entrada: EstacionVisitaEntrada = {
    estacionId: p.estacionId ?? idConocido ?? nuevoId(),
    numero: n,
    tipoEstacion: tipoEstacionDe(tipoDispositivo),
    tipoDispositivo,
    posicion,
    instalada,
    reubicada: !instalada && anterior !== undefined && !sinMoverse && !(anterior.posicion.x === posicion.x && anterior.posicion.y === posicion.y),
    inspeccion,
  };
  return { entrada, conservaUbicacionEnImagen: sinMoverse && enImagen !== undefined };
}

/**
 * Con consumo se registra porcentaje y reposición; sin consumo, la cantidad repuesta y el estado físico (§5.1).
 * Un cebo o lote en blanco no se declaró: no se guarda (una trampa sin atrayente lo envía así).
 */
function inspeccionDe(p: PayloadEstacionSync): Record<string, unknown> {
  const base: Record<string, unknown> = {
    tipoCebo: p.tipoCebo?.trim() || undefined,
    cantidadGramos: p.cantidadGramos,
    lote: p.lote?.trim() || undefined,
    vencimiento: p.vencimiento,
    huboConsumo: p.huboConsumo,
    estadoFisico: p.estadoFisico,
    // §5.1: la causa (agua, polvo, calor...) solo acompaña a una estación en malas condiciones.
    causaEstadoFisico: p.estadoFisico === 'MALAS_CONDICIONES' ? p.causaEstadoFisico?.trim() || undefined : undefined,
    // Una nota en blanco no es una observación: no se guarda.
    observaciones: p.observaciones?.trim() || undefined,
    // GAF-102: el estado de la planilla decide el estado en la leyenda; las apps anteriores no lo envían.
    estadoEstacion: p.estadoEstacion,
  };
  if (p.huboConsumo) {
    base.porcentajeConsumo = p.porcentajeConsumo;
    base.cantidadReposicion = p.cantidadReposicion;
  } else {
    base.cantidadRepuesta = p.cantidadReposicion;
  }
  return Object.fromEntries(Object.entries(base).filter(([, v]) => v !== undefined));
}
