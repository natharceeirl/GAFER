/**
 * Pasos del formulario general de campo. Mantiene el orden actual de las secciones
 * y agrega el paso de Certificado solo cuando el servicio lo requiere.
 */
import type { BloqueCierre } from '../../model/formulario-campo';
import { textoEstadoPaso, type EstadoPaso, type ResumenPaso } from '../pasos/tipos';

export type ClavePasoCampo = BloqueCierre | 'fotos';

export interface PasoCampo {
  numero: number;
  clave: ClavePasoCampo;
  titulo: string;
}

const PASOS_BASE: readonly { clave: ClavePasoCampo; titulo: string }[] = [
  { clave: 'personal', titulo: 'Datos del servicio' },
  { clave: 'equipos', titulo: 'Herramientas y equipos' },
  { clave: 'insumos', titulo: 'Insumos y dosis' },
  { clave: 'metodos', titulo: 'Métodos de aplicación' },
  { clave: 'condiciones', titulo: 'Condiciones ambientales' },
  { clave: 'diagnostico', titulo: 'Diagnóstico y hallazgos' },
  { clave: 'fotos', titulo: 'Fotos de evidencia' },
  { clave: 'conformidad', titulo: 'Conformidad y firma' },
];

export function pasosCampo(requiereCertificado: boolean): PasoCampo[] {
  const lista = requiereCertificado
    ? [...PASOS_BASE, { clave: 'certificado' as const, titulo: 'Certificado' }]
    : [...PASOS_BASE];
  return lista.map((item, idx) => ({ numero: idx + 1, ...item }));
}

export function pasoDeBloque(pasos: readonly PasoCampo[], clave: ClavePasoCampo): number | null {
  return pasos.find((p) => p.clave === clave)?.numero ?? null;
}

/** Primer paso (en el orden del formulario) que tiene un error de cierre. */
export function primerPasoConError(
  pasos: readonly PasoCampo[],
  errores: Partial<Record<BloqueCierre, string>>,
): PasoCampo | null {
  return pasos.find((p) => p.clave !== 'fotos' && Boolean(errores[p.clave])) ?? null;
}

/**
 * Estado de cada paso para la lista y la barra de progreso.
 * Un paso no abierto todavía (antes de intentar finalizar) figura "Sin revisar";
 * al abrirlo o tras intentar finalizar muestra "Completo" o "Falta 1 dato".
 */
export function resumirPasosCampo(
  pasos: readonly PasoCampo[],
  errores: Partial<Record<BloqueCierre, string>>,
  visitados: Readonly<Record<number, boolean>>,
  intentoFinalizar: boolean,
): ResumenPaso[] {
  return pasos.map((p) => {
    const faltan = p.clave !== 'fotos' && errores[p.clave] ? 1 : 0;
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
