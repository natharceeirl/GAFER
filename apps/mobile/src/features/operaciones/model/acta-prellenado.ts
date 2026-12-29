/**
 * Datos que el acta DRT reutiliza del formulario general del mismo servicio, para no pedirlos dos veces.
 * Nunca pisa lo que el técnico ya puso en el acta: solo llena lo que está vacío.
 */
import type { ActaServicioDrtBorrador } from '@gafer/contracts';
import type { FormularioCampo, InsumoAplicado, LoteAdicionalInsumo } from './formulario-campo';
import {
  CEBO_VISITA_VACIO,
  cebosPorLote,
  ceboVisitaDesdeInsumos,
  ceboVisitaEnActa,
  normalizarDrtLocal,
  type CeboDeLote,
  type DrtLocal,
} from './drt-visita';
import { esTrampa } from './estaciones-drt';
import { buscarLoteInventario, claveLote, loteQueVencePrimero, type LoteConUso } from './lotes-inventario';
import { numeroOVacio } from './numeros';

export type DatosFormularioGeneral = Pick<FormularioCampo, 'fecha' | 'horaInicio' | 'areas' | 'proyectoNombre'>;

function vacio(texto: string | undefined | null): boolean {
  return texto === undefined || texto === null || texto.trim() === '';
}

const CAMPOS_INSUMO_CEBO = ['aplicado', 'lote', 'vencimiento', 'cantidad', 'unidad'] as const;
type CampoInsumoCebo = (typeof CAMPOS_INSUMO_CEBO)[number];
type DatosInsumoCebo = Pick<InsumoAplicado, CampoInsumoCebo>;

interface VinculoInsumoCebo {
  id: string;
  /** Campos de la línea principal del insumo que corrigió el técnico. */
  manuales: CampoInsumoCebo[];
  /** Lote de las estaciones que representa la línea principal del insumo; ausente: el lote principal de la visita. */
  loteBase?: string;
}

/** Las correcciones se guardan en el borrador local DRT, que se excluye del cierre. */
export type FormularioConInsumoCebo = FormularioCampo & {
  drtLocal?: DrtLocal & { insumoCebo?: VinculoInsumoCebo };
};

/**
 * Lo que el técnico declaró en un formulario que aún no estaba vinculado al cebo (borrador anterior o corrección de un
 * envío). Lo que coincide con lo calculado desde las estaciones sigue siendo automático.
 */
function camposManualesPrevios(insumo: InsumoAplicado, automaticos: DatosInsumoCebo): CampoInsumoCebo[] {
  const campos: CampoInsumoCebo[] = [];
  const escritos = [insumo.lote, insumo.vencimiento, insumo.cantidad].some((v) => !vacio(v));
  if (!vacio(insumo.lote) && claveLote(insumo.lote) !== claveLote(automaticos.lote)) campos.push('lote');
  if (!vacio(insumo.vencimiento) && insumo.vencimiento !== automaticos.vencimiento) campos.push('vencimiento');
  if (!vacio(insumo.cantidad)
    && (numeroOVacio(insumo.cantidad) !== numeroOVacio(automaticos.cantidad) || insumo.unidad !== automaticos.unidad)) {
    campos.push('cantidad', 'unidad');
  }
  if ((insumo.aplicado || escritos) && insumo.aplicado !== automaticos.aplicado) campos.push('aplicado');
  return campos;
}

const usado = (c: CeboDeLote) => c.gramos > 0;

/**
 * Lote que muestra la línea principal del insumo: el principal de la visita o, si no se usó, el primero que sí. Con
 * correcciones del técnico se queda en el lote que corrigió mientras siga en uso (o mientras su cantidad sea manual).
 */
function elegirLoteBase(
  cebos: readonly CeboDeLote[],
  insumo: InsumoAplicado,
  { manuales, loteBase }: VinculoInsumoCebo,
): { base: CeboDeLote; conservaCorrecciones: boolean } {
  const principal = cebos[0];
  const porDefecto = cebos.find((c) => usado(c) && c.lote) ?? principal;
  if (!(['lote', 'vencimiento', 'cantidad'] as const).some((c) => manuales.includes(c))) {
    return { base: porDefecto, conservaCorrecciones: true };
  }
  const previo = loteBase === undefined ? principal : cebos.find((c) => c.clave === loteBase);
  if (previo && usado(previo)) return { base: previo, conservaCorrecciones: true };
  const escrito = manuales.includes('lote')
    ? cebos.find((c) => usado(c) && c.lote && c.clave === claveLote(insumo.lote))
    : undefined;
  if (escrito) return { base: escrito, conservaCorrecciones: true };
  if (previo && manuales.includes('cantidad') && (numeroOVacio(insumo.cantidad) ?? 0) > 0) {
    return { base: previo, conservaCorrecciones: true };
  }
  return { base: porDefecto, conservaCorrecciones: porDefecto === previo };
}

function iguales(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Lleva el cebo aplicado en las estaciones al insumo raticida, sin sobrescribir correcciones del técnico. El inventario
 * descuenta por lote: la línea principal del insumo lleva un lote y `lotesAdicionales`, cada uno de los demás usados.
 */
export function propagarCeboAlInsumo(
  formulario: FormularioConInsumoCebo,
  acta: Pick<ActaServicioDrtBorrador, 'planillaEstaciones' | 'primeraVisita'>,
): FormularioConInsumoCebo {
  if (formulario.tipoServicio !== 'DRT' || !formulario.drtLocal) return formulario;
  const { ceboVisita } = normalizarDrtLocal(formulario.drtLocal, acta.planillaEstaciones);
  const anterior = formulario.drtLocal.insumoCebo;
  const principio = ceboVisita.componenteActivo?.trim().toLowerCase();
  const insumo = formulario.insumos.find((i) => i.insumoId === anterior?.id)
    ?? formulario.insumos.find((i) => principio && i.principioActivo?.trim().toLowerCase() === principio)
    ?? formulario.insumos.find((i) => /rodenticida/i.test(i.nombreComercial ?? '')
      || ceboVisitaDesdeInsumos([i]) !== CEBO_VISITA_VACIO);
  if (!insumo) return formulario;

  const cebos = cebosPorLote(acta, ceboVisita);
  const [principal] = cebos;
  const vencimientoDe = (c: CeboDeLote) =>
    // El vencimiento de un lote del inventario sale del lote (D2a-2); el del principal ya se eligió en la visita.
    (c === principal ? c.vencimiento : undefined)
      || buscarLoteInventario(c.lote, insumo.lotesDisponibles)?.fechaVencimiento
      || c.vencimiento
      || '';
  const aplicado = cebos.some((c) => usado(c) && c.lote && vencimientoDe(c));
  const automaticosDe = (c: CeboDeLote): DatosInsumoCebo => ({
    // Sin reposición no hay producto aplicado (D2b): se propone «Sin aplicación en esta visita».
    aplicado,
    lote: c.lote,
    vencimiento: vencimientoDe(c),
    ...cantidadEnUnidadDelInsumo(c, insumo),
  });

  let vinculo: VinculoInsumoCebo;
  if (anterior?.id === insumo.insumoId) {
    vinculo = anterior;
  } else {
    const declarado = cebos.find((c) => usado(c) && c.clave === claveLote(insumo.lote))
      ?? elegirLoteBase(cebos, insumo, { id: insumo.insumoId, manuales: [] }).base;
    vinculo = {
      id: insumo.insumoId,
      manuales: camposManualesPrevios(insumo, automaticosDe(declarado)),
      ...(declarado === principal ? {} : { loteBase: declarado.clave }),
    };
  }

  const { base, conservaCorrecciones } = elegirLoteBase(cebos, insumo, vinculo);
  // Las correcciones eran de un lote que ya no se usa: no pasan a otro.
  let manuales = conservaCorrecciones ? vinculo.manuales : vinculo.manuales.filter((c) => c === 'aplicado');
  const corregidos = new Map((insumo.lotesAdicionales ?? []).filter((l) => l.cantidadManual).map((l) => [claveLote(l.lote), l]));
  const automaticos = automaticosDe(base);
  // Un lote adicional corregido que pasa a la línea principal conserva su cantidad.
  const corregido = manuales.includes('cantidad') ? undefined : corregidos.get(base.clave);
  if (corregido) manuales = [...manuales, 'cantidad', 'unidad'];

  const zonas = automaticos.aplicado && vacio(insumo.zonas) ? formulario.areas?.trim() : undefined;
  const lotesAdicionales = cebos.filter((c) => c !== base && usado(c)).map((c): LoteAdicionalInsumo => ({
    lote: c.lote,
    vencimiento: vencimientoDe(c),
    ...cantidadEnUnidadDelInsumo(c, insumo),
    ...corregidos.get(c.clave) && {
      cantidad: corregidos.get(c.clave)!.cantidad,
      unidad: corregidos.get(c.clave)!.unidad,
      cantidadManual: true,
    },
  }));
  const { lotesAdicionales: lotesPrevios, ...insumoBase } = insumo;
  const actualizado: InsumoAplicado = {
    ...insumoBase,
    ...(corregido ? { cantidad: corregido.cantidad, unidad: corregido.unidad } : {}),
    ...Object.fromEntries(CAMPOS_INSUMO_CEBO.filter((c) => !manuales.includes(c)).map((c) => [c, automaticos[c]])),
    ...(zonas ? { zonas } : {}),
    ...(lotesAdicionales.length > 0 ? { lotesAdicionales } : {}),
  };
  const nuevoVinculo: VinculoInsumoCebo = {
    id: insumo.insumoId,
    manuales,
    ...(base === principal ? {} : { loteBase: base.clave }),
  };

  const cambiaInsumo = !iguales(lotesPrevios ?? [], lotesAdicionales)
    || Boolean(zonas)
    || CAMPOS_INSUMO_CEBO.some((c) => insumo[c] !== actualizado[c]);
  const cambiaVinculo = !iguales(anterior, nuevoVinculo);
  if (!cambiaInsumo && !cambiaVinculo) return formulario;
  return {
    ...formulario,
    insumos: cambiaInsumo ? formulario.insumos.map((i) => (i === insumo ? actualizado : i)) : formulario.insumos,
    drtLocal: { ...formulario.drtLocal, insumoCebo: cambiaVinculo ? nuevoVinculo : anterior },
  };
}

/** Corrige a mano la cantidad de un lote adicional del insumo; deja de seguir a las estaciones. */
export function editarCantidadLoteAdicional(
  formulario: FormularioConInsumoCebo,
  id: string,
  lote: string,
  cantidad: string,
): FormularioConInsumoCebo {
  return {
    ...formulario,
    insumos: formulario.insumos.map((i) => (i.insumoId === id && i.lotesAdicionales
      ? {
          ...i,
          lotesAdicionales: i.lotesAdicionales.map((l) =>
            claveLote(l.lote) === claveLote(lote) ? { ...l, cantidad, cantidadManual: true } : l),
        }
      : i)),
  };
}

const UNIDADES_DE_CONTEO = new Set(['bloque', 'sobre', 'unidad']);

/**
 * Peso en gramos de un bloque (o sobre) del cebo: de la formulación (BLOQUE_5G, BLOQUE_10G) o de la dosis o el nombre
 * del insumo («1 bloque (20 g) por estación», «Bloque 10 g»). undefined si no se sabe.
 */
export function gramosPorUnidadCebo(tipoCebo: string | undefined, insumo: Pick<InsumoAplicado, 'dosisReferencial' | 'nombreComercial'>): number | undefined {
  const porFormulacion = /^BLOQUE_(\d+)G$/.exec(tipoCebo ?? '');
  if (porFormulacion) return Number(porFormulacion[1]);
  const numero = (t: string) => Number(t.replace(',', '.'));
  for (const texto of [insumo.dosisReferencial ?? '', insumo.nombreComercial ?? '']) {
    const conCantidad = /(\d+(?:[.,]\d+)?)\s*(?:bloques?|sobres?|unidad(?:es)?)\s*(?:de\s*)?\(?\s*(\d+(?:[.,]\d+)?)\s*g\b/i.exec(texto);
    if (conCantidad && numero(conCantidad[1]) > 0) return numero(conCantidad[2]) / numero(conCantidad[1]);
    const simple = /(?:bloques?|sobres?)\s*(?:de\s*)?\(?\s*(\d+(?:[.,]\d+)?)\s*g\b/i.exec(texto);
    if (simple) return numero(simple[1]);
  }
  return undefined;
}

/**
 * D2a-5: la reposición de las estaciones se registra en gramos, pero el servidor no convierte gramos a unidades de
 * conteo (BLOQUE, SOBRE, UNIDAD). Con stock en bloques se envía la cantidad en bloques usando el peso del bloque; si no
 * se conoce, la cantidad queda vacía para que el técnico cuente los bloques (no se envían gramos que no descuentan).
 */
function cantidadEnUnidadDelInsumo(cebo: CeboDeLote, insumo: InsumoAplicado): Pick<InsumoAplicado, 'cantidad' | 'unidad'> {
  if (!(cebo.gramos > 0)) return { cantidad: '', unidad: insumo.unidad };
  const unidad = insumo.unidad?.trim().toLowerCase();
  if (insumo.unidadFija && unidad && UNIDADES_DE_CONTEO.has(unidad)) {
    let unidades = 0;
    for (const [tipoCebo, gramos] of cebo.porTipo) {
      const porUnidad = gramosPorUnidadCebo(tipoCebo, insumo);
      if (!porUnidad || porUnidad <= 0) return { cantidad: '', unidad: insumo.unidad };
      unidades += gramos / porUnidad;
    }
    const redondeadas = Math.round(unidades * 1000) / 1000;
    return { cantidad: redondeadas ? String(redondeadas) : '', unidad: insumo.unidad };
  }
  return { cantidad: String(Number(cebo.gramos.toPrecision(12))), unidad: 'g' };
}

export interface LoteSugeridoInsumo {
  lote: string;
  vencimiento?: string;
  cantidadDisponible?: number;
  unidadMedida?: string;
  /** Parte ya restada del saldo por lo que este teléfono aún no envía. */
  sinEnviar?: number;
}

export function lotesSugeridosInsumo(formulario: FormularioConInsumoCebo, id: string): LoteSugeridoInsumo[] {
  const sugeridos = new Map<string, LoteSugeridoInsumo>();
  const drt = formulario.drtLocal;
  const cebo = formulario.tipoServicio === 'DRT' && drt?.insumoCebo?.id === id ? drt.ceboVisita : undefined;
  if (cebo && cebo.tipoCebo !== 'NINGUNO') {
    const principal = cebo.lote?.trim();
    const segundo = cebo.segundoLote ? cebo.lote2?.trim() : undefined;
    if (principal) sugeridos.set(principal.toLowerCase(), { lote: principal, vencimiento: cebo.vencimiento });
    if (segundo) {
      const clave = segundo.toLowerCase();
      const previo = sugeridos.get(clave);
      sugeridos.set(clave, { lote: previo?.lote ?? segundo, vencimiento: previo?.vencimiento || cebo.vencimiento2 });
    }
  }

  const inventario: readonly LoteConUso[] = formulario.insumos.find((insumo) => insumo.insumoId === id)?.lotesDisponibles ?? [];
  for (const { lote, fechaVencimiento, cantidadDisponible, unidadMedida, sinEnviar } of inventario) {
    const limpio = lote.trim();
    if (!limpio) continue;
    const clave = limpio.toLowerCase();
    const previo = sugeridos.get(clave);
    const vencimiento = previo?.vencimiento || fechaVencimiento || undefined;
    sugeridos.set(clave, {
      ...(previo ?? { lote: limpio }),
      ...(vencimiento ? { vencimiento } : {}),
      cantidadDisponible,
      unidadMedida,
      ...(sinEnviar ? { sinEnviar } : {}),
    });
  }
  return [...sugeridos.values()];
}

export function editarInsumoAplicado(
  formulario: FormularioConInsumoCebo,
  id: string,
  cambio: Partial<InsumoAplicado>,
): FormularioConInsumoCebo {
  const insumo = cambio.aplicado === true ? formulario.insumos.find((i) => i.insumoId === id) : undefined;
  const zonas = formulario.areas?.trim();
  if (insumo && vacio(insumo.zonas) && zonas) {
    cambio = { zonas, ...cambio };
  }
  if (insumo && !insumo.lote?.trim()) {
    const lotes = lotesSugeridosInsumo(formulario, id);
    const propuesto = lotes.length === 1 ? lotes[0] : loteQueVencePrimero(insumo.lotesDisponibles, formulario.fecha);
    if (propuesto) {
      const { lote, vencimiento } = propuesto;
      cambio = { lote, ...(vencimiento && vacio(insumo.vencimiento) ? { vencimiento } : {}), ...cambio };
    }
  }
  // D2a-2: el vencimiento de un lote del inventario sale del lote.
  if (typeof cambio.lote === 'string' && !('vencimiento' in cambio)) {
    const actual = formulario.insumos.find((i) => i.insumoId === id);
    const delInventario = buscarLoteInventario(cambio.lote, actual?.lotesDisponibles);
    if (delInventario?.fechaVencimiento) cambio = { ...cambio, vencimiento: delInventario.fechaVencimiento };
  }
  const drtLocal = formulario.drtLocal;
  const vinculo = drtLocal?.insumoCebo;
  const camposEditados = CAMPOS_INSUMO_CEBO.filter((campo) => campo in cambio);
  if ('unidad' in cambio || 'cantidad' in cambio) camposEditados.push('cantidad', 'unidad');
  return {
    ...formulario,
    insumos: formulario.insumos.map((i) => i.insumoId === id ? { ...i, ...cambio } : i),
    ...(drtLocal && vinculo?.id === id && camposEditados.length > 0 ? {
      drtLocal: { ...drtLocal, insumoCebo: { ...vinculo, manuales: [...new Set([...vinculo.manuales, ...camposEditados])] } },
    } : {}),
  };
}

/** Completa las áreas atendidas como texto. La superficie en m² se registra por separado. */
export function prellenarAreaTratada<T extends { areas?: string }>(
  datos: T,
  contexto: { areaTratada?: string; sedeNombre?: string },
): T {
  if (!vacio(datos.areas)) return datos;
  const areas = contexto.areaTratada?.trim() || contexto.sedeNombre?.trim();
  return areas ? { ...datos, areas } : datos;
}

/** Devuelve el mismo objeto si no hay nada que completar. */
export function prellenarActaDesdeFormulario(
  acta: ActaServicioDrtBorrador,
  formulario: Partial<DatosFormularioGeneral> | null | undefined,
): ActaServicioDrtBorrador {
  if (!formulario) return acta;
  const cambios: Partial<ActaServicioDrtBorrador> = {};
  if (vacio(acta.fecha) && !vacio(formulario.fecha)) cambios.fecha = formulario.fecha;
  if (vacio(acta.horaInicio) && !vacio(formulario.horaInicio)) cambios.horaInicio = formulario.horaInicio;
  const base = Object.keys(cambios).length > 0 ? { ...acta, ...cambios } : acta;
  if (acta.cerradaEnRevision) return base;
  return prellenarAreaTratada(base, { areaTratada: formulario.areas, sedeNombre: formulario.proyectoNombre });
}

/**
 * Refleja los datos compartidos del formulario general (Paso 1, Diagnóstico, Fotos y Conformidad)
 * sobre el acta DRT para que el técnico nunca llene dos veces los mismos campos en el flujo unificado.
 */
export function sincronizarActaConFormulario(
  acta: ActaServicioDrtBorrador,
  formulario: FormularioCampo,
  tecnico?: { nombre?: string; cargo?: string },
): ActaServicioDrtBorrador {
  const diagnosticoCombinado = [
    formulario.hallazgosDetalle?.trim(),
    formulario.observacionesLibre?.trim(),
  ]
    .filter((s): s is string => Boolean(s))
    .join(' | ');

  const tieneFirmaArchivo = Boolean(
    acta.firmas.firmaArchivoId && acta.firmas.firmaRutaLocalRelativa,
  );
  const sinFirma = formulario.responsableNoDisponible || !formulario.firma;
  const direccionReal = formulario.sedeDireccion?.trim();
  const areas = formulario.areas?.trim();
  const { firmadoEn: _firmadoPrevio, ...firmasPrevias } = acta.firmas;
  const { areas: _areasPrevias, ...actaBase } = ceboVisitaEnActa(acta, formulario.drtLocal?.ceboVisita);

  return {
    ...actaBase,
    servicioId: formulario.servicioId || acta.servicioId,
    clienteRazonSocial: formulario.clienteRazon || acta.clienteRazonSocial,
    // La dirección real de la sede manda; un acta vieja que guardó el nombre de la sede se corrige.
    sedeDireccion: direccionReal || (!vacio(acta.sedeDireccion) ? acta.sedeDireccion : formulario.proyectoNombre),
    ...(areas ? { areas } : {}),
    // El formulario manda, también cuando el técnico borró el texto; el acta solo si el borrador no tenía el campo.
    observacionesCliente: formulario.observacionesCliente?.trim() ?? acta.observacionesCliente,
    fecha: formulario.fecha || acta.fecha,
    horaInicio: formulario.horaInicio || acta.horaInicio,
    horaTermino: formulario.horaFin || acta.horaTermino,
    fotos: formulario.fotos ?? [],
    resultadosRecomendaciones:
      formulario.hallazgosDetalle === undefined && formulario.observacionesLibre === undefined
        ? acta.resultadosRecomendaciones
        : diagnosticoCombinado,
    firmas: {
      ...firmasPrevias,
      ...(!sinFirma && formulario.firmaClienteEn ? { firmadoEn: formulario.firmaClienteEn } : {}),
      personalResponsableNombre:
        acta.firmas.personalResponsableNombre?.trim() ||
        tecnico?.nombre?.trim() ||
        formulario.personal[0]?.trim() ||
        'Técnico Operador',
      personalResponsableCargo:
        acta.firmas.personalResponsableCargo?.trim() ||
        tecnico?.cargo?.trim() ||
        'Técnico Operador',
      clienteConformidadNombre: formulario.responsableNoDisponible
        ? formulario.firmanteNombre ||
          acta.firmas.clienteConformidadNombre ||
          'Responsable No Disponible'
        : formulario.firmanteNombre,
      clienteConformidadCargo: formulario.responsableNoDisponible
        ? formulario.firmanteCargo || acta.firmas.clienteConformidadCargo || 'N/A'
        : formulario.firmanteCargo,
      fecha: formulario.fecha || acta.firmas.fecha,
      responsableNoDisponible: formulario.responsableNoDisponible,
      ...(sinFirma
        ? {
            firmaDigitalBase64: undefined,
            firmaArchivoId: undefined,
            firmaRutaLocalRelativa: undefined,
          }
        : tieneFirmaArchivo
          ? {
              firmaDigitalBase64: undefined,
            }
          : {
              firmaDigitalBase64: formulario.firma ?? undefined,
            }),
    },
  };
}

/** Gramos de cebo puestos o repuestos en la visita, en todas las estaciones de cebo (cualquier lote). */
function gramosCeboDeLaVisita(acta: Pick<ActaServicioDrtBorrador, 'planillaEstaciones' | 'primeraVisita'>): number {
  return acta.planillaEstaciones.reduce((total, est) => {
    if (est.retirada || esTrampa(est) || est.tipoCebo === 'NINGUNO') return total;
    const cantidad = (est.esInstalacion ?? acta.primeraVisita)
      ? est.cantidadGramos
      : est.cantidadReposicion ?? est.repuestoGramos ?? est.consumoGramos;
    return total + (cantidad ?? 0);
  }, 0);
}

/**
 * D2b: en DRT, una visita sin reposición de cebo y sin otro insumo aplicado propone «Sin aplicación en esta visita»;
 * con reposición deja de proponerse. Lo que el técnico eligió a mano no se cambia. Devuelve el mismo objeto si no cambia.
 */
export function proponerSinAplicacionDrt<F extends FormularioConInsumoCebo>(
  formulario: F,
  acta: Pick<ActaServicioDrtBorrador, 'planillaEstaciones' | 'primeraVisita'>,
): F {
  if (formulario.tipoServicio !== 'DRT' || formulario.drtLocal?.sinAplicacionManual) return formulario;
  const propuesta = gramosCeboDeLaVisita(acta) === 0 && !formulario.insumos.some((i) => i.aplicado);
  if (Boolean(formulario.sinAplicacion) === propuesta) return formulario;
  return { ...formulario, sinAplicacion: propuesta };
}
