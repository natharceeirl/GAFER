/**
 * Qué le falta al acta DRT para poder finalizarla (GAF-117), dicho en lenguaje normal y con la sección donde está
 * cada campo. Reúne tres fuentes que antes se mostraban como una lista de códigos: el esquema del acta, la firma
 * del cliente y la planilla por estación.
 */
import { ActaServicioDrtSchema, type ActaServicioDrtBorrador } from '@gafer/contracts';
import { validarEstacionesPlanilla } from './estaciones-drt';

export interface Faltante {
  /** Ruta del campo ("actividad", "firmas.clienteConformidadNombre") o "estacion.<n>" para la planilla. */
  campo: string;
  /** Sección del acta (1 a 8) donde se corrige; null si no pertenece a ninguna. */
  seccion: number | null;
  /** Nombre del campo como lo ve el técnico. */
  etiqueta: string;
  /** Qué hacer: "Falta elegir una opción", "La hora de término debe ser posterior…". */
  mensaje: string;
}

export const NOMBRE_SECCION: Record<number, string> = {
  1: 'Datos generales',
  2: 'Actividad',
  3: 'Cebos',
  4: 'Trampas',
  5: 'Roedores',
  6: 'Resultados',
  7: 'Firmas',
  8: 'Estaciones',
};

const ETIQUETAS: Record<string, { seccion: number | null; etiqueta: string; eleccion?: boolean }> = {
  clienteRazonSocial: { seccion: 1, etiqueta: 'Cliente / razón social' },
  sedeDireccion: { seccion: 1, etiqueta: 'Dirección o sede' },
  fecha: { seccion: 1, etiqueta: 'Fecha del servicio' },
  horaInicio: { seccion: 1, etiqueta: 'Hora de inicio' },
  horaTermino: { seccion: 1, etiqueta: 'Hora de término' },
  areaTratadaM2: { seccion: 1, etiqueta: 'Área tratada (m²)' },
  actividad: { seccion: 2, etiqueta: 'Actividad realizada', eleccion: true },
  tipoCebo: { seccion: 3, etiqueta: 'Formulación del cebo', eleccion: true },
  cebosInstalados: { seccion: 3, etiqueta: 'Cebos instalados' },
  cebosConsumidos: { seccion: 3, etiqueta: 'Cebos consumidos' },
  cebosRepuestos: { seccion: 3, etiqueta: 'Cebos repuestos' },
  tipoTrampa: { seccion: 4, etiqueta: 'Tipo de trampa', eleccion: true },
  trampasInstaladas: { seccion: 4, etiqueta: 'Trampas instaladas' },
  trampasActivadas: { seccion: 4, etiqueta: 'Trampas activadas' },
  roedoresDetectados: { seccion: 5, etiqueta: 'Especies de roedores' },
  resultadosRecomendaciones: { seccion: 6, etiqueta: 'Resultados y recomendaciones' },
  observacionesCliente: { seccion: 6, etiqueta: 'Observaciones del cliente' },
  'firmas.clienteConformidadNombre': { seccion: 7, etiqueta: 'Nombre del contacto del cliente' },
  'firmas.clienteConformidadCargo': { seccion: 7, etiqueta: 'Cargo del contacto del cliente' },
  'firmas.firma': { seccion: 7, etiqueta: 'Firma del cliente' },
  'firmas.personalResponsableNombre': { seccion: 7, etiqueta: 'Personal responsable de GAFER' },
  planillaEstaciones: { seccion: 8, etiqueta: 'Planilla de estaciones' },
  fotos: { seccion: null, etiqueta: 'Fotos de evidencia' },
};

function describirCampo(ruta: string): { seccion: number | null; etiqueta: string; eleccion?: boolean } {
  const exacto = ETIQUETAS[ruta];
  if (exacto) return exacto;
  if (ruta.startsWith('firmas.')) return { seccion: 7, etiqueta: 'Firmas y conformidad' };
  if (ruta.startsWith('planillaEstaciones')) return { seccion: 8, etiqueta: 'Planilla de estaciones' };
  if (ruta.startsWith('fotos.')) return { seccion: null, etiqueta: 'Fotos de evidencia' };
  return { seccion: null, etiqueta: 'Un dato del acta' };
}

interface IncidenciaZod {
  path: (string | number)[];
  message: string;
  code: string;
}

function valorEnRuta(acta: unknown, path: (string | number)[]): unknown {
  let actual: unknown = acta;
  for (const clave of path) {
    if (actual === null || typeof actual !== 'object') return undefined;
    actual = (actual as Record<string | number, unknown>)[clave];
  }
  return actual;
}

function mensajeClaro(i: IncidenciaZod, eleccion?: boolean, valor?: unknown): string {
  // Hora y fecha: se evita el jargon de formato; el usuario las elige con el selector.
  const esHora = /HH:mm/.test(i.message);
  const esFecha = /AAAA-MM-DD|YYYY-MM-DD/.test(i.message);
  if (esHora || esFecha) {
    const vacio = valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '');
    if (vacio) return 'Falta completar';
    return esHora ? 'Elija la hora con el selector' : 'Elija la fecha con el selector';
  }
  if (/Decisión C15/i.test(i.message)) {
    return 'La foto supera 1 MB. Elimínela o tome una más liviana';
  }
  // Un campo que nunca se llenó llega de zod como "Required" o "Invalid input": se dice qué hacer.
  if (i.code === 'invalid_enum_value' || i.code === 'invalid_type' || /^required$/i.test(i.message)) {
    return eleccion ? 'Falta elegir una opción' : 'Falta completar';
  }
  if (i.code === 'too_small') return 'Falta completar';
  return i.message;
}

export function calcularFaltantes(acta: ActaServicioDrtBorrador): Faltante[] {
  const faltantes: Faltante[] = [];
  const vistos = new Set<string>();
  const agregar = (f: Faltante) => {
    const clave = `${f.campo}|${f.mensaje}`;
    if (vistos.has(clave)) return;
    vistos.add(clave);
    faltantes.push(f);
  };

  const parseo = ActaServicioDrtSchema.safeParse(acta);
  if (!parseo.success) {
    for (const incidencia of parseo.error.issues as IncidenciaZod[]) {
      const ruta = incidencia.path.join('.');
      // Los fallos dentro de la planilla se explican abajo, estación por estación.
      if (ruta.startsWith('planillaEstaciones.')) continue;
      const info = describirCampo(ruta);
      agregar({ campo: ruta, seccion: info.seccion, etiqueta: info.etiqueta, mensaje: mensajeClaro(incidencia, info.eleccion, valorEnRuta(acta, incidencia.path)) });
    }
  }

  // Conformidad del cliente: nombre, cargo y firma, salvo que el responsable no estuviera.
  const f = acta.firmas;
  if (f && !f.responsableNoDisponible) {
    if (!f.clienteConformidadNombre?.trim()) {
      agregar({ campo: 'firmas.clienteConformidadNombre', seccion: 7, etiqueta: ETIQUETAS['firmas.clienteConformidadNombre'].etiqueta, mensaje: 'Falta completar' });
    }
    if (!f.clienteConformidadCargo?.trim()) {
      agregar({ campo: 'firmas.clienteConformidadCargo', seccion: 7, etiqueta: ETIQUETAS['firmas.clienteConformidadCargo'].etiqueta, mensaje: 'Falta completar' });
    }
    const tieneFirma = Boolean((f.firmaArchivoId && f.firmaRutaLocalRelativa) || f.firmaDigitalBase64);
    if (!tieneFirma) {
      agregar({ campo: 'firmas.firma', seccion: 7, etiqueta: ETIQUETAS['firmas.firma'].etiqueta, mensaje: 'Falta la firma en pantalla o marcar "Responsable no disponible"' });
    }
  }

  // Planilla por estación: cada mensaje de la validación técnica empieza con "Estación #N: ".
  const estaciones = validarEstacionesPlanilla(acta.planillaEstaciones ?? [], !!acta.primeraVisita);
  for (const texto of estaciones.errores) {
    const m = /^Estación #(\d+):\s*(.*)$/.exec(texto);
    if (m) {
      agregar({ campo: `estacion.${m[1]}`, seccion: 8, etiqueta: `Estación #${m[1]}`, mensaje: m[2] });
    } else {
      agregar({ campo: 'planillaEstaciones', seccion: 8, etiqueta: 'Planilla de estaciones', mensaje: texto });
    }
  }

  return faltantes;
}

/** Cuántos faltantes tiene cada sección (solo las que tienen alguno). */
export function contarPorSeccion(faltantes: Faltante[]): Record<number, number> {
  const cuenta: Record<number, number> = {};
  for (const f of faltantes) {
    if (f.seccion !== null) cuenta[f.seccion] = (cuenta[f.seccion] ?? 0) + 1;
  }
  return cuenta;
}

export function faltantesDeCampo(faltantes: Faltante[], campo: string): Faltante[] {
  return faltantes.filter((f) => f.campo === campo);
}
