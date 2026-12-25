import type { Alerta, TipoDocumento, TipoServicio, VisitaProgramacion } from '@gafer/contracts';
import { diasEntre } from '../../estadisticas/model/estadisticas';
import type { DocumentoFila, TipoDocumentoApi } from '../../documentos/model/documento-mapper';
import { periodoDelResumen } from './cliente-mapper';

/** Documento con número: aprobado o enviado (el número se asigna al aprobar, §2). */
type DocumentoNumerado = DocumentoFila & { codigo: string };
const numerado = (d: DocumentoFila): d is DocumentoNumerado => d.codigo !== null;

/** PDF de la carpeta del cliente: un documento ya aprobado o enviado (§3). */
export interface PdfCarpeta {
  id: string;
  nombre: string;
  codigo: string;
  tipo: TipoDocumentoApi;
  ruta: string;
  fecha: string;
}

/** Estados en que el documento ya tiene su PDF definitivo. */
const CON_PDF_DEFINITIVO = new Set(['APROBADO', 'ENVIADO']);

const masReciente = <T extends { fecha: string }>(a: T, b: T) => b.fecha.localeCompare(a.fecha);

/** Documentos aprobados o enviados del cliente, del más reciente al más antiguo; la ruta es PROYECTO / TIPO / AÑO (§3). */
export function carpetaDelCliente(documentos: readonly DocumentoFila[]): PdfCarpeta[] {
  return documentos
    .filter((d): d is DocumentoNumerado => CON_PDF_DEFINITIVO.has(d.estado) && numerado(d))
    .sort((a, b) => masReciente(a, b) || b.codigo.localeCompare(a.codigo))
    .map((d) => ({
      id: d.id,
      nombre: `${d.codigo}.pdf`,
      codigo: d.codigo,
      tipo: d.tipo,
      ruta: `${d.proyecto} / ${d.tipo} / ${d.fecha.slice(0, 4)}`,
      fecha: d.fecha,
    }));
}

/** Último correlativo emitido de cada tipo de documento (§3): el código se asigna al aprobar el documento (§2). */
export function correlativos(documentos: readonly DocumentoFila[]): Record<TipoDocumento, string | null> {
  const ultimo = (tipo: TipoDocumento) =>
    documentos.filter(numerado).filter((d) => d.tipo === tipo).sort((a, b) => masReciente(a, b) || b.codigo.localeCompare(a.codigo))[0]?.codigo ?? null;
  return { INFORME: ultimo('INFORME'), REPORTE: ultimo('REPORTE') };
}

/** Servicio atendido en campo, tal como se muestra en el historial. */
export interface ServicioHistorial {
  id: string;
  fecha: string;
  tipo: TipoServicio;
  /** Técnico titular de la visita; null si no tenía. */
  tecnico: string | null;
}

/** El historial del expediente cubre el último año, igual que el resumen de clientes. */
export const periodoDelHistorial = periodoDelResumen;

/** Historial cronológico por sede (§3): las visitas que ya tienen su inspección cerrada en campo (EN_REVISION). */
export function historialPorProyecto(visitas: readonly VisitaProgramacion[]): Array<{ proyecto: string; servicios: ServicioHistorial[] }> {
  const atendidas = visitas.filter((v) => v.estadoCampo === 'EN_REVISION').sort(masReciente);
  const proyectos = [...new Set(atendidas.map((v) => v.sedeNombre))].sort();
  return proyectos.map((proyecto) => ({
    proyecto,
    servicios: atendidas
      .filter((v) => v.sedeNombre === proyecto)
      .map((v) => ({ id: v.id, fecha: v.fecha, tipo: v.servicioTipo, tecnico: v.tecnicoTitularNombre })),
  }));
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
