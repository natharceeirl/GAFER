/**
 * Datos que el acta DRT reutiliza del formulario general del mismo servicio, para no pedirlos dos veces.
 * Nunca pisa lo que el técnico ya puso en el acta: solo llena lo que está vacío.
 */
import type { ActaServicioDrtBorrador } from '@gafer/contracts';
import type { FormularioCampo } from './formulario-campo';
import { ceboVisitaEnActa } from './drt-visita';

export type DatosFormularioGeneral = Pick<FormularioCampo, 'fecha' | 'horaInicio' | 'areas' | 'proyectoNombre'>;

function vacio(texto: string | undefined | null): boolean {
  return texto === undefined || texto === null || texto.trim() === '';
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
