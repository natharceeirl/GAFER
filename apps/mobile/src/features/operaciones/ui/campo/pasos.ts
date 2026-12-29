import type { Faltante } from '../../model/acta-faltantes';
import type { BloqueCierre } from '../../model/formulario-campo';
import { textoEstadoPaso, type EstadoPaso, type ResumenPaso } from '../pasos/tipos';

export type ClavePasoCampo =
  | 'personal'
  | 'drt_estaciones'
  | 'insumos'
  | 'diagnostico'
  | 'fotos'
  | 'conformidad';

export interface PasoCampo {
  numero: number;
  clave: ClavePasoCampo;
  titulo: string;
}

type ItemPaso = { clave: ClavePasoCampo; titulo: string };

/** Bloques de cierre que se corrigen en cada paso. */
export function bloquesDelPaso(clave: ClavePasoCampo): readonly BloqueCierre[] {
  switch (clave) {
    case 'diagnostico':
      return ['diagnostico', 'condiciones'];
    case 'insumos':
      return ['insumos', 'equipos', 'metodos', 'detalle'];
    case 'fotos':
    case 'drt_estaciones':
      return [];
    default:
      return [clave];
  }
}

/** Mapea un faltante del acta DRT a la clave del paso unificado donde se corrige. */
export function clavePasoDeFaltanteDrt(f: Faltante): ClavePasoCampo | null {
  if (f.campo === 'horaTermino') return 'conformidad';
  switch (f.seccion) {
    case 1:
    case 2: // La Actividad se elige en Datos del servicio.
      return 'personal';
    case 3:
      return f.campo === 'tipoCebo' ? 'personal' : 'diagnostico';
    case 4:
    case 5:
    case 6:
      return 'diagnostico';
    case 7:
      return 'conformidad';
    case 8:
      return 'drt_estaciones';
    default:
      if (f.campo === 'fotos' || f.campo.startsWith('fotos.')) return 'fotos';
      return null;
  }
}

/** `_requiereCertificado` ya no agrega pasos (requisito 19); se mantiene para no cambiar a quien llama. */
export function pasosCampo(_requiereCertificado: boolean, esDrt = false): PasoCampo[] {
  const lista: ItemPaso[] = [{ clave: 'personal', titulo: esDrt ? 'Datos y cebo' : 'Datos del servicio' }];
  if (esDrt) lista.push({ clave: 'drt_estaciones', titulo: 'Estaciones' });
  lista.push(
    { clave: 'insumos', titulo: 'Insumos, equipos y método' },
    { clave: 'diagnostico', titulo: esDrt ? 'Resultados y diagnóstico' : 'Diagnóstico y hallazgos' },
    { clave: 'fotos', titulo: 'Fotos de evidencia' },
    { clave: 'conformidad', titulo: 'Conformidad y firma' },
  );
  return lista.map((item, idx) => ({ numero: idx + 1, ...item }));
}

export function pasoDeBloque(pasos: readonly PasoCampo[], clave: ClavePasoCampo | BloqueCierre): number | null {
  return pasos.find((p) => p.clave === clave || bloquesDelPaso(p.clave).some((bloque) => bloque === clave))?.numero ?? null;
}

function claveActual(clave: string | undefined): string | undefined {
  switch (clave) {
    case 'drt_cebo_visita':
      return 'personal';
    case 'equipos':
    case 'metodos':
    case 'detalle':
      return 'insumos';
    case 'drt_resultados':
      return 'diagnostico';
    default:
      return clave;
  }
}

/**
 * Paso en que se reabre un borrador: el de la clave guardada si existe (la numeración cambia, p. ej., cuando el
 * servicio pide certificado); si no, el número guardado dentro del rango; sin datos, el paso 1.
 */
export function numeroPasoGuardado(
  pasos: readonly PasoCampo[],
  clave: string | undefined,
  numero: number | undefined,
): number {
  const porClave = pasos.find((p) => p.clave === claveActual(clave))?.numero;
  if (porClave !== undefined) return porClave;
  return Math.min(pasos.length, Math.max(1, numero ?? 1));
}

/**
 * Pasos que ya figuran revisados al abrir un borrador: el 1, el paso en que se reabre y los que el técnico ya abrió
 * (guardados por su nombre). Un borrador de la versión anterior no tiene la lista: se dan por revisados los pasos hasta
 * el último abierto, que es por donde avanzó.
 */
export function pasosVisitadosIniciales(
  pasos: readonly PasoCampo[],
  clavesVisitadas: readonly string[] | undefined,
  pasoInicial: number,
): Record<number, boolean> {
  const visitados: Record<number, boolean> = { 1: true, [pasoInicial]: true };
  if (clavesVisitadas === undefined) {
    for (let n = 1; n <= pasoInicial; n += 1) visitados[n] = true;
    return visitados;
  }
  for (const clave of clavesVisitadas) {
    const numero = pasos.find((p) => p.clave === claveActual(clave))?.numero;
    if (numero !== undefined) visitados[numero] = true;
  }
  return visitados;
}

function errorDelPaso(clave: ClavePasoCampo, errores: Partial<Record<BloqueCierre, string>>): number {
  return bloquesDelPaso(clave).filter((b) => Boolean(errores[b])).length;
}

/** Primer paso (en el orden del formulario) que tiene un error de cierre (general o DRT). */
export function primerPasoConError(
  pasos: readonly PasoCampo[],
  errores: Partial<Record<BloqueCierre, string>>,
  faltantesDrt: readonly Faltante[] = [],
): PasoCampo | null {
  const clavesConFaltanteDrt = new Set<ClavePasoCampo>();
  for (const f of faltantesDrt) {
    const clave = clavePasoDeFaltanteDrt(f);
    if (clave) clavesConFaltanteDrt.add(clave);
  }
  return (
    pasos.find((p) => errorDelPaso(p.clave, errores) > 0 || clavesConFaltanteDrt.has(p.clave)) ?? null
  );
}

/**
 * Estado de cada paso para la lista y la barra de progreso.
 * Un paso no abierto todavía (antes de intentar finalizar) figura "Sin revisar";
 * al abrirlo o tras intentar finalizar muestra "Completo" o "Falta N dato(s)".
 */
export function resumirPasosCampo(
  pasos: readonly PasoCampo[],
  errores: Partial<Record<BloqueCierre, string>>,
  visitados: Readonly<Record<number, boolean>>,
  intentoFinalizar: boolean,
  faltantesDrt: readonly Faltante[] = [],
): ResumenPaso[] {
  const cuentaDrt = new Map<ClavePasoCampo, number>();
  for (const f of faltantesDrt) {
    const clave = clavePasoDeFaltanteDrt(f);
    if (clave) cuentaDrt.set(clave, (cuentaDrt.get(clave) ?? 0) + 1);
  }

  return pasos.map((p) => {
    const errCampo = errorDelPaso(p.clave, errores);
    const errDrt = cuentaDrt.get(p.clave) ?? 0;
    const faltan =
      p.clave === 'conformidad' ? Math.max(errCampo, errDrt) : errCampo + errDrt;
    const visto = !!visitados[p.numero] || intentoFinalizar;
    const estado: EstadoPaso = !visto ? 'sinRevisar' : faltan > 0 ? 'faltan' : 'completo';
    return {
      numero: p.numero,
      titulo: p.titulo,
      estado,
      faltan,
      texto: textoEstadoPaso(estado, faltan),
    };
  });
}
