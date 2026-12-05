import type {
  ColorAura,
  ColorIcono,
  ImagenDelPlano,
  ItemEstacionPlanilla,
  MapaVisita,
  EstadoVisitaEstacion,
  InspeccionRegistrada,
  PosicionEnImagen,
  TipoDispositivo,
  TipoDispositivoElegible,
  TipoEstacion,
} from '@gafer/contracts';
import { estadoVisitaDe, LIMITES_MAPA, tipoDispositivoDeEstacion, TIPOS_DISPOSITIVO } from '@gafer/contracts';
import { claveEstacion, crearEstacionDrt, tipoDispositivoEnPlanilla } from './estaciones-drt';
import { estacionRevisada } from './recorrido-estaciones';

/**
 * Estación del borrador con lo que el mapa agrega: dónde quedó sobre la imagen del plano (0 a 1), el id que el
 * servidor le dio (si ya existe en el plano) y si el técnico la movió respecto a su posición anterior.
 * Estos campos no forman parte del acta DRT: solo viajan en el envío `REGISTRO_ESTACION`.
 */
export type EstacionMapa = ItemEstacionPlanilla & {
  estacionId?: string;
  posicionEnImagen?: PosicionEnImagen;
  reubicada?: boolean;
};

/** Estación conocida por el servidor en un plano, con su posición sobre la imagen vigente. */
export interface EstacionServidor {
  estacionId: string;
  numero: number;
  tipoEstacion: TipoEstacion;
  colorIcono: ColorIcono;
  colorAura: ColorAura;
  /** GAF-102: tipo de dispositivo y estado en la visita que calcula el servidor (leyenda de GAFER). */
  tipoDispositivo: TipoDispositivo;
  estadoVisita?: EstadoVisitaEstacion;
  posicion: PosicionEnImagen | null;
  /** Inspecciones anteriores de la estación (del mapa de la última visita); solo si el servidor las trae. */
  historial?: InspeccionRegistrada[];
}

export interface MarcadorMapa {
  numero: number;
  tipoEstacion: TipoEstacion;
  posicion: PosicionEnImagen;
  colorIcono: ColorIcono;
  colorAura: ColorAura;
  /** GAF-102: tipo de dispositivo (triángulo del marcador). */
  tipoDispositivo: TipoDispositivo;
  /** GAF-102: estado en la visita (relleno del círculo). Sin él se usa `colorIcono`, como antes. */
  estadoVisita?: EstadoVisitaEstacion;
  /** true si la estación ya está en el borrador de esta visita. */
  enBorrador: boolean;
  reubicada: boolean;
  /** Recorrido: la estación aún no se revisó en esta visita (se dibuja atenuada). Solo si se pidió marcar pendientes. */
  pendiente?: boolean;
}

/** Cambio menor a esto (0 a 1) no cuenta como mover la estación (evita marcar por un toque tembloroso). */
export const UMBRAL_REUBICACION = 0.003;

/**
 * Estaciones del plano según su último mapa de visita. La posición sale de las ubicaciones de la imagen vigente
 * (`imagen.ubicaciones`), que enlaza cada `estacionId` con su lugar 0..1; sin ubicación la estación no se dibuja.
 */
export function construirEstacionesServidor(
  mapa: MapaVisita | null | undefined,
  imagen: ImagenDelPlano | null | undefined,
): EstacionServidor[] {
  if (!mapa) return [];
  const ubicaciones = new Map<string, PosicionEnImagen>();
  const imagenVigente = imagen ?? mapa.imagen;
  for (const u of imagenVigente?.ubicaciones ?? []) ubicaciones.set(u.estacionId, u.posicion);
  // Plano sin foto: la posición es la de la cuadrícula (el servidor guarda posición * 1000); se vuelve al espacio 0..1.
  const deCuadricula = (p: { x: number; y: number }): PosicionEnImagen => ({
    x: Math.min(1, Math.max(0, p.x / 1000)),
    y: Math.min(1, Math.max(0, p.y / 1000)),
  });
  return mapa.estaciones
    .map((e) => ({
      estacionId: e.estacion.id,
      numero: e.estacion.numero,
      tipoEstacion: e.estacion.tipoEstacion,
      colorIcono: e.estacion.colorIcono,
      colorAura: e.estacion.colorAura,
      tipoDispositivo: tipoDispositivoDeEstacion(e.estacion),
      ...(e.estacion.estadoVisita ? { estadoVisita: e.estacion.estadoVisita } : {}),
      posicion: ubicaciones.get(e.estacion.id) ?? (imagenVigente ? null : e.posicion ? deCuadricula(e.posicion) : null),
      ...(e.historial && e.historial.length > 0 ? { historial: e.historial } : {}),
    }))
    .sort((a, b) => a.numero - b.numero);
}

/**
 * Estación del borrador para una del servidor que se suma a la visita (auto-vinculación). Conserva su tipo: una
 * trampa llega como trampa (sin cebo); solo las de cebo reciben el cebo de la visita.
 */
export function estacionDesdeServidor(
  s: EstacionServidor,
  planoId: string,
  opciones: { esInstalacion: boolean; cebo?: Partial<ItemEstacionPlanilla>; meta?: Partial<ItemEstacionPlanilla> },
): EstacionMapa {
  const elegible = (TIPOS_DISPOSITIVO as readonly string[]).includes(s.tipoDispositivo);
  return {
    ...crearEstacionDrt(s.numero, {
      esInstalacion: opciones.esInstalacion,
      ...(s.tipoDispositivo === 'CEBO_RATICIDA' ? opciones.cebo : {}),
      tipoEstacion: s.tipoEstacion,
      ...(elegible ? { tipoDispositivo: s.tipoDispositivo as TipoDispositivoElegible } : {}),
      ...opciones.meta,
    }),
    planoId,
    estacionId: s.estacionId,
    ...(s.posicion ? { posicionEnImagen: s.posicion } : {}),
  };
}

/** Estación del servidor con ese número dentro del plano (el número es único por plano). */
export function estacionIdPorNumero(numero: number, servidor: readonly EstacionServidor[]): string | undefined {
  return servidor.find((s) => s.numero === numero)?.estacionId;
}

/**
 * Color del ícono: lo registrado hoy manda sobre lo del servidor.
 * - Con consumo en el borrador: ROJO. Con inspección completa sin consumo: VERDE.
 * - Sin datos de la visita actual (o recién abierta): el último color del servidor; sin él, VERDE.
 */
export function resolverColorIcono(borrador: ItemEstacionPlanilla | undefined, servidor: EstacionServidor | undefined): ColorIcono {
  if (borrador) {
    if (borrador.huboConsumo || borrador.estado === 'CON_CONSUMO') return 'ROJO';
    const inspeccionado = borrador.estado === 'SIN_ACTIVIDAD' && borrador.estadoFisico !== undefined && !borrador.esInstalacion;
    if (inspeccionado) return 'VERDE';
    if (borrador.esInstalacion) return 'VERDE';
  }
  return servidor?.colorIcono ?? 'VERDE';
}

/** Tipo de dispositivo del marcador: lo que eligió el técnico en el borrador; si no, el del servidor. */
export function resolverTipoDispositivo(borrador: ItemEstacionPlanilla | undefined, servidor: EstacionServidor | undefined): TipoDispositivo {
  if (borrador) {
    const elegido = tipoDispositivoEnPlanilla(borrador);
    if (elegido) return elegido;
    // Una trampa de la forma anterior sin tipo elegido: el del servidor, si ya es una trampa concreta.
    if (servidor && servidor.tipoDispositivo !== 'CEBO_RATICIDA') return servidor.tipoDispositivo;
    return 'TRAMPA_SIN_ESPECIFICAR';
  }
  return servidor?.tipoDispositivo ?? 'CEBO_RATICIDA';
}

/**
 * Estado en la visita del marcador (relleno del círculo). Lo registrado hoy en el borrador manda; sin datos de la
 * visita actual, el del servidor; sin él, `undefined` (se usa el color del ícono).
 */
export function resolverEstadoVisita(
  borrador: ItemEstacionPlanilla | undefined,
  servidor: EstacionServidor | undefined,
): EstadoVisitaEstacion | undefined {
  if (borrador) {
    const registrado =
      borrador.huboConsumo ||
      borrador.estado !== 'SIN_ACTIVIDAD' ||
      borrador.esInstalacion ||
      (borrador.estado === 'SIN_ACTIVIDAD' && borrador.estadoFisico !== undefined);
    if (registrado) {
      return estadoVisitaDe(
        borrador.esInstalacion
          ? null
          : { huboConsumo: Boolean(borrador.huboConsumo), estadoFisico: borrador.estadoFisico, estadoEstacion: borrador.estado },
      );
    }
  }
  return servidor?.estadoVisita;
}

const conEstadoVisita = (estadoVisita: EstadoVisitaEstacion | undefined) => (estadoVisita ? { estadoVisita } : {});

function seMovio(a: PosicionEnImagen, b: PosicionEnImagen): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) > UMBRAL_REUBICACION;
}

/**
 * Pone la estación en una posición del plano. Si el servidor ya la tenía ubicada en este plano y ahora queda en
 * otro lugar, se marca como reubicada; si vuelve a su lugar original, se desmarca. Enlaza el `estacionId` por número.
 */
export function ubicarEstacion(
  est: EstacionMapa,
  planoId: string,
  posicion: PosicionEnImagen,
  servidor: readonly EstacionServidor[],
): EstacionMapa {
  const previa = servidor.find((s) => s.numero === est.numero);
  const reubicada = Boolean(previa?.posicion && seMovio(previa.posicion, posicion));
  // Bajo el umbral la estación no se movió: conserva la posición del servidor (no se envía un temblor del dedo).
  const posicionFinal = previa?.posicion && !reubicada ? previa.posicion : posicion;
  const { reubicada: _r, estacionId: _e, ...resto } = est;
  return {
    ...resto,
    planoId,
    posicionEnImagen: posicionFinal,
    ...(previa ? { estacionId: previa.estacionId } : {}),
    ...(reubicada ? { reubicada: true } : {}),
  };
}

/**
 * Marcadores del plano: estaciones del borrador ubicadas en él, más las del servidor que el borrador todavía no
 * ubicó (se dibujan en su lugar anterior; tocarlas las suma al borrador). Las estaciones del borrador sin ubicar y
 * sin equivalente en el servidor quedan en `sinUbicar`, listas para colocarse con un toque.
 */
export interface OpcionesMarcadores {
  /** Recorrido: no dibuja las estaciones que el técnico retiró en esta visita. */
  ocultarRetiradas?: boolean;
  /** Recorrido: marca (`pendiente`) las estaciones que aún no se revisaron en esta visita. */
  marcarPendientes?: boolean;
}

export function construirMarcadores(
  planoId: string,
  borrador: readonly EstacionMapa[],
  servidor: readonly EstacionServidor[],
  opciones: OpcionesMarcadores = {},
): { marcadores: MarcadorMapa[]; sinUbicar: number[] } {
  const marcadores: MarcadorMapa[] = [];
  // La identidad es (plano, número): una estación de otro plano o sin plano con el mismo número es otra estación.
  const dibujados = new Set<string>();
  const claveEnPlano = (numero: number) => claveEstacion({ planoId, numero });
  const porNumeroServidor = new Map(servidor.map((s) => [s.numero, s]));
  const { ocultarRetiradas = false, marcarPendientes = false } = opciones;
  const retiradas = new Set<string>(ocultarRetiradas ? borrador.filter((e) => e.retirada).map(claveEstacion) : []);
  const conPendiente = (pendiente: boolean) => (marcarPendientes ? { pendiente } : {});

  for (const est of borrador) {
    if (retiradas.has(claveEstacion(est))) continue;
    if (est.planoId !== planoId || !est.posicionEnImagen) continue;
    const s = porNumeroServidor.get(est.numero);
    marcadores.push({
      numero: est.numero,
      tipoEstacion: est.tipoEstacion ?? s?.tipoEstacion ?? 'CEBO_RATICIDA',
      posicion: est.posicionEnImagen,
      colorIcono: resolverColorIcono(est, s),
      colorAura: s?.colorAura ?? 'SIN_COLOR',
      tipoDispositivo: resolverTipoDispositivo(est, s),
      ...conEstadoVisita(resolverEstadoVisita(est, s)),
      enBorrador: true,
      reubicada: Boolean(est.reubicada),
      ...conPendiente(!estacionRevisada(est)),
    });
    dibujados.add(claveEstacion(est));
  }

  const sinUbicar: number[] = [];
  for (const est of borrador) {
    const clave = claveEstacion(est);
    if (dibujados.has(clave) || retiradas.has(clave)) continue;
    if (est.planoId && est.planoId !== planoId) continue;
    // Solo una estación de este plano se enlaza con la del servidor; las sin plano esperan su lugar.
    const s = est.planoId === planoId ? porNumeroServidor.get(est.numero) : undefined;
    if (s?.posicion) {
      marcadores.push({
        numero: est.numero,
        tipoEstacion: est.tipoEstacion ?? s.tipoEstacion,
        posicion: s.posicion,
        colorIcono: resolverColorIcono(est, s),
        colorAura: s.colorAura,
        tipoDispositivo: resolverTipoDispositivo(est, s),
        ...conEstadoVisita(resolverEstadoVisita(est, s)),
        enBorrador: true,
        reubicada: false,
        ...conPendiente(!estacionRevisada(est)),
      });
      dibujados.add(clave);
    } else if (!est.posicionEnImagen) {
      sinUbicar.push(est.numero);
    }
  }

  for (const s of servidor) {
    const clave = claveEnPlano(s.numero);
    if (dibujados.has(clave) || retiradas.has(clave) || !s.posicion) continue;
    marcadores.push({
      numero: s.numero,
      tipoEstacion: s.tipoEstacion,
      posicion: s.posicion,
      colorIcono: s.colorIcono,
      colorAura: s.colorAura,
      tipoDispositivo: s.tipoDispositivo,
      ...conEstadoVisita(s.estadoVisita),
      enBorrador: false,
      reubicada: false,
      ...conPendiente(true),
    });
  }

  marcadores.sort((a, b) => a.numero - b.numero);
  sinUbicar.sort((a, b) => a - b);
  return { marcadores, sinUbicar };
}

/**
 * Siguiente número libre (1 a 100) dentro del plano `planoId`, sin chocar con el borrador de ese plano ni con las
 * estaciones que el servidor ya tiene en él (`servidor` es la lista de ese plano). Sin plano (`undefined`) cuenta solo
 * las estaciones del borrador que no tienen plano. Null si no queda ninguno.
 */
export function siguienteNumeroLibre(
  borrador: readonly EstacionMapa[],
  servidor: readonly EstacionServidor[],
  planoId?: string,
): number | null {
  const usados = new Set<number>([
    ...borrador.filter((e) => (e.planoId ?? undefined) === planoId).map((e) => e.numero),
    ...(planoId ? servidor.map((s) => s.numero) : []),
  ]);
  for (let n = 1; n <= LIMITES_MAPA.estacionesPorPlano; n++) if (!usados.has(n)) return n;
  return null;
}

/**
 * Número con que queda una estación al ubicarla en `planoId`. Una estación sin plano conserva el suyo si está libre en
 * ese plano; si ya existe ahí (en el borrador o en el servidor), toma el siguiente número libre del plano. Una que ya
 * es del plano no cambia.
 */
export function numeroAlUbicar(
  est: EstacionMapa,
  planoId: string,
  borrador: readonly EstacionMapa[],
  servidor: readonly EstacionServidor[],
): number {
  if (est.planoId) return est.numero;
  const ocupado = borrador.some((e) => e.planoId === planoId && e.numero === est.numero) || servidor.some((s) => s.numero === est.numero);
  return ocupado ? (siguienteNumeroLibre(borrador, servidor, planoId) ?? est.numero) : est.numero;
}

/** Estaciones del plano en el servidor que el borrador de esta visita aún no incluye (por plano y número). */
export function estacionesServidorFaltantes(
  planoId: string,
  borrador: readonly EstacionMapa[],
  servidor: readonly EstacionServidor[],
): EstacionServidor[] {
  const numeros = new Set(borrador.filter((e) => e.planoId === planoId).map((e) => e.numero));
  return servidor.filter((s) => !numeros.has(s.numero));
}
