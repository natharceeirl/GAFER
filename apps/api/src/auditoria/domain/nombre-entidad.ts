import { ETIQUETAS_CODIFICADAS_DEFECTO, type CatalogoEtiquetasId, type EventoAuditoriaListado } from '@gafer/contracts';

type Valores = Record<string, unknown> | null;
type EventoSinNombre = Pick<EventoAuditoriaListado, 'entidad' | 'entidadId' | 'payloadAnterior' | 'payloadNuevo' | 'detalles'>;

/** Una entidad del registro. El tipo va en minúsculas: hay módulos que lo escriben en mayúsculas (`INSUMO`). */
export interface ReferenciaEntidad {
  tipo: string;
  id: string;
}

export const referenciaDe = (e: Pick<EventoAuditoriaListado, 'entidad' | 'entidadId'>): ReferenciaEntidad => ({
  tipo: e.entidad.toLowerCase(),
  id: e.entidadId,
});

export const claveReferencia = (r: ReferenciaEntidad): string => `${r.tipo}:${r.id}`;

/** Campos del valor registrado que forman el nombre de cada tipo de entidad. */
const CAMPOS_NOMBRE: Record<string, readonly string[]> = {
  cliente: ['razonSocial'],
  proveedor: ['razonSocial'],
  proyecto: ['nombre'],
  insumo: ['nombreComercial'],
  equipo: ['nombre'],
  personal: ['nombres', 'apellidos'],
  documento: ['codigo'],
  campo_personalizado: ['etiqueta'],
  inspeccion: ['codigoInspeccion'],
};

function tituloDeCatalogo(id: string): string | null {
  return Object.hasOwn(ETIQUETAS_CODIFICADAS_DEFECTO, id) ? ETIQUETAS_CODIFICADAS_DEFECTO[id as CatalogoEtiquetasId].titulo : null;
}

/**
 * Nombre de la entidad según el propio evento (el que tenía en ese momento); `null` si el evento no lo trae y hay que
 * buscarlo en la base.
 */
export function nombreEnEvento(evento: EventoSinNombre): string | null {
  const { tipo, id } = referenciaDe(evento);
  if (tipo === 'catalogo_etiquetas') return tituloDeCatalogo(id);
  if (tipo === 'catalogo_personalizado') {
    const [catalogo, codigo] = id.split('/');
    const etiqueta = evento.payloadNuevo?.etiqueta ?? codigo;
    const titulo = tituloDeCatalogo(catalogo);
    return titulo ? `${titulo}: ${String(etiqueta)}` : String(etiqueta);
  }
  const campos = CAMPOS_NOMBRE[tipo];
  if (!campos) return null;
  for (const valores of [evento.payloadNuevo, evento.payloadAnterior, evento.detalles] as Valores[]) {
    const partes = campos.map((campo) => valores?.[campo]);
    if (partes.every((p) => typeof p === 'string' && p.trim() !== '')) return partes.join(' ');
  }
  return null;
}
