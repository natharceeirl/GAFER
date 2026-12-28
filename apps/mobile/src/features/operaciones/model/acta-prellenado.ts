/**
 * Datos que el acta DRT reutiliza del formulario general del mismo servicio, para no pedirlos dos veces.
 * Nunca pisa lo que el técnico ya puso en el acta: solo llena lo que está vacío.
 */
import type { ActaServicioDrtBorrador } from '@gafer/contracts';
import type { FormularioCampo, InsumoAplicado } from './formulario-campo';
import { CEBO_VISITA_VACIO, ceboVisitaDesdeInsumos, ceboVisitaEnActa, normalizarDrtLocal, type DrtLocal } from './drt-visita';
import { esTrampa } from './estaciones-drt';
import { buscarLoteInventario } from './lotes-inventario';

export type DatosFormularioGeneral = Pick<FormularioCampo, 'fecha' | 'horaInicio' | 'areas' | 'proyectoNombre'>;

function vacio(texto: string | undefined | null): boolean {
  return texto === undefined || texto === null || texto.trim() === '';
}

const CAMPOS_INSUMO_CEBO = ['aplicado', 'lote', 'vencimiento', 'cantidad', 'unidad'] as const;
type CampoInsumoCebo = (typeof CAMPOS_INSUMO_CEBO)[number];

/** Las correcciones se guardan en el borrador local DRT, que se excluye del cierre. */
export type FormularioConInsumoCebo = FormularioCampo & {
  drtLocal?: DrtLocal & { insumoCebo?: { id: string; manuales: CampoInsumoCebo[] } };
};

function camposManualesPrevios(insumo: InsumoAplicado): CampoInsumoCebo[] {
  // Los borradores anteriores guardaban directamente lo que el técnico declaró.
  const campos: CampoInsumoCebo[] = [];
  if (!vacio(insumo.lote)) campos.push('lote');
  if (!vacio(insumo.vencimiento)) campos.push('vencimiento');
  if (!vacio(insumo.cantidad)) campos.push('cantidad', 'unidad');
  if (insumo.aplicado || campos.length > 0) campos.push('aplicado');
  return campos;
}

/** Refleja el lote principal y los gramos aplicados sin sobrescribir correcciones del técnico. */
export function propagarCeboAlInsumo(
  formulario: FormularioConInsumoCebo,
  acta: Pick<ActaServicioDrtBorrador, 'planillaEstaciones' | 'primeraVisita'>,
): FormularioConInsumoCebo {
  if (formulario.tipoServicio !== 'DRT' || !formulario.drtLocal) return formulario;
  const { planillaEstaciones, primeraVisita } = acta;
  const { ceboVisita } = normalizarDrtLocal(formulario.drtLocal, planillaEstaciones);
  const anterior = formulario.drtLocal.insumoCebo;
  const principio = ceboVisita.componenteActivo?.trim().toLowerCase();
  const insumo = formulario.insumos.find((i) => i.insumoId === anterior?.id)
    ?? formulario.insumos.find((i) => principio && i.principioActivo?.trim().toLowerCase() === principio)
    ?? formulario.insumos.find((i) => /rodenticida/i.test(i.nombreComercial ?? '')
      || ceboVisitaDesdeInsumos([i]) !== CEBO_VISITA_VACIO);
  if (!insumo) return formulario;

  const lote = ceboVisita.lote.trim();
  const vencimiento = ceboVisita.vencimiento ?? '';
  const gramos = ceboVisita.tipoCebo === 'NINGUNO' ? 0 : planillaEstaciones.reduce((total, est) => {
    if (est.retirada || esTrampa(est) || est.tipoCebo === 'NINGUNO') return total;
    // Este insumo tiene un solo lote. Los otros lotes conservan su propio registro en el acta.
    if ((est.lote?.trim() && est.lote.trim() !== lote) || (est.vencimiento && est.vencimiento !== vencimiento)) return total;
    const cantidad = (est.esInstalacion ?? primeraVisita)
      ? est.cantidadGramos
      : est.cantidadReposicion ?? est.repuestoGramos ?? est.consumoGramos;
    return total + (cantidad ?? 0);
  }, 0);

  const vinculacion = anterior?.id === insumo.insumoId
    ? anterior
    : { id: insumo.insumoId, manuales: camposManualesPrevios(insumo) };
  const automaticos: Pick<InsumoAplicado, CampoInsumoCebo> = {
    // Sin reposición no hay producto aplicado (D2b): se propone «Sin aplicación en esta visita».
    aplicado: ceboVisita.tipoCebo !== 'NINGUNO' && Boolean(lote && vencimiento) && gramos > 0,
    lote,
    vencimiento,
    ...cantidadEnUnidadDelInsumo(gramos, insumo, ceboVisita.tipoCebo),
  };
  const cambios = CAMPOS_INSUMO_CEBO.filter((campo) =>
    !vinculacion.manuales.includes(campo) && insumo[campo] !== automaticos[campo],
  );
  const zonas = automaticos.aplicado && vacio(insumo.zonas) ? formulario.areas?.trim() : undefined;
  const hayCambiosInsumo = cambios.length > 0 || Boolean(zonas);
  if (!hayCambiosInsumo && vinculacion === anterior) return formulario;
  const actualizado = {
    ...insumo,
    ...Object.fromEntries(cambios.map((campo) => [campo, automaticos[campo]])),
    ...(zonas ? { zonas } : {}),
  };
  return {
    ...formulario,
    insumos: hayCambiosInsumo ? formulario.insumos.map((i) => i === insumo ? actualizado : i) : formulario.insumos,
    drtLocal: { ...formulario.drtLocal, insumoCebo: vinculacion },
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
function cantidadEnUnidadDelInsumo(
  gramos: number,
  insumo: InsumoAplicado,
  tipoCebo: string | undefined,
): Pick<InsumoAplicado, 'cantidad' | 'unidad'> {
  if (!(gramos > 0)) return { cantidad: '', unidad: insumo.unidad };
  const unidad = insumo.unidad?.trim().toLowerCase();
  if (insumo.unidadFija && unidad && UNIDADES_DE_CONTEO.has(unidad)) {
    const porUnidad = gramosPorUnidadCebo(tipoCebo, insumo);
    const unidades = porUnidad && porUnidad > 0 ? Math.round((gramos / porUnidad) * 1000) / 1000 : undefined;
    return { cantidad: unidades ? String(unidades) : '', unidad: insumo.unidad };
  }
  return { cantidad: String(Number(gramos.toPrecision(12))), unidad: 'g' };
}

export interface LoteSugeridoInsumo {
  lote: string;
  vencimiento?: string;
  cantidadDisponible?: number;
  unidadMedida?: string;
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

  const inventario = formulario.insumos.find((insumo) => insumo.insumoId === id)?.lotesDisponibles ?? [];
  for (const { lote, fechaVencimiento, cantidadDisponible, unidadMedida } of inventario) {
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
    if (lotes.length === 1) {
      const { lote, vencimiento } = lotes[0];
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
    observacionesCliente: formulario.observacionesCliente?.trim() || acta.observacionesCliente,
    fecha: formulario.fecha || acta.fecha,
    horaInicio: formulario.horaInicio || acta.horaInicio,
    horaTermino: formulario.horaFin || acta.horaTermino,
    fotos: formulario.fotos ?? [],
    resultadosRecomendaciones: diagnosticoCombinado || acta.resultadosRecomendaciones,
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
