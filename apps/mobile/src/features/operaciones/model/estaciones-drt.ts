import {
  ActividadDrt,
  ColorIcono,
  EstadoEstacionPlanilla,
  EstadoFisicoEstacion,
  ItemEstacionPlanilla,
  ItemEstacionPlanillaSchema,
  OperacionSync,
  OperacionSyncSchema,
  PayloadEstacionSync,
  PayloadEstacionSyncSchema,
  PorcentajeConsumo,
  TipoDispositivoElegible,
  tipoEstacionDe,
} from '@gafer/contracts';
import type { EstacionMapa } from './mapa-estaciones';

/** Nombre de cada estado de estación, en palabras completas. */
export const ETIQUETA_ESTADO_ESTACION: Record<EstadoEstacionPlanilla, string> = {
  SIN_ACTIVIDAD: 'Intacta',
  CON_CONSUMO: 'Con consumo',
  SIN_ACCESO: 'Sin acceso',
  EXTRAVIADA: 'Extraviada',
};

/**
 * Identidad de una estación en la visita: la numeración es por plano, así que (plano, número) la distingue.
 * Las estaciones sin plano comparten la clave `#N` entre sí.
 */
export function claveEstacion(est: { planoId?: string | null; numero: number }): string {
  return `${est.planoId ?? ''}#${est.numero}`;
}

/**
 * Porcentajes de consumo de cebo válidos en pasos de 25 (§5.1, GAF-35).
 */
export const PORCENTAJES_CONSUMO: readonly PorcentajeConsumo[] = [0, 25, 50, 75, 100];

/**
 * Porcentajes válidos cuando se confirma que hubo consumo de cebo (> 0%).
 */
export const PORCENTAJES_CON_CONSUMO: readonly PorcentajeConsumo[] = [25, 50, 75, 100];

/**
 * Estados físicos admitidos para la estación de control (§5.1).
 */
export const ESTADOS_FISICOS: readonly EstadoFisicoEstacion[] = [
  'BUENAS_CONDICIONES',
  'MALAS_CONDICIONES',
];

/**
 * Tipo de dispositivo de una estación de la planilla (GAF-102):
 * - el que eligió el técnico (o el que ya traía el borrador);
 * - si no, el de la forma anterior: círculo = cebo raticida. Un cuadrado anterior no dice de qué trampa se trata,
 *   así que queda sin elegir (`undefined`) y la estación se trata como antes, con todos sus campos;
 * - si no hay nada, cebo raticida.
 */
export function tipoDispositivoEnPlanilla(est: ItemEstacionPlanilla): TipoDispositivoElegible | undefined {
  if (est.tipoDispositivo) return est.tipoDispositivo;
  if (est.tipoEstacion === 'TRAMPA_MECANICA') return undefined;
  return 'CEBO_RATICIDA';
}

/** La estación es una trampa elegida (goma, golpe o captura): no lleva gramos, consumo ni reposición de cebo. */
export function esTrampa(est: ItemEstacionPlanilla): boolean {
  const tipo = tipoDispositivoEnPlanilla(est);
  return tipo !== undefined && tipo !== 'CEBO_RATICIDA';
}

/**
 * Calcula los gramos consumidos según el peso base del cebo y el porcentaje observado (§5.1).
 */
export function calcularConsumoGramos(gramosBase: number, porcentaje: PorcentajeConsumo): number {
  if (gramosBase <= 0 || porcentaje <= 0) return 0;
  return Math.round((gramosBase * (porcentaje / 100)) * 100) / 100;
}

/**
 * Genera un UUID v4 criptográfico o pseudo-aleatorio para operaciones offline.
 */
function generarUuidOffline(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Metadatos de autoría y marca temporal para resolución LWW (§8.2, GAF-37).
 */
export interface MetadataActualizacionEstacion {
  actualizadoEn?: string;
  actualizadoPor?: string;
}

function sellarActualizacionEstacion(
  estacion: ItemEstacionPlanilla,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla {
  return {
    ...estacion,
    actualizadoEn: meta?.actualizadoEn ?? new Date().toISOString(),
    ...(meta?.actualizadoPor !== undefined
      ? { actualizadoPor: meta.actualizadoPor }
      : estacion.actualizadoPor !== undefined
        ? { actualizadoPor: estacion.actualizadoPor }
        : {}),
  };
}

/**
 * Crea una estación inicial para la planilla DRT.
 */
export function crearEstacionDrt(
  numero: number,
  config?: Partial<ItemEstacionPlanilla>,
): ItemEstacionPlanilla {
  return {
    numero,
    estado: config?.estado ?? 'SIN_ACTIVIDAD',
    // Cebo, lote, vencimiento y estado físico los declara el técnico: nada se inventa.
    tipoCebo: config?.tipoCebo,
    cantidadGramos: config?.cantidadGramos,
    lote: config?.lote ?? '',
    vencimiento: config?.vencimiento,
    huboConsumo: config?.huboConsumo ?? false,
    porcentajeConsumo: config?.porcentajeConsumo ?? 0,
    consumoGramos: config?.consumoGramos ?? 0,
    repuestoGramos: config?.repuestoGramos ?? 0,
    cantidadReposicion: config?.cantidadReposicion ?? 0,
    estadoFisico: config?.estadoFisico,
    esInstalacion: config?.esInstalacion ?? false,
    observaciones: config?.observaciones ?? '',
    ...(config?.actualizadoEn !== undefined ? { actualizadoEn: config.actualizadoEn } : {}),
    ...(config?.actualizadoPor !== undefined ? { actualizadoPor: config.actualizadoPor } : {}),
    ...(config?.planoId ? { planoId: config.planoId } : {}),
    ...(config?.posicion ? { posicion: config.posicion } : {}),
    ...(config?.tipoEstacion ? { tipoEstacion: config.tipoEstacion } : {}),
    ...(config?.tipoDispositivo ? { tipoDispositivo: config.tipoDispositivo } : {}),
    ...(config?.retirada ? { retirada: true } : {}),
  };
}

/**
 * Configura la planilla según si la visita es la primera visita (Instalación de estaciones).
 * En la primera visita (§5.1):
 * - Se instalan las estaciones con cebo inicial, lote, vencimiento y estado físico.
 * - Preserva los valores personalizados ya configurados en cada estación (ceboDefecto solo completa faltantes).
 * - NO se evalúa consumo (huboConsumo = false, porcentajeConsumo = 0, consumoGramos = 0).
 */
export function aplicarPrimeraVisita(
  estaciones: ItemEstacionPlanilla[],
  esPrimera: boolean,
  ceboDefecto?: Partial<Pick<ItemEstacionPlanilla, 'tipoCebo' | 'cantidadGramos' | 'lote' | 'vencimiento'>>,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla[] {
  const ahora = meta?.actualizadoEn ?? new Date().toISOString();
  const metaResuelta: MetadataActualizacionEstacion = {
    actualizadoEn: ahora,
    actualizadoPor: meta?.actualizadoPor,
  };
  return estaciones.map((est) => {
    if (esPrimera) {
      return sellarActualizacionEstacion(
        {
          ...est,
          esInstalacion: true,
          huboConsumo: false,
          porcentajeConsumo: 0,
          consumoGramos: 0,
          repuestoGramos: 0,
          cantidadReposicion: 0,
          estado: 'SIN_ACTIVIDAD',
          estadoFisico: est.estadoFisico,
          tipoCebo: est.tipoCebo?.trim() ? est.tipoCebo : ceboDefecto?.tipoCebo,
          cantidadGramos:
            est.cantidadGramos !== undefined && est.cantidadGramos > 0
              ? est.cantidadGramos
              : ceboDefecto?.cantidadGramos,
          lote: est.lote?.trim() ? est.lote : (ceboDefecto?.lote ?? ''),
          vencimiento: est.vencimiento?.trim() ? est.vencimiento : ceboDefecto?.vencimiento,
        },
        metaResuelta,
      );
    } else {
      return sellarActualizacionEstacion(
        {
          ...est,
          esInstalacion: false,
        },
        metaResuelta,
      );
    }
  });
}

/** La estación se instala en esta visita. Es un dato de cada estación; la actividad solo decide si no lo dice. */
export function seInstalaHoy(est: ItemEstacionPlanilla, esPrimeraVisita = false): boolean {
  return est.esInstalacion ?? esPrimeraVisita;
}

/** Sin acceso o extraviada: nadie la revisó, así que no se le pide ni se le anota estado físico ni cebo. */
export function sinInspeccion(est: Pick<ItemEstacionPlanilla, 'estado'>): boolean {
  return est.estado === 'SIN_ACCESO' || est.estado === 'EXTRAVIADA';
}

function tieneRegistro(est: ItemEstacionPlanilla): boolean {
  return est.estado !== 'SIN_ACTIVIDAD' || Boolean(est.huboConsumo) || (est.cantidadReposicion ?? est.repuestoGramos ?? 0) > 0;
}

/**
 * Planilla al cambiar la actividad de la visita. Nunca borra lo registrado:
 * - una estación que el servidor ya conoce sigue siendo existente (en una ampliación se inspecciona, no se reinstala);
 * - a Instalación, las del borrador sin nada registrado pasan a «instalada hoy» con el cebo de la visita;
 * - al salir de Instalación, solo las que nacieron en la lista (sin plano) dejan de serlo.
 */
export function cambiarActividadEstaciones(
  estaciones: ItemEstacionPlanilla[],
  actividad: ActividadDrt,
  ceboDefecto?: Parameters<typeof aplicarPrimeraVisita>[2],
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla[] {
  return estaciones.map((est) => {
    if ((est as EstacionMapa).estacionId) return est;
    if (actividad === 'INSTALACION') {
      return est.esInstalacion || tieneRegistro(est) ? est : aplicarPrimeraVisita([est], true, ceboDefecto, meta)[0];
    }
    return est.esInstalacion && !est.planoId ? aplicarPrimeraVisita([est], false, undefined, meta)[0] : est;
  });
}

/**
 * Estaciones que no se revisaron en esta visita (emergencia puntual, ampliación): quedan sin inspección con su motivo.
 * No toca las revisadas, las retiradas ni las instaladas hoy, y conserva una nota ya escrita.
 */
export function marcarNoInspeccionadas(
  estaciones: ItemEstacionPlanilla[],
  motivo: string,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla[] {
  return estaciones.map((est) =>
    est.retirada || est.esInstalacion || est.estadoFisico !== undefined || tieneRegistro(est)
      ? est
      : { ...actualizarEstadoEstacion(est, 'SIN_ACCESO', meta), observaciones: est.observaciones?.trim() ? est.observaciones : motivo },
  );
}

/** Evaluación diagnostica: registrar consumo no propone reposición (se conserva la que hubiera). */
export function conReposicionSegunActividad(
  previa: ItemEstacionPlanilla,
  siguiente: ItemEstacionPlanilla,
  actividad: ActividadDrt | undefined,
): ItemEstacionPlanilla {
  if (actividad !== 'EVALUACION' || siguiente.estado !== 'CON_CONSUMO' || esTrampa(siguiente)) return siguiente;
  const repuesto = previa.cantidadReposicion ?? previa.repuestoGramos ?? 0;
  return { ...siguiente, repuestoGramos: repuesto, cantidadReposicion: repuesto };
}

/**
 * Actualiza el registro de consumo de una estación (§5.1).
 * Si hubo consumo (> 0%):
 * - Registra el porcentaje (25, 50, 75 o 100).
 * - Calcula automáticamente los gramos consumidos en base a la dosis instalada.
 * - Asigna la cantidad de reposición por defecto igual a los gramos consumidos para rellenar al 100%.
 * - Marca el estado de la estación como CON_CONSUMO.
 * Si no hubo consumo (o porcentaje === 0):
 * - Resetea porcentaje, consumo y reposición a 0.
 * - Si el estado era CON_CONSUMO, pasa a SIN_ACTIVIDAD.
 */
export function actualizarConsumoEstacion(
  estacion: ItemEstacionPlanilla,
  huboConsumo: boolean,
  porcentaje: PorcentajeConsumo = 25,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla {
  if (huboConsumo && esTrampa(estacion)) {
    // Una trampa registra captura (sí/no): sin porcentaje ni gramos de cebo.
    return sellarActualizacionEstacion(
      {
        ...estacion,
        huboConsumo: true,
        porcentajeConsumo: 0,
        consumoGramos: 0,
        repuestoGramos: 0,
        cantidadReposicion: 0,
        estado: 'CON_CONSUMO',
      },
      meta,
    );
  }

  if (!huboConsumo || porcentaje === 0) {
    return sellarActualizacionEstacion(
      {
        ...estacion,
        huboConsumo: false,
        porcentajeConsumo: 0,
        consumoGramos: 0,
        repuestoGramos: 0,
        cantidadReposicion: 0,
        estado: estacion.estado === 'CON_CONSUMO' ? 'SIN_ACTIVIDAD' : estacion.estado,
      },
      meta,
    );
  }

  const p = porcentaje;
  // Sin cantidad declarada no se inventa una base: el consumo en gramos queda en 0 hasta que el técnico la indique.
  const gramosBase = estacion.cantidadGramos ?? 0;
  const cGramos = calcularConsumoGramos(gramosBase, p);

  return sellarActualizacionEstacion(
    {
      ...estacion,
      huboConsumo: true,
      porcentajeConsumo: p,
      consumoGramos: cGramos,
      repuestoGramos: cGramos,
      cantidadReposicion: cGramos,
      estado: 'CON_CONSUMO',
    },
    meta,
  );
}

/**
 * Cambia el estado del punto de control manteniendo consistencia con huboConsumo y métricas de consumo.
 */
export function actualizarEstadoEstacion(
  estacion: ItemEstacionPlanilla,
  nuevoEstado: EstadoEstacionPlanilla,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla {
  if (nuevoEstado === 'CON_CONSUMO') {
    if (esTrampa(estacion)) return actualizarConsumoEstacion(estacion, true, 0, meta);
    if (estacion.huboConsumo && estacion.porcentajeConsumo && estacion.porcentajeConsumo > 0) {
      return sellarActualizacionEstacion(
        {
          ...estacion,
          estado: 'CON_CONSUMO',
          huboConsumo: true,
        },
        meta,
      );
    }
    const porcentajeInicial: PorcentajeConsumo =
      estacion.porcentajeConsumo && estacion.porcentajeConsumo > 0
        ? estacion.porcentajeConsumo
        : 25;
    return actualizarConsumoEstacion(estacion, true, porcentajeInicial, meta);
  }

  return sellarActualizacionEstacion(
    {
      ...estacion,
      // Sin acceso o extraviada: lo que se hubiera anotado del estado físico ya no vale.
      ...(sinInspeccion({ estado: nuevoEstado }) ? { estadoFisico: undefined, causaEstadoFisico: undefined } : {}),
      estado: nuevoEstado,
      huboConsumo: false,
      porcentajeConsumo: 0,
      consumoGramos: 0,
      repuestoGramos: 0,
      cantidadReposicion: 0,
    },
    meta,
  );
}

/**
 * Actualiza los gramos base instalados y recalcula consumo y reposición de forma coherente.
 */
export function actualizarCantidadGramosEstacion(
  estacion: ItemEstacionPlanilla,
  cantidadGramos: number,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla {
  const gramosSeguros = Number.isFinite(cantidadGramos) && cantidadGramos >= 0 ? cantidadGramos : 0;
  const tieneConsumo = Boolean(
    estacion.huboConsumo && estacion.porcentajeConsumo && estacion.porcentajeConsumo > 0,
  );
  const recalculado = tieneConsumo
    ? calcularConsumoGramos(gramosSeguros, estacion.porcentajeConsumo!)
    : 0;

  return sellarActualizacionEstacion(
    {
      ...estacion,
      cantidadGramos: gramosSeguros,
      consumoGramos: recalculado,
      // Sin consumo, lo repuesto es un cambio de cebo por mal estado: no depende de los gramos base.
      ...(tieneConsumo ? { repuestoGramos: recalculado, cantidadReposicion: recalculado } : {}),
    },
    meta,
  );
}

/**
 * Actualiza el estado físico de la estación (BUENAS_CONDICIONES / MALAS_CONDICIONES). Al volver a buenas condiciones
 * sin consumo se borra lo repuesto por el mal estado: su control deja de mostrarse y no debe seguir descontando.
 */
export function actualizarEstadoFisicoEstacion(
  estacion: ItemEstacionPlanilla,
  estadoFisico: EstadoFisicoEstacion,
  observaciones?: string,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla {
  const { causaEstadoFisico: _causa, ...sinCausa } = estacion;
  const quitarRepuesto =
    estacion.estadoFisico === 'MALAS_CONDICIONES' && estadoFisico === 'BUENAS_CONDICIONES' && estacion.estado !== 'CON_CONSUMO';
  return sellarActualizacionEstacion(
    {
      // La causa (agua, polvo, calor...) solo acompaña a las malas condiciones (§5.1).
      ...(estadoFisico === 'MALAS_CONDICIONES' ? estacion : sinCausa),
      estadoFisico,
      ...(quitarRepuesto ? { repuestoGramos: 0, cantidadReposicion: 0 } : {}),
      ...(observaciones !== undefined ? { observaciones } : {}),
    },
    meta,
  );
}

/** §5.1 — causa de las malas condiciones, del catálogo "Causas de malas condiciones"; `undefined` la quita. */
export function actualizarCausaEstadoFisicoEstacion(
  estacion: ItemEstacionPlanilla,
  causa: string | undefined,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla {
  const { causaEstadoFisico: _causa, ...sinCausa } = estacion;
  return sellarActualizacionEstacion(causa?.trim() ? { ...sinCausa, causaEstadoFisico: causa.trim() } : sinCausa, meta);
}

/**
 * Cambia el tipo de dispositivo de la estación (GAF-102). Guarda también la forma anterior (`tipoEstacion`) para las
 * apps y servidores que aún la leen. Para una trampa se limpian porcentaje, consumo y reposición de cebo; la actividad
 * (`huboConsumo`/`estado`) se conserva como captura.
 */
export function cambiarTipoDispositivoEstacion(
  estacion: ItemEstacionPlanilla,
  tipoDispositivo: TipoDispositivoElegible,
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla {
  const conTipo: ItemEstacionPlanilla = { ...estacion, tipoDispositivo, tipoEstacion: tipoEstacionDe(tipoDispositivo) };
  if (tipoDispositivo === 'CEBO_RATICIDA') return sellarActualizacionEstacion(conTipo, meta);
  return sellarActualizacionEstacion(
    { ...conTipo, porcentajeConsumo: 0, consumoGramos: 0, repuestoGramos: 0, cantidadReposicion: 0 },
    meta,
  );
}

/**
 * Acción rápida para aplicar la misma formulación de cebo, lote y vencimiento a todas las estaciones de cebo raticida.
 * Las trampas no llevan cebo (GAF-102): quedan como estaban.
 */
export function copiarCeboALote(
  estaciones: ItemEstacionPlanilla[],
  cebo: {
    tipoCebo: string;
    cantidadGramos: number;
    lote: string;
    vencimiento: string;
  },
  meta?: MetadataActualizacionEstacion,
): ItemEstacionPlanilla[] {
  const ahora = meta?.actualizadoEn ?? new Date().toISOString();
  const metaResuelta: MetadataActualizacionEstacion = {
    actualizadoEn: ahora,
    actualizadoPor: meta?.actualizadoPor,
  };
  return estaciones.map((est) =>
    esTrampa(est)
      ? est
      : sellarActualizacionEstacion(
      {
        ...est,
        tipoCebo: cebo.tipoCebo,
        cantidadGramos: cebo.cantidadGramos,
        lote: cebo.lote,
        vencimiento: cebo.vencimiento,
        // Si la estación ya tenía consumo, recalcular gramos en base al nuevo peso base
        ...(est.huboConsumo && est.porcentajeConsumo
          ? {
              consumoGramos: calcularConsumoGramos(cebo.cantidadGramos, est.porcentajeConsumo),
              repuestoGramos: calcularConsumoGramos(cebo.cantidadGramos, est.porcentajeConsumo),
              cantidadReposicion: calcularConsumoGramos(cebo.cantidadGramos, est.porcentajeConsumo),
            }
          : {}),
      },
      metaResuelta,
    ),
  );
}

/**
 * Valida que los datos de las estaciones cumplan los requerimientos técnicos de §5.1.
 */
export function validarEstacionesPlanilla(
  estaciones: ItemEstacionPlanilla[],
  esPrimeraVisita = false,
): { valido: boolean; errores: string[] } {
  const errores: string[] = [];

  if (estaciones.length === 0) {
    errores.push('Debe registrar al menos una estación de control en la planilla.');
    return { valido: false, errores };
  }

  for (const est of estaciones) {
    // Retirada: no lleva inspección ni cebo.
    if (est.retirada) continue;
    const parseResult = ItemEstacionPlanillaSchema.safeParse(est);
    if (!parseResult.success) {
      for (const issue of parseResult.error.issues) {
        errores.push(`Estación #${est.numero}: Campo '${issue.path.join('.') || 'estacion'}' inválido (${issue.message})`);
      }
    }

    const trampa = esTrampa(est);
    const noRevisada = sinInspeccion(est);

    // GAF-102: una trampa no lleva cebo raticida; su atrayente es opcional. Solo el cebo exige formulación,
    // gramos, lote y vencimiento.
    if (!trampa && !noRevisada) {
      if (!est.tipoCebo || est.tipoCebo.trim() === '') {
        errores.push(`Estación #${est.numero}: Debe especificar el tipo de cebo.`);
      }

      if (!est.cantidadGramos || est.cantidadGramos <= 0) {
        errores.push(`Estación #${est.numero}: La cantidad en gramos instalada debe ser mayor a 0.`);
      }

      if (!est.lote || est.lote.trim() === '') {
        errores.push(`Estación #${est.numero}: Debe especificar el lote del cebo.`);
      }

      if (!est.vencimiento || !/^\d{4}-\d{2}-\d{2}$/.test(est.vencimiento)) {
        errores.push(`Estación #${est.numero}: Debe especificar una fecha de vencimiento válida (YYYY-MM-DD).`);
      }
    }

    if (!est.estadoFisico && !noRevisada) {
      errores.push(`Estación #${est.numero}: Debe registrar el estado físico (Buenas / Malas condiciones).`);
    }

    if (est.estadoFisico === 'MALAS_CONDICIONES' && (!est.observaciones || est.observaciones.trim() === '')) {
      errores.push(`Estación #${est.numero}: Debe detallar el daño en observaciones al marcar malas condiciones.`);
    }

    if ((est.estado === 'SIN_ACCESO' || est.estado === 'EXTRAVIADA') && (!est.observaciones || est.observaciones.trim() === '')) {
      errores.push(`Estación #${est.numero}: Debe indicar el motivo en observaciones (${ETIQUETA_ESTADO_ESTACION[est.estado].toLowerCase()}).`);
    }

    if (!seInstalaHoy(est, esPrimeraVisita)) {
      const estadoSinConsumo =
        est.estado === 'SIN_ACTIVIDAD' || est.estado === 'SIN_ACCESO' || est.estado === 'EXTRAVIADA';
      const tieneDatosConsumo =
        est.huboConsumo === true ||
        (est.porcentajeConsumo ?? 0) > 0 ||
        (est.consumoGramos ?? 0) > 0;

      if (estadoSinConsumo && tieneDatosConsumo) {
        errores.push(
          `Estación #${est.numero}: El estado «${ETIQUETA_ESTADO_ESTACION[est.estado]}» es incompatible con registro de consumo.`,
        );
      }

      if (est.estado === 'CON_CONSUMO' && est.huboConsumo === false) {
        errores.push(
          trampa
            ? `Estación #${est.numero}: Con captura requiere marcar que hubo captura en la trampa.`
            : `Estación #${est.numero}: El estado «Con consumo» requiere confirmar el consumo de cebo.`,
        );
      }

      if (est.huboConsumo && !trampa) {
        if (
          est.porcentajeConsumo === undefined ||
          !PORCENTAJES_CON_CONSUMO.includes(est.porcentajeConsumo)
        ) {
          errores.push(
            `Estación #${est.numero}: Al haber consumo, debe seleccionar un porcentaje mayor a 0% (25, 50, 75 o 100%).`,
          );
        }
      }
    }
  }

  return {
    valido: errores.length === 0,
    errores,
  };
}

/**
 * Devuelve los errores por campo exacto de una estación individual para resaltar
 * cada input/selector dentro de `EstacionCard` en lenguaje claro de campo.
 */
export function erroresPorCampoEstacion(
  est: ItemEstacionPlanilla,
  esPrimeraVisita = false,
): Record<string, string> {
  const campos: Record<string, string> = {};

  // GAF-102: solo el cebo raticida exige formulación, gramos, lote y vencimiento; en una trampa son opcionales.
  if (est.retirada) return campos;
  const noRevisada = sinInspeccion(est);
  if (!esTrampa(est) && !noRevisada) {
    if (!est.tipoCebo || est.tipoCebo.trim() === '') {
      campos.tipoCebo = 'Seleccione el tipo de cebo.';
    }
    if (!est.cantidadGramos || est.cantidadGramos <= 0) {
      campos.cantidadGramos = 'Ingrese una cantidad mayor a 0 g.';
    }
    if (!est.lote || est.lote.trim() === '') {
      campos.lote = 'Ingrese el número de lote.';
    }
    if (!est.vencimiento || !/^\d{4}-\d{2}-\d{2}$/.test(est.vencimiento)) {
      campos.vencimiento = 'Elija la fecha de vencimiento con el selector.';
    }
  }
  if (!est.estadoFisico && !noRevisada) {
    campos.estadoFisico = 'Indique el estado físico de la estación.';
  }
  if (est.estadoFisico === 'MALAS_CONDICIONES' && (!est.observaciones || est.observaciones.trim() === '')) {
    campos.observaciones = 'Detalle el daño físico encontrado.';
  }
  if ((est.estado === 'SIN_ACCESO' || est.estado === 'EXTRAVIADA') && (!est.observaciones || est.observaciones.trim() === '')) {
    campos.observaciones =
      est.estado === 'SIN_ACCESO'
        ? 'Indique el motivo de falta de acceso.'
        : 'Indique el detalle de la estación extraviada.';
  }
  if (!seInstalaHoy(est, esPrimeraVisita)) {
    if (est.estado === 'CON_CONSUMO' && est.huboConsumo === false) {
      campos.estado = 'Confirme el consumo de cebo o cambie el estado.';
    }
    if (est.huboConsumo && !esTrampa(est) && (est.porcentajeConsumo === undefined || !PORCENTAJES_CON_CONSUMO.includes(est.porcentajeConsumo))) {
      campos.porcentajeConsumo = 'Seleccione un porcentaje de consumo (25, 50, 75 o 100 %).';
    }
  }

  return campos;
}

/**
 * Lo que se envía de una estación que nadie revisó: sin el cebo ni el lote de la visita, que ahí no se aplicaron. Si se
 * repuso algo (una extraviada que se cambió), se conserva todo.
 */
export function sinCeboNoAplicado<T extends ItemEstacionPlanilla>(est: T): T {
  if (!sinInspeccion(est) || (est.cantidadReposicion ?? est.repuestoGramos ?? 0) > 0) return est;
  const { tipoCebo: _t, cantidadGramos: _g, lote: _l, vencimiento: _v, ...resto } = est;
  return resto as T;
}

/**
 * Construye y valida el payload canónico `REGISTRO_ESTACION` (§5.1 / Mapa Murino).
 *
 * - `huboConsumo` y `colorIcono` se derivan de una única fuente de verdad (en instalación siempre sin consumo / VERDE).
 * - `colorAura` representa la tendencia acumulada de consumo entre visitas (NO el estado físico):
 *   inicia en `SIN_COLOR` en primera visita (instalación) y se omite en visitas regulares para que el dominio
 *   del servidor calcule la transición a partir del historial de la estación.
 */
export function construirPayloadEstacionSync(
  original: EstacionMapa,
  esPrimeraVisita = false,
): PayloadEstacionSync {
  const est = sinCeboNoAplicado(original);
  const esInstalacion = est.esInstalacion ?? esPrimeraVisita;
  const huboConsumo = esInstalacion
    ? false
    : (est.huboConsumo ?? (est.estado === 'CON_CONSUMO'));
  const colorIcono: ColorIcono = huboConsumo ? 'ROJO' : 'VERDE';
  // GAF-102: el tipo viaja si el técnico lo eligió; al instalar, también el de por defecto (el servidor necesita uno).
  // En una visita regular sin elección no se envía: el servidor conserva el que la estación ya tenía.
  const tipoDispositivo = est.tipoDispositivo ?? (esInstalacion ? tipoDispositivoEnPlanilla(est) : undefined);
  // GAF-102: una trampa no lleva cebo (gramos, lote, vencimiento, porcentaje ni reposición); solo su atrayente,
  // si el técnico lo indicó. Su actividad viaja como `huboConsumo` (captura).
  const atrayente = est.tipoCebo?.trim() && est.tipoCebo !== 'NINGUNO' ? est.tipoCebo : undefined;
  const datosCebo = esTrampa(est)
    ? { ...(atrayente ? { tipoCebo: atrayente } : {}) }
    : {
        porcentajeConsumo: huboConsumo ? (est.porcentajeConsumo ?? 0) : 0,
        cantidadGramos: est.cantidadGramos,
        consumoGramos: huboConsumo ? (est.consumoGramos ?? 0) : 0,
        cantidadReposicion: est.cantidadReposicion ?? est.repuestoGramos ?? 0,
        tipoCebo: est.tipoCebo,
        lote: est.lote,
        vencimiento: est.vencimiento,
      };

  return PayloadEstacionSyncSchema.parse({
    numeroEstacion: est.numero,
    huboConsumo,
    ...datosCebo,
    estadoFisico: est.estadoFisico,
    ...(est.estadoFisico === 'MALAS_CONDICIONES' && est.causaEstadoFisico ? { causaEstadoFisico: est.causaEstadoFisico } : {}),
    esInstalacion,
    // Mapa Murino: solo lo que el técnico declaró (plano, lugar sobre la imagen, tipo de estación, retiro).
    // La posición en la cuadrícula la deriva el servidor desde `posicionEnImagen`: ya no se envía X/Y manual.
    ...(est.planoId ? { planoId: est.planoId } : {}),
    ...(est.estacionId ? { estacionId: est.estacionId } : {}),
    ...(est.posicionEnImagen ? { posicionEnImagen: est.posicionEnImagen } : {}),
    ...(est.tipoEstacion ? { tipoEstacion: est.tipoEstacion } : {}),
    ...(tipoDispositivo ? { tipoDispositivo } : {}),
    // GAF-102: el estado de la planilla decide el estado de la estación en la leyenda del mapa.
    estadoEstacion: est.estado,
    ...(est.retirada ? { retirada: true } : {}),
    colorIcono,
    ...(esInstalacion ? { colorAura: 'SIN_COLOR' as const } : {}),
    observaciones: est.observaciones ?? '',
  });
}

/**
 * El acta se valida contra el contrato DRT, que no conoce los campos del mapa y los descarta. Esta función devuelve
 * a cada estación validada lo que el técnico ubicó (`estacionId`, `posicionEnImagen`, `reubicada`) según el borrador.
 */
export function restaurarCamposMapa(
  validadas: readonly ItemEstacionPlanilla[],
  originales: readonly ItemEstacionPlanilla[],
): EstacionMapa[] {
  // La identidad de una estación es (plano, número): el mismo número puede existir en dos planos.
  const porClave = new Map(originales.map((e) => [claveEstacion(e), e as EstacionMapa]));
  return validadas.map((est) => {
    const o = porClave.get(claveEstacion(est));
    return {
      ...est,
      ...(o?.estacionId ? { estacionId: o.estacionId } : {}),
      ...(o?.posicionEnImagen ? { posicionEnImagen: o.posicionEnImagen } : {}),
      ...(o?.reubicada ? { reubicada: true } : {}),
    };
  });
}

/**
 * Acta validada con lo que el técnico ubicó en el mapa: `ActaServicioDrtSchema.parse` descarta `estacionId`,
 * `posicionEnImagen` y `reubicada`, y sin ellos el servidor registra estaciones sin posición (mapa PENDIENTE).
 */
export function conCamposMapa<T extends { planillaEstaciones: readonly ItemEstacionPlanilla[] }>(
  validada: T,
  original: { planillaEstaciones?: readonly ItemEstacionPlanilla[] },
): T {
  return { ...validada, planillaEstaciones: restaurarCamposMapa(validada.planillaEstaciones, original.planillaEstaciones ?? []) };
}

/**
 * Convierte el registro de estaciones a operaciones de sincronización sync.v1 (REGISTRO_ESTACION).
 */
export function generarOperacionesSyncEstaciones(
  servicioId: string,
  tecnicoId: string,
  estaciones: ItemEstacionPlanilla[],
  clienteTimestamp?: string,
  esPrimeraVisita = false,
): OperacionSync[] {
  const timestamp = clienteTimestamp || new Date().toISOString();

  return estaciones.map((est) => {
    const payload = construirPayloadEstacionSync(est, esPrimeraVisita);
    return OperacionSyncSchema.parse({
      operationId: generarUuidOffline(),
      tipo: 'REGISTRO_ESTACION',
      agregadoId: servicioId,
      actorId: tecnicoId,
      clienteTimestamp: timestamp,
      payload: payload as unknown as Record<string, unknown>,
    });
  });
}
