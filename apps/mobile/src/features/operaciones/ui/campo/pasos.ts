/**
 * Pasos del formulario general de campo. Mantiene el orden actual de las secciones,
 * inserta los 5 pasos específicos de DRT (Actividad, Cebos, Trampas, Especies, Estaciones)
 * entre Diagnóstico y Fotos cuando el servicio es DRT, y agrega Certificado solo si aplica.
 */
import type { Faltante } from '../../model/acta-faltantes';
import type { BloqueCierre } from '../../model/formulario-campo';
import { textoEstadoPaso, type EstadoPaso, type ResumenPaso } from '../pasos/tipos';

export type ClavePasoDrt =
  | 'drt_actividad'
  | 'drt_cebos'
  | 'drt_trampas'
  | 'drt_especies'
  | 'drt_estaciones';

export type ClavePasoCampo = BloqueCierre | 'fotos' | ClavePasoDrt;

export interface PasoCampo {
  numero: number;
  clave: ClavePasoCampo;
  titulo: string;
}

const PASOS_ANTES_DRT: readonly { clave: ClavePasoCampo; titulo: string }[] = [
  { clave: 'personal', titulo: 'Datos del servicio' },
  { clave: 'equipos', titulo: 'Herramientas y equipos' },
  { clave: 'insumos', titulo: 'Insumos y dosis' },
  { clave: 'metodos', titulo: 'Métodos de aplicación' },
  { clave: 'condiciones', titulo: 'Condiciones ambientales' },
  { clave: 'diagnostico', titulo: 'Diagnóstico y hallazgos' },
];

const PASOS_DRT: readonly { clave: ClavePasoDrt; titulo: string }[] = [
  { clave: 'drt_actividad', titulo: 'Actividad' },
  { clave: 'drt_cebos', titulo: 'Cebos' },
  { clave: 'drt_trampas', titulo: 'Trampas' },
  { clave: 'drt_especies', titulo: 'Especies' },
  { clave: 'drt_estaciones', titulo: 'Estaciones' },
];

const PASOS_DESPUES_DRT: readonly { clave: ClavePasoCampo; titulo: string }[] = [
  { clave: 'fotos', titulo: 'Fotos de evidencia' },
  { clave: 'conformidad', titulo: 'Conformidad y firma' },
];

const BLOQUES_CIERRE_SET: ReadonlySet<string> = new Set<BloqueCierre>([
  'personal',
  'equipos',
  'insumos',
  'metodos',
  'condiciones',
  'diagnostico',
  'conformidad',
  'certificado',
]);

function esBloqueCierre(clave: ClavePasoCampo): clave is BloqueCierre {
  return BLOQUES_CIERRE_SET.has(clave);
}

/** Mapea un faltante del acta DRT a la clave del paso unificado donde se corrige. */
export function clavePasoDeFaltanteDrt(f: Faltante): ClavePasoCampo | null {
  switch (f.seccion) {
    case 1:
      return 'personal';
    case 2:
      return 'drt_actividad';
    case 3:
      return 'drt_cebos';
    case 4:
      return 'drt_trampas';
    case 5:
      return 'drt_especies';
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

export function pasosCampo(requiereCertificado: boolean, esDrt = false): PasoCampo[] {
  const lista: { clave: ClavePasoCampo; titulo: string }[] = [
    ...PASOS_ANTES_DRT,
    ...(esDrt ? PASOS_DRT : []),
    ...PASOS_DESPUES_DRT,
    ...(requiereCertificado ? [{ clave: 'certificado' as const, titulo: 'Certificado' }] : []),
  ];
  return lista.map((item, idx) => ({ numero: idx + 1, ...item }));
}

export function pasoDeBloque(pasos: readonly PasoCampo[], clave: ClavePasoCampo): number | null {
  return pasos.find((p) => p.clave === clave)?.numero ?? null;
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
    pasos.find(
      (p) =>
        (esBloqueCierre(p.clave) && Boolean(errores[p.clave])) ||
        clavesConFaltanteDrt.has(p.clave),
    ) ?? null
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
    const errCampo = esBloqueCierre(p.clave) && errores[p.clave] ? 1 : 0;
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
