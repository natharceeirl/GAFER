import type { Alerta, DocumentoCarpeta, TipoDocumento } from '@gafer/contracts';
import { diasEntre } from '../../estadisticas/model/estadisticas';
import type { DocumentoFila } from '../../documentos/model/documento-mapper';
import { periodoDelResumen } from './cliente-mapper';

/** Documento con número: aprobado o enviado (el número se asigna al aprobar, §2). */
type DocumentoNumerado = DocumentoFila & { codigo: string };
const numerado = (d: DocumentoFila): d is DocumentoNumerado => d.codigo !== null;

const masReciente = <T extends { fecha: string }>(a: T, b: T) => b.fecha.localeCompare(a.fecha);

/** PDF de una carpeta, listo para mostrar y descargar. */
export interface PdfCarpeta {
  id: string;
  nombre: string;
  fecha: string;
}

/**
 * Carpeta de PDF del cliente (§3) agrupada por su ruta CLIENTE / PROYECTO / SERVICIO / AÑO (la arma el API):
 * proyecto y servicio en orden alfabético, el año más reciente primero y, dentro, del documento más reciente al más
 * antiguo.
 */
export function carpetaPorRuta(documentos: readonly DocumentoCarpeta[]): Array<{ ruta: string; pdfs: PdfCarpeta[] }> {
  const grupos = new Map<string, DocumentoCarpeta[]>();
  for (const d of documentos) grupos.set(d.ruta, [...(grupos.get(d.ruta) ?? []), d]);
  const clave = (d: DocumentoCarpeta) => [d.proyectoNombre ?? '', d.tipoServicio ?? '', d.fecha.slice(0, 4)] as const;
  return [...grupos.entries()]
    .sort(([, [a]], [, [b]]) => {
      const [pa, sa, aa] = clave(a);
      const [pb, sb, ab] = clave(b);
      return pa.localeCompare(pb, 'es') || sa.localeCompare(sb) || ab.localeCompare(aa);
    })
    .map(([ruta, docs]) => ({
      ruta,
      pdfs: [...docs].sort((a, b) => masReciente(a, b) || b.codigo.localeCompare(a.codigo)).map((d) => ({ id: d.documentoId, nombre: `${d.codigo}.pdf`, fecha: d.fecha })),
    }));
}

/** Último correlativo emitido de cada tipo de documento (§3): el código se asigna al aprobar el documento (§2). */
export function correlativos(documentos: readonly DocumentoFila[]): Record<TipoDocumento, string | null> {
  const ultimo = (tipo: TipoDocumento) =>
    documentos.filter(numerado).filter((d) => d.tipo === tipo).sort((a, b) => masReciente(a, b) || b.codigo.localeCompare(a.codigo))[0]?.codigo ?? null;
  return { INFORME: ultimo('INFORME'), REPORTE: ultimo('REPORTE') };
}

/** Las visitas del último año alimentan la vista del técnico (C10); el historial del expediente es acumulativo. */
export const periodoDelHistorial = periodoDelResumen;

/** Página del historial acumulativo: rango mostrado y desplazamiento de la página anterior y la siguiente. */
export function paginaDelHistorial({ total, limit, offset }: { total: number; limit: number; offset: number }) {
  const paginas = Math.max(1, Math.ceil(total / limit));
  return {
    desde: total === 0 ? 0 : offset + 1,
    hasta: Math.min(offset + limit, total),
    pagina: Math.floor(offset / limit) + 1,
    paginas,
    anterior: offset > 0 ? Math.max(0, offset - limit) : null,
    siguiente: offset + limit < total ? offset + limit : null,
  };
}

/** Estación en rojo en la última visita de su plano (alerta ESTACION_AURA_ROJA del panel, GAF-74). */
export interface EstacionRoja {
  id: string;
  numero: number;
  plano: string;
  proyectoId: string;
  proyecto: string;
  /** Visita en que quedó en rojo. */
  fecha: string;
}

export function estacionesRojasDelCliente(alertas: readonly Alerta[] | undefined, clienteId: string): EstacionRoja[] {
  return (alertas ?? [])
    .flatMap((a) =>
      a.categoria === 'ESTACION_AURA_ROJA' && a.entidad.tipo === 'ESTACION' && a.entidad.clienteId === clienteId
        ? [
            {
              id: a.id,
              numero: a.entidad.numero,
              plano: a.entidad.planoNombre,
              proyectoId: a.entidad.proyectoId,
              proyecto: a.entidad.proyectoNombre,
              fecha: a.fecha,
            },
          ]
        : [],
    )
    .sort((a, b) => a.proyecto.localeCompare(b.proyecto) || a.plano.localeCompare(b.plano) || a.numero - b.numero);
}

/** Alerta de vencimiento según la anticipación configurada del cliente (§3). */
export function alertaVencimiento(proximoVencimiento: string | null, hoy: string, anticipacionDias: number) {
  if (!proximoVencimiento) return null;
  const dias = diasEntre(hoy, proximoVencimiento);
  if (dias > anticipacionDias) return null;
  return { dias, vencido: dias < 0 };
}
