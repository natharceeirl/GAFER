import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { estadisticasKeys } from '../../estadisticas/api/use-estadisticas';
import type { CorreccionContenidoInforme, CrearReporteRoedores, EmitirCertificado, EstadoDocumento, SeleccionPdfInforme } from '@gafer/contracts';
import {
  corregirContenido,
  crearReporteRoedores,
  descargarEvidenciaInforme,
  descargarPdf,
  descargarPdfVersion,
  emitirCertificado,
  listarDocumentos,
  obtenerContenidoInforme,
  obtenerEdicionContenido,
  obtenerSeleccionPdf,
  guardarSeleccionPdf,
  obtenerDocumento,
  reabrirDocumento,
  solicitarPdf,
  transicionarDocumento,
  type FiltrosDocumentos,
} from './documentos-api';

export const documentosKeys = {
  todos: ['documentos'] as const,
  lista: (filtros: FiltrosDocumentos) => ['documentos', 'lista', filtros] as const,
  detalle: (id: string) => ['documentos', 'detalle', id] as const,
  contenido: (id: string) => [...documentosKeys.detalle(id), 'contenido'] as const,
  edicion: (id: string) => [...documentosKeys.detalle(id), 'edicion'] as const,
  seleccionPdf: (id: string) => [...documentosKeys.detalle(id), 'seleccion-pdf'] as const,
};

/** Documentos del API, del más reciente al más antiguo. */
export function useDocumentosLista(filtros: FiltrosDocumentos = {}) {
  return useQuery({ queryKey: documentosKeys.lista(filtros), queryFn: () => listarDocumentos(filtros) });
}

const INTERVALO_PDF_MS = 3000;

/**
 * Detalle con historial y estado del PDF. Mientras el PDF está pendiente o generándose consulta de nuevo
 * cada pocos segundos, porque lo genera un worker aparte.
 */
export function useDocumento(id: string | null, { intervaloPdfMs = INTERVALO_PDF_MS }: { intervaloPdfMs?: number } = {}) {
  return useQuery({
    queryKey: documentosKeys.detalle(id ?? ''),
    queryFn: () => obtenerDocumento(id as string),
    enabled: id !== null,
    refetchInterval: (consulta) => {
      const estado = consulta.state.data?.pdf.estado;
      return estado === 'PENDIENTE' || estado === 'GENERANDO' ? intervaloPdfMs : false;
    },
  });
}

export function useContenidoInforme(id: string) {
  return useQuery({
    queryKey: documentosKeys.contenido(id),
    queryFn: () => obtenerContenidoInforme(id),
    retry: false,
    gcTime: 0,
  });
}

/** Datos para corregir el contenido y el historial de correcciones; `habilitada` evita pedirlo sin permiso. */
export function useEdicionContenido(id: string, habilitada = true) {
  return useQuery({
    queryKey: documentosKeys.edicion(id),
    queryFn: () => obtenerEdicionContenido(id),
    enabled: habilitada,
    retry: false,
    gcTime: 0,
  });
}

/** Guarda la corrección: el contenido del informe y el historial se vuelven a leer. */
export function useCorregirContenido(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (correccion: CorreccionContenidoInforme) => corregirContenido(id, correccion),
    onSuccess: (edicion) => {
      queryClient.setQueryData(documentosKeys.edicion(id), edicion);
      return queryClient.invalidateQueries({ queryKey: documentosKeys.contenido(id) });
    },
  });
}

/** Anexos y fotografías del PDF del informe; `habilitada` evita pedirlo sin permiso. */
export function useSeleccionPdf(id: string, habilitada = true) {
  return useQuery({
    queryKey: documentosKeys.seleccionPdf(id),
    queryFn: () => obtenerSeleccionPdf(id),
    enabled: habilitada,
    retry: false,
    gcTime: 0,
  });
}

/** Guarda la selección: la respuesta ya trae la selección vigente y el historial. */
export function useGuardarSeleccionPdf(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (seleccion: SeleccionPdfInforme) => guardarSeleccionPdf(id, seleccion),
    onSuccess: (edicion) => {
      queryClient.setQueryData(documentosKeys.seleccionPdf(id), edicion);
    },
  });
}

export function useEvidenciaInforme(id: string, evidenciaId: string, habilitada: boolean) {
  return useQuery({
    queryKey: [...documentosKeys.detalle(id), 'evidencia', evidenciaId],
    queryFn: () => descargarEvidenciaInforme(id, evidenciaId),
    enabled: habilitada,
    retry: false,
    gcTime: 0,
  });
}

export function useTransicionarDocumento() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, nuevoEstado, motivo }: { id: string; nuevoEstado: EstadoDocumento; motivo?: string }) =>
      transicionarDocumento(id, nuevoEstado, motivo),
    // Las alertas del panel dependen del estado del documento (revisión pendiente, corrección pedida).
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: documentosKeys.todos }),
      queryClient.invalidateQueries({ queryKey: estadisticasKeys.alertas }),
    ]),
  });
}

export function useSolicitarPdf() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => solicitarPdf(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: documentosKeys.todos }),
  });
}

/**
 * El PDF vigente como Blob, para el visor de la página: el API exige el token, así que no basta un enlace directo.
 * La clave lleva la fecha de generación (cambia al reemitirlo) y queda fuera de `documentos` para que las mutaciones
 * no lo vuelvan a descargar; al salir de la página se descarta.
 */
export function usePdfParaVer(id: string, generadoAt: string | null, habilitado: boolean) {
  return useQuery({
    queryKey: ['documento-pdf-visor', id, generadoAt] as const,
    queryFn: () => descargarPdf(id),
    enabled: habilitado,
    staleTime: Infinity,
    gcTime: 0,
  });
}

export function useDescargarPdf() {
  return useMutation({ mutationFn: (id: string) => descargarPdf(id) });
}

/** GAF-51: el Administrador reabre un documento aprobado para modificarlo. */
export function useReabrirDocumento() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, motivoCatalogo, detalle }: { id: string; motivoCatalogo: string; detalle?: string }) => reabrirDocumento(id, { motivoCatalogo, detalle }),
    // Las alertas del panel dependen del estado del documento (revisión pendiente, corrección pedida).
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: documentosKeys.todos }),
      queryClient.invalidateQueries({ queryKey: estadisticasKeys.alertas }),
    ]),
  });
}

export function useDescargarPdfVersion() {
  return useMutation({ mutationFn: ({ id, version }: { id: string; version: number }) => descargarPdfVersion(id, version) });
}

/** GAF-63: genera el Reporte de Inspección de Roedores de una sede; el nuevo documento aparece en la bandeja. */
export function useCrearReporteRoedores() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (datos: CrearReporteRoedores) => crearReporteRoedores(datos),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: documentosKeys.todos }),
  });
}

/** Emite el certificado de saneamiento del informe; el informe y la bandeja se refrescan con él. */
export function useEmitirCertificado() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ informeId, fechas }: { informeId: string; fechas: EmitirCertificado }) => emitirCertificado(informeId, fechas),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: documentosKeys.todos }),
  });
}
