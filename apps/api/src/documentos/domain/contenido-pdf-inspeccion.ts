/**
 * Contenido del PDF que sale de la inspección vinculada al documento (GAF-107, GAF-108).
 * El PDF refleja lo congelado al cierre (`snapshot_catalogos`) y lo registrado en campo; nunca el catálogo actual,
 * para que renombrar un insumo después del cierre no cambie un informe ya emitido.
 */
import type { AnexoInsumoPdf, InsumoPdf, PersonalPdf, TipoAnexoInsumo } from './ports/pdf.ports';

type Registro = Record<string, unknown>;

/** Ficha de seguridad del catálogo, solo para snapshots cerrados antes de que se congelara (GAF-107). */
export interface FichaSeguridadInsumo {
  categoriaToxicologica: string | null;
  antidoto: string | null;
  periodoReingreso: string | null;
}

const CAMPOS_FICHA = ['categoriaToxicologica', 'antidoto', 'periodoReingreso'] as const;

function esRegistro(valor: unknown): valor is Registro {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function lista(valor: unknown): Registro[] {
  return Array.isArray(valor) ? valor.filter(esRegistro) : [];
}

function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null;
}

function cantidadDe(insumo: Registro): string | null {
  const cantidad = insumo.cantidadUtilizada;
  if (typeof cantidad !== 'number' || !Number.isFinite(cantidad)) return null;
  const unidad = texto(insumo.unidad) ?? texto(insumo.unidadMedida);
  return unidad ? `${cantidad} ${unidad}` : String(cantidad);
}

/** Insumos aplicados en la inspección, uno por consumo registrado. */
export function insumosDesdeSnapshot(snapshot: Registro, fichasCatalogo?: ReadonlyMap<string, FichaSeguridadInsumo>): InsumoPdf[] {
  return lista(snapshot.insumos).map((insumo) => {
    const fichaCatalogo = typeof insumo.insumoId === 'string' ? fichasCatalogo?.get(insumo.insumoId) : undefined;
    const ficha = Object.fromEntries(
      CAMPOS_FICHA.map((campo) => [campo, campo in insumo ? texto(insumo[campo]) : (fichaCatalogo?.[campo] ?? null)]),
    ) as unknown as FichaSeguridadInsumo;
    return {
      producto: texto(insumo.nombreHistorico) ?? '',
      principioActivo: texto(insumo.principioActivo) ?? '',
      registroDigesa: texto(insumo.registroDigesa) ?? '',
      concentracion: texto(insumo.concentracion) ?? '',
      presentacion: texto(insumo.presentacion) ?? '',
      ...ficha,
      lote: texto(insumo.lote),
      vencimiento: texto(insumo.vencimiento),
      cantidad: cantidadDe(insumo),
      zonas: texto(insumo.zonas),
    };
  });
}

/** Ids de insumos congelados sin ficha de seguridad (snapshots anteriores a GAF-107). */
export function insumosSinFichaCongelada(snapshot: Registro): string[] {
  return lista(snapshot.insumos)
    .filter((insumo) => CAMPOS_FICHA.some((campo) => !(campo in insumo)))
    .map((insumo) => insumo.insumoId)
    .filter((id): id is string => typeof id === 'string');
}

/** Campo del snapshot donde se congela la clave de cada tipo de anexo (GAF-50). */
const CAMPOS_ANEXO: Record<TipoAnexoInsumo, string> = {
  FICHA_TECNICA: 'fichaTecnicaKey',
  HOJA_MSDS: 'hojaMsdsKey',
  RESOLUCION: 'resolucionKey',
};

export type ClavesAnexo = AnexoInsumoPdf['claves'];

/** Ids de insumos congelados sin las claves de sus anexos (snapshots cerrados antes de GAF-50). */
export function insumosSinAnexosCongelados(snapshot: Registro): string[] {
  return lista(snapshot.insumos)
    .filter((insumo) => Object.values(CAMPOS_ANEXO).some((campo) => !(campo in insumo)))
    .map((insumo) => insumo.insumoId)
    .filter((id): id is string => typeof id === 'string');
}

/**
 * Anexos de los insumos consumidos en la inspección (decisión C14): cada insumo una sola vez, en el orden del primer
 * consumo, con las claves congeladas al cierre. Un snapshot anterior a GAF-50 toma las claves del catálogo actual.
 */
export function anexosDesdeSnapshot(snapshot: Registro, clavesCatalogo?: ReadonlyMap<string, ClavesAnexo>): AnexoInsumoPdf[] {
  const vistos = new Set<string>();
  const anexos: AnexoInsumoPdf[] = [];
  for (const insumo of lista(snapshot.insumos)) {
    const id = typeof insumo.insumoId === 'string' ? insumo.insumoId : null;
    if (id) {
      if (vistos.has(id)) continue;
      vistos.add(id);
    }
    const catalogo = id ? clavesCatalogo?.get(id) : undefined;
    const claves = Object.fromEntries(
      (Object.entries(CAMPOS_ANEXO) as Array<[TipoAnexoInsumo, string]>).map(([tipo, campo]) => [
        tipo,
        campo in insumo ? texto(insumo[campo]) : (catalogo?.[tipo] ?? null),
      ]),
    ) as ClavesAnexo;
    anexos.push({ producto: texto(insumo.nombreHistorico) ?? '', registroDigesa: texto(insumo.registroDigesa) ?? '', claves });
  }
  return anexos;
}

/** Equipos usados en la inspección, con el nombre y código congelados al cierre. */
export function equiposDesdeSnapshot(snapshot: Registro): string[] {
  return lista(snapshot.equipos).flatMap((equipo) => {
    const nombre = texto(equipo.nombre);
    if (!nombre) return [];
    const codigo = texto(equipo.codigoInterno);
    return [codigo ? `${nombre} (${codigo})` : nombre];
  });
}

/** Personal congelado al cierre (con su cargo); si no se congeló, los técnicos participantes de la inspección. */
export function personalDesdeInspeccion(snapshot: Registro, tecnicos: ReadonlyArray<{ id?: string; nombre: string }>): PersonalPdf[] {
  const congelado = lista(snapshot.personal).flatMap((p) => {
    const nombre = texto(p.nombreCompleto) ?? [texto(p.nombres), texto(p.apellidos)].filter(Boolean).join(' ');
    return nombre ? [{ nombre, cargo: texto(p.cargo) ?? 'TECNICO_OPERADOR' }] : [];
  });
  if (congelado.length > 0) return congelado;
  return tecnicos.filter((t) => texto(t.nombre)).map((t) => ({ nombre: t.nombre.trim(), cargo: 'TECNICO_OPERADOR' }));
}

/** Documento sin inspección: insumos autorizados de varios servicios, cada uno una sola vez (por id, en orden). */
export function insumosDeCatalogoSinRepetir<T extends { id: string }>(porServicio: ReadonlyArray<ReadonlyArray<T>>): T[] {
  const vistos = new Set<string>();
  const resultado: T[] = [];
  for (const insumo of porServicio.flat()) {
    if (vistos.has(insumo.id)) continue;
    vistos.add(insumo.id);
    resultado.push(insumo);
  }
  return resultado;
}

/** Sección 6 del PDF: los textos tal como quedaron registrados en la inspección (GAF-109). */
export interface ObservacionesInforme {
  observaciones: string[];
  recomendaciones: string[];
}

/** Operaciones de sincronización que llevan el registro completo del servicio. */
export const ACCIONES_REGISTRO_SERVICIO = ['REGISTRO_SERVICIO_DRT', 'REGISTRO_SERVICIO_CAMPO'] as const;

/** Acepta una lista de textos o un texto libre; descarta lo vacío. */
function textos(...valores: unknown[]): string[] {
  return valores
    .flatMap((valor) => (Array.isArray(valor) ? valor : [valor]))
    .flatMap((v) => {
      const t = texto(v);
      return t ? [t] : [];
    });
}

/**
 * Observaciones y recomendaciones del último registro del servicio sincronizado (acta DRT o formulario de campo).
 * Los textos del catálogo se copian por valor al registrarse: editar el catálogo después no cambia el informe.
 */
export function observacionesDesdeRegistro(accion: string | null, payload: unknown): ObservacionesInforme {
  if (!esRegistro(payload)) return { observaciones: [], recomendaciones: [] };
  if (accion === 'REGISTRO_SERVICIO_DRT') {
    return { observaciones: textos(payload.observacionesCliente), recomendaciones: textos(payload.resultadosRecomendaciones) };
  }
  if (accion === 'REGISTRO_SERVICIO_CAMPO') {
    return { observaciones: textos(payload.observaciones, payload.observacionesLibre), recomendaciones: textos(payload.recomendaciones) };
  }
  return { observaciones: [], recomendaciones: [] };
}
