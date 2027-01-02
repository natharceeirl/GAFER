import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { EstadoDocumento } from '@gafer/contracts';
import { admiteVistaPrevia, codigoDocumentoVisible, sugerenciaFechasCertificado } from '@gafer/contracts';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { Button } from '../../../shared/ui/atoms/Button';
import { Pestanas } from '../../../shared/ui/molecules/Pestanas';
import { fechaCorta, fechaHoraCorta, fechaLocal, fechasLegibles } from '../../../shared/lib/fecha';
import { toast } from '../../../shared/lib/toast';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import type { Rol } from '../../auth/model/roles';
import {
  useCrearReporteRoedores,
  useDescargarPdf,
  useDescargarPdfVersion,
  useDocumento,
  useReabrirDocumento,
  useRegenerarReporte,
  useSolicitarPdf,
  useTransicionarDocumento,
} from '../api/use-documentos';
import { CargandoDocumentos, ErrorLecturaDocumentos } from '../components/EstadoConsultaDocumentos';
import { ETIQUETA_ESTADO, EstadoBadge } from '../components/EstadoBadge';
import { IconoDescargar, IconoVolver } from '../components/Iconos';
import { DialogoObservacion, type TextosDialogoMotivo } from '../components/DialogoObservacion';
import { DialogoReapertura, type MotivoReapertura } from '../components/DialogoReapertura';
import { VersionesPdfSeccion } from '../components/VersionesPdfSeccion';
import { EvidenciasSeccion } from '../components/EvidenciasSeccion';
import { PdfDocumentoSeccion } from '../components/PdfDocumentoSeccion';
import { ContenidoInformeSeccion } from '../components/ContenidoInformeSeccion';
import { ContenidoReporteSeccion } from '../components/ContenidoReporteSeccion';
import { CorreccionesContenidoSeccion } from '../components/CorreccionesContenidoSeccion';
import { CorregirReporteSeccion } from '../components/CorregirReporteSeccion';
import { SeleccionPdfSeccion } from '../components/SeleccionPdfSeccion';
import { SolicitudCorreccionAviso } from '../../estadisticas/components/SolicitudCorreccionAviso';
import { CertificadoSeccion, FormularioEmisionCertificado } from '../components/CertificadoSeccion';
import { guardarArchivo as guardarArchivoNavegador } from '../model/descarga';
import {
  AYUDA_REPORTE_ROEDORES,
  ETIQUETA_TIPO,
  motivoAprobacionBloqueada,
  puedeEmitirCertificado,
  puedeGenerarPdf,
  puedeGestionarPdf,
  puedeCorregirReporte,
  puedeMarcarEnviado,
  puedeReabrirDocumento,
  puedeRevisarDocumento,
  ultimaObservacion,
} from '../model/documento-mapper';
import './documento-detail-page.css';
import { confirmarSalida, useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';
import { AMBITO_CONTENIDO } from '../model/edicion-contenido';

interface DocumentoDetailPageProps {
  id: string;
  rol: Rol;
  onVolver: () => void;
  /** Entrega el PDF descargado al navegador; se reemplaza en las pruebas. */
  guardarArchivo?: (blob: Blob, nombre: string) => void;
  /** Abre otro documento (el certificado de un informe y viceversa). */
  onAbrirDocumento?: (id: string) => void;
  /**
   * Acciones adicionales para la barra de acciones (p. ej. emitir un certificado). Se muestran junto a las acciones
   * del flujo de revisión, antes de ellas.
   */
  accionesExtra?: ReactNode;
  /** Spec §4: abre el informe de la visita de un reporte de roedores directamente en «Editar contenido». */
  onCorregirInforme?: (informeId: string) => void;
  /** Spec §4: el informe se abrió para corregirlo desde su reporte de roedores: entra directo a editar el contenido. */
  editarContenidoAlAbrir?: boolean;
}

type Accion = 'aprobar' | 'observar' | 'enviar' | 'reabrir' | 'anular' | 'certificarEnBarra' | 'certificarEnSeccion' | 'reemplazarCertificado';

const AYUDA_REAPERTURA =
  'El informe vuelve a Observado con el mismo número. Puede corregirlo y volver a aprobarlo aquí. Si ya se emitió un PDF, se conserva en el historial.';

const TEXTOS_OBSERVACION_SIN_INSPECCION: TextosDialogoMotivo = {
  titulo: 'Observar documento',
  etiqueta: 'Motivo de la observación',
  ayuda: 'El motivo queda en el historial. El documento observado se podrá anular.',
  placeholder: 'Por qué se observa el documento…',
  confirmar: 'Confirmar observación',
};

const TEXTOS_ANULACION: TextosDialogoMotivo = {
  titulo: 'Anular documento',
  etiqueta: 'Motivo de la anulación',
  ayuda: 'La anulación y su motivo quedarán en el historial.',
  placeholder: 'Por qué se anula el documento…',
  confirmar: 'Confirmar anulación',
};

/**
 * Mide toda la cabecera, incluidas las acciones y las vistas, para situar el visor y los destinos de desplazamiento.
 */
function useAltoCabecera() {
  const pagina = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const raiz = pagina.current;
    const cabecera = raiz?.querySelector('.ticket-header-wrap');
    if (!raiz || !cabecera || typeof ResizeObserver === 'undefined') return undefined;
    const medir = () => {
      // En pantallas angostas la cabecera se desplaza con la página: arriba solo queda fija la barra del menú.
      const estilo = getComputedStyle(cabecera);
      const alto = estilo.position === 'static' ? parseFloat(estilo.getPropertyValue('--gf-alto-barra')) || 0 : cabecera.getBoundingClientRect().height;
      raiz.style.setProperty('--alto-cabecera', `${Math.ceil(alto)}px`);
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(cabecera);
    return () => observador.disconnect();
  });
  return pagina;
}

/**
 * Revisión de un documento: datos, historial de estados, aprobación u observación (en revisión), PDF y envío al
 * cliente (aprobado con PDF emitido). Observar exige motivo y devuelve el documento al técnico (GAF-48). Solo el
 * Administrador modifica un aprobado: lo reabre con motivo y el PDF emitido queda como versión anterior (GAF-51).
 * En pantalla ancha, la información va a la izquierda y el PDF a la derecha.
 */
/** Nombre del PDF descargado: su código (un PDF solo existe si el documento ya se aprobó y tiene número). */
function nombrePdf(doc: { id: string; codigo: string | null }): string {
  return doc.codigo ?? doc.id;
}

export function DocumentoDetailPage({
  id,
  rol,
  onVolver,
  guardarArchivo = guardarArchivoNavegador,
  onAbrirDocumento,
  accionesExtra,
  onCorregirInforme,
  editarContenidoAlAbrir = false,
}: DocumentoDetailPageProps) {
  const consulta = useDocumento(id);
  const transicionar = useTransicionarDocumento();
  const solicitarPdf = useSolicitarPdf();
  const descargarPdf = useDescargarPdf();
  const reabrirDocumento = useReabrirDocumento();
  const descargarPdfVersion = useDescargarPdfVersion();
  const crearReporte = useCrearReporteRoedores();
  const regenerarReporte = useRegenerarReporte();
  /** Cuenta las regeneraciones: cada una pide una vista previa nueva (la anterior ya no vale). */
  const [regeneraciones, setRegeneraciones] = useState(0);
  /** E1: cuenta las correcciones guardadas; la vista previa abierta se actualiza sola con cada una. */
  const [correcciones, setCorrecciones] = useState(0);
  /** La vista previa del informe, una vez abierta, sigue montada al volver al contenido: conserva su estado. */
  const [previaMontada, setPreviaMontada] = useState<string | null>(null);

  const [accion, setAccion] = useState<Accion | null>(null);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorMotivo, setErrorMotivo] = useState<string | undefined>(undefined);
  const [vistaInforme, setVistaInforme] = useState<{ id: string; verPdf: boolean } | null>(null);
  useAvisarCambios(accion === 'aprobar' && motivo.trim() !== '');
  /** Ver otro documento cierra este; después de emitir o crear uno se abre sin preguntar. */
  const verOtroDocumento = onAbrirDocumento && ((otro: string) => confirmarSalida(() => onAbrirDocumento(otro)));
  const pagina = useAltoCabecera();
  const confirmacion = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accion || !confirmacion.current) return;
    confirmacion.current.focus({ preventScroll: true });
    confirmacion.current.scrollIntoView?.({ block: 'start' });
  }, [accion]);

  const hoy = fechaLocal();
  const momento = (iso: string) => fechaHoraCorta(iso, hoy);

  const volver = <Volver onVolver={() => confirmarSalida(onVolver)} />;

  if (consulta.isPending) {
    return (
      <div className="documento-page" ref={pagina}>
        <TicketHeader code="Documento" title="Detalle del documento" meta="Datos, historial y PDF" action={volver} />
        <div className="documento-page__body documento-page__body--estado">
          <CargandoDocumentos mensaje="Cargando documento…" />
        </div>
      </div>
    );
  }

  if (consulta.isError) {
    return (
      <div className="documento-page" ref={pagina}>
        <TicketHeader code="Documento" title="Detalle del documento" meta="Datos, historial y PDF" action={volver} />
        <div className="documento-page__body documento-page__body--estado">
          <ErrorLecturaDocumentos error={consulta.error} recurso="este documento" onReintentar={() => void consulta.refetch()} />
        </div>
      </div>
    );
  }

  const { fila: doc, numeroCorrelativo, historial, pdf, versionesPdf, evidencias, certificado, datosCertificado, inspeccionId, origenReporte, correccionReporte } =
    consulta.data;
  // GAF-39: el PDF aprobado es inmutable; con fotos o firmas pendientes el API rechaza la aprobación (409).
  const conPendientes = evidencias.pendientes > 0;
  const anulado = doc.estado === 'ANULADO';
  const esInforme = doc.tipo === 'INFORME';
  const gestionaPdf = !anulado && puedeGestionarPdf(rol);
  const revisa = puedeRevisarDocumento(rol);
  const observacion = ultimaObservacion(historial);
  const conVistaPrevia = gestionaPdf && admiteVistaPrevia(doc.tipo, doc.estado);
  /** El reporte de roedores se abre como un informe: primero su contenido y, al lado, la vista previa del PDF. */
  const esReporteRoedores = doc.tipo === 'REPORTE' && conVistaPrevia && correccionReporte !== undefined;
  const mostrarContenido = esReporteRoedores || (!anulado && revisa && inspeccionId !== null && pdf.estado !== 'GENERADO');
  const conVistasInforme = (esInforme && conVistaPrevia) || esReporteRoedores;
  const verPdf = vistaInforme?.id === id ? vistaInforme.verPdf : !mostrarContenido;
  const aprobado = puedeGenerarPdf(doc.estado);
  const pdfOcupado = solicitarPdf.isPending || descargarPdf.isPending;
  const contenido = esReporteRoedores ? (
    <ContenidoReporteSeccion key={id} id={id} momento={momento} />
  ) : mostrarContenido ? (
    <>
      <ContenidoInformeSeccion
        key={id}
        id={id}
        momento={momento}
        requiereClaveSupervisor={rol === 'SUPERVISOR'}
        editarAlAbrir={editarContenidoAlAbrir && esInforme}
        onGuardado={() => setCorrecciones((n) => n + 1)}
      />
      {esInforme ? (
        <SeleccionPdfSeccion key={`seleccion-${id}`} id={id} momento={momento} onGuardado={() => setCorrecciones((n) => n + 1)} />
      ) : null}
    </>
  ) : null;
  const mostrarPdf = (
    <PdfDocumentoSeccion
      id={id}
      codigo={codigoDocumentoVisible(doc.codigo)}
      pdf={pdf}
      aprobado={aprobado}
      puedeGestionar={gestionaPdf}
      vistaPrevia={conVistaPrevia}
      actualizarVistaPrevia={regeneraciones}
      refrescarVistaPrevia={correcciones}
      momento={momento}
    />
  );

  function abrir(nueva: Accion | null) {
    setAccion(nueva);
    setError(null);
    setErrorMotivo(undefined);
  }

  function cambiarVista(verPdf: boolean) {
    setVistaInforme({ id, verPdf });
    if (verPdf) setPreviaMontada(id);
  }

  function confirmarAccion(mensaje: string) {
    toast.exito(mensaje);
  }

  /** El error queda en línea, junto al motivo o sobre las acciones, hasta que se corrija: no se repite en un toast. */
  function informarError(mensaje: string, campo?: string) {
    if (campo) setErrorMotivo(campo);
    else setError(mensaje);
  }

  async function cambiarEstado(nuevoEstado: EstadoDocumento, mensaje: string, motivoTransicion?: string) {
    setError(null);
    setErrorMotivo(undefined);
    try {
      await transicionar.mutateAsync({ id, nuevoEstado, motivo: motivoTransicion });
      setAccion(null);
      setMotivo('');
      confirmarAccion(mensaje);
    } catch (e) {
      const deMotivo = e instanceof ErrorApi ? e.campos.motivo : undefined;
      informarError(mensajeDeError(e), deMotivo);
    }
  }

  async function reabrir(motivoReapertura: MotivoReapertura) {
    setError(null);
    setErrorMotivo(undefined);
    try {
      await reabrirDocumento.mutateAsync({ id, ...motivoReapertura });
      setAccion(null);
      confirmarAccion(esInforme
        ? 'Documento reabierto para modificar: el PDF anterior se conserva y la nueva aprobación emitirá otro.'
        : 'Documento reabierto. Ahora puede anularlo para crear uno nuevo.');
    } catch (e) {
      const deMotivo = e instanceof ErrorApi ? (e.campos.motivoCatalogo ?? e.campos.detalle) : undefined;
      informarError(mensajeDeError(e), deMotivo);
    }
  }

  async function crearUnoNuevo() {
    setError(null);
    try {
      const nuevo = origenReporte ? await crearReporte.mutateAsync(origenReporte) : null;
      if (nuevo) {
        toast.exito(nuevo.codigo ? `Documento ${nuevo.codigo} creado.` : 'Documento creado. Recibirá su número al aprobarlo.');
        onAbrirDocumento?.(nuevo.id);
      }
    } catch (e) {
      informarError(mensajeDeError(e));
    }
  }

  async function regenerar(): Promise<boolean> {
    setError(null);
    try {
      await regenerarReporte.mutateAsync(id);
      setRegeneraciones((n) => n + 1);
      toast.exito('Estaciones y mapa actualizados con lo que tiene el Mapa Murino.');
      return true;
    } catch (e) {
      setError(mensajeDeError(e));
      return false;
    }
  }

  async function descargarVersion(version: number) {
    setError(null);
    try {
      guardarArchivo(await descargarPdfVersion.mutateAsync({ id, version }), `${nombrePdf(doc)}-v${version}.pdf`);
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  async function generarPdf() {
    setError(null);
    try {
      await solicitarPdf.mutateAsync(id);
    } catch (e) {
      informarError(mensajeDeError(e));
    }
  }

  async function descargar() {
    setError(null);
    try {
      guardarArchivo(await descargarPdf.mutateAsync(id), `${nombrePdf(doc)}.pdf`);
    } catch (e) {
      informarError(mensajeDeError(e));
    }
  }

  const enRevision = doc.estado === 'ENVIADO_A_REVISION';
  /** Un informe observado lo corrige el técnico y, si no lo hace, el Supervisor: puede aprobarlo aquí. */
  const informeObservado = esInforme && doc.estado === 'OBSERVADO';
  /** Ya tenía número: el Administrador lo reabrió, así que se vuelve a aprobar. Sin número, es su primera aprobación. */
  const informeReabierto = informeObservado && numeroCorrelativo != null && doc.codigo !== null;
  const aprobable = revisa && (enRevision || informeObservado);
  const enviable = revisa && puedeMarcarEnviado(doc.estado, pdf);
  const reabrible = puedeReabrirDocumento(rol, doc.estado, pdf);
  const anulable = !esInforme && revisa && doc.estado === 'OBSERVADO';
  const puedeCrearOtro = anulado && revisa && (origenReporte || datosCertificado);
  const certificadoParaReemplazo = puedeCrearOtro && !origenReporte ? datosCertificado : null;
  const certificadoPendiente = esInforme && aprobado && certificado?.requerido && !certificado.emitido;
  const emitirCertificado = certificadoPendiente && puedeEmitirCertificado(rol, certificado);
  const mostrarNotaCertificado = certificadoPendiente && revisa && !emitirCertificado;
  const formularioCertificado = emitirCertificado ? (
    <FormularioEmisionCertificado
      informeId={id}
      sugerencia={certificado?.sugerencia}
      onCancelar={() => abrir(null)}
      onEmitido={(mensaje) => {
        abrir(null);
        confirmarAccion(mensaje);
      }}
      onError={informarError}
    />
  ) : null;
  const bloqueoAprobacion = motivoAprobacionBloqueada(evidencias);
  /** E4 (§8.3): un documento aprobado queda bloqueado; solo el Administrador lo reabre. */
  const notaAprobado = aprobado ? 'Para modificarlo, el Administrador debe reabrirlo.' : null;
  /** E5: qué es el borrador del reporte de roedores mientras se revisa. */
  const notaReporte = doc.tipo === 'REPORTE' && !aprobado && !anulado ? AYUDA_REPORTE_ROEDORES : null;
  /** E6: el botón «Emitir certificado» solo aparece si el servicio lo requiere; si no, se explica por qué falta. */
  const notaSinCertificado = esInforme && aprobado && certificado?.requerido === false
    ? 'Este servicio no requiere certificado (se configura en el servicio del cliente).'
    : null;
  const nota =
    doc.estado === 'BORRADOR' || doc.estado === 'CERRADO'
      ? 'El técnico todavía no lo ha enviado a revisión. Aparecerá para aprobar cuando lo envíe desde la app Android.'
      : doc.estado === 'OBSERVADO'
        ? informeReabierto && revisa
          ? 'Puede corregir el informe y volver a aprobarlo aquí con el mismo número.'
          : informeObservado && revisa
          ? 'Se devolvió al técnico para que lo corrija y lo cierre de nuevo desde la app. Si no lo hace, puede corregir el informe y aprobarlo aquí: recibirá su número y el técnico ya no podrá corregirlo.'
          : esInforme
          ? 'Se devolvió al técnico para que lo corrija. Volverá a Documentos en revisión cuando lo cierre de nuevo desde la app.'
          : doc.tipo === 'REPORTE' && correccionReporte
            ? 'Corrija el reporte y pulse «Actualizar estaciones y mapa» para devolverlo a revisión, o anúlelo y cree uno nuevo con los datos de su origen.'
            : 'Puede anular este documento y crear uno nuevo con los datos de su origen.'
        : null;

  return (
    <div className="documento-page" ref={pagina}>
      <TicketHeader
        code={codigoDocumentoVisible(doc.codigo)}
        title={`${doc.cliente} · ${doc.proyecto}`}
        meta={`${ETIQUETA_TIPO[doc.tipo]} · ${fechaCorta(doc.fecha)}`}
        action={volver}
        subnav={(
          <div className="documento-cabecera__controles">
            <section className="documento-acciones" aria-label="Acciones del documento">
              <EstadoBadge estado={doc.estado} />
              {accion === null ? (
                <div className="documento-acciones__botones">
                  {/* Acciones adicionales (p. ej. emitir certificado): van antes de las del flujo de revisión. */}
                  {!anulado && accionesExtra}
                  {anulable ? (
                    <Button variant="secondary" onClick={() => abrir('anular')}>Anular documento</Button>
                  ) : null}
                  {puedeCrearOtro ? (
                    <Button
                      variant="primary"
                      onClick={() => certificadoParaReemplazo ? abrir('reemplazarCertificado') : void crearUnoNuevo()}
                      disabled={crearReporte.isPending}
                    >
                      Crear uno nuevo
                    </Button>
                  ) : null}
                  {gestionaPdf && aprobado && pdf.estado === 'GENERADO' ? (
                    <Button variant="secondary" onClick={() => void descargar()} disabled={pdfOcupado}>
                      <IconoDescargar />
                      Descargar PDF
                    </Button>
                  ) : null}
                  {gestionaPdf && aprobado && (pdf.estado === null || pdf.estado === 'ERROR') ? (
                    <Button variant={pdf.estado === 'ERROR' ? 'secondary' : 'primary'} onClick={() => void generarPdf()} disabled={pdfOcupado}>
                      Generar PDF
                    </Button>
                  ) : null}
                  {emitirCertificado ? (
                    <Button variant="primary" onClick={() => abrir('certificarEnBarra')}>Emitir certificado</Button>
                  ) : null}
                  {enRevision && revisa ? (
                    <Button variant="secondary" onClick={() => abrir('observar')}>
                      Observar documento
                    </Button>
                  ) : null}
                  {aprobable ? (
                    // Un botón deshabilitado no muestra su title en todos los navegadores: el motivo va en el envoltorio.
                    <span className="documento-acciones__envoltura" title={bloqueoAprobacion ?? undefined}>
                      <Button
                        variant="primary"
                        onClick={() => abrir('aprobar')}
                        disabled={conPendientes}
                        aria-describedby={bloqueoAprobacion ? 'doc-aprobar-bloqueo' : undefined}
                      >
                        {informeReabierto ? 'Volver a aprobar' : 'Aprobar documento'}
                      </Button>
                    </span>
                  ) : null}
                  {reabrible ? (
                    <Button variant="secondary" onClick={() => abrir('reabrir')}>
                      Reabrir para modificar
                    </Button>
                  ) : null}
                  {enviable ? (
                    <Button variant="primary" onClick={() => abrir('enviar')}>
                      Marcar como enviado
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </section>
          </div>
        )}
      />

      <div className="documento-page__body">
        <div className="documento-info">
          {accion === null ? (nota || (aprobable && bloqueoAprobacion) || mostrarNotaCertificado || notaAprobado || notaSinCertificado || notaReporte) && (
            <div className="documento-seccion">
              {aprobable && bloqueoAprobacion ? (
                <p id="doc-aprobar-bloqueo" className="documento-acciones__nota">
                  {bloqueoAprobacion}. Se podrá aprobar cuando lleguen todas las fotos y firmas.
                </p>
              ) : null}
              {nota ? <p className="documento-acciones__nota">{nota}</p> : null}
              {notaReporte ? <p className="documento-acciones__nota">{notaReporte}</p> : null}
              {notaAprobado ? <p className="documento-acciones__nota">{notaAprobado}</p> : null}
              {notaSinCertificado ? <p className="documento-acciones__nota">{notaSinCertificado}</p> : null}
              {mostrarNotaCertificado ? (
                <p className="documento-acciones__nota">
                  Para emitir el certificado, revise los requisitos en la sección Certificado de saneamiento.
                  {certificado?.motivoNoEmitible ? ` ${certificado.motivoNoEmitible}.` : null}
                </p>
              ) : null}
            </div>
          ) : accion !== 'certificarEnSeccion' ? (
            <div className="documento-seccion" ref={confirmacion} tabIndex={-1}>
              {accion === 'certificarEnBarra' ? formularioCertificado : accion === 'reemplazarCertificado' && certificadoParaReemplazo ? (
                <FormularioEmisionCertificado
                  informeId={certificadoParaReemplazo.informeId}
                  sugerencia={sugerenciaFechasCertificado(hoy, certificadoParaReemplazo.vigenciaDias)}
                  onCancelar={() => abrir(null)}
                  onEmitido={(mensaje, emitido) => {
                    abrir(null);
                    confirmarAccion(mensaje);
                    onAbrirDocumento?.(emitido.id);
                  }}
                  onError={informarError}
                />
              ) : accion === 'aprobar' ? (
                <div className="documento-confirmacion">
                  <label htmlFor="doc-motivo-aprobacion">Motivo (opcional)</label>
                  <textarea
                    id="doc-motivo-aprobacion"
                    rows={2}
                    maxLength={500}
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    placeholder="Puede dejar una nota para el historial…"
                  />
                  <div className="documento-confirmacion__botones">
                    <Button variant="secondary" onClick={() => abrir(null)} disabled={transicionar.isPending}>
                      Cancelar
                    </Button>
                    <Button variant="primary" onClick={() => confirmarSalida(
                      () => void cambiarEstado('APROBADO', 'Documento aprobado.', motivo),
                      { ambito: AMBITO_CONTENIDO, mensaje: 'Si aprueba el documento ahora se perderán las correcciones que no guardó.' },
                    )} disabled={transicionar.isPending}>
                      Confirmar aprobación
                    </Button>
                  </div>
                </div>
              ) : accion === 'observar' ? (
                <DialogoObservacion
                  textos={esInforme ? undefined : TEXTOS_OBSERVACION_SIN_INSPECCION}
                  enviando={transicionar.isPending}
                  errorMotivo={errorMotivo}
                  onConfirmar={(texto) => void cambiarEstado('OBSERVADO', esInforme
                    ? 'Documento observado: se devolvió al técnico para que lo corrija.' : 'Documento observado.', texto)}
                  onVolver={() => abrir(null)}
                />
              ) : accion === 'anular' ? (
                <DialogoObservacion
                  textos={TEXTOS_ANULACION}
                  minimo={1}
                  enviando={transicionar.isPending}
                  errorMotivo={errorMotivo}
                  onConfirmar={(texto) => void cambiarEstado('ANULADO', 'Documento anulado.', texto)}
                  onVolver={() => abrir(null)}
                />
              ) : accion === 'reabrir' ? (
                <DialogoReapertura
                  ayuda={esInforme ? AYUDA_REAPERTURA : 'El documento vuelve a Observado para que pueda anularlo. El PDF actual se conserva en el historial.'}
                  enviando={reabrirDocumento.isPending}
                  errorMotivo={errorMotivo}
                  onConfirmar={(motivo) => void reabrir(motivo)}
                  onVolver={() => abrir(null)}
                />
              ) : accion === 'enviar' ? (
                <div className="documento-confirmacion" role="dialog" aria-labelledby="doc-enviar-titulo">
                  <p id="doc-enviar-titulo" className="documento-confirmacion__titulo">
                    Marcar como enviado al cliente
                  </p>
                  <p className="documento-ayuda">
                    Confirme que ya entregó al cliente el PDF de {codigoDocumentoVisible(doc.codigo)}. El documento quedará como Enviado y no se podrá
                    deshacer.
                  </p>
                  <div className="documento-confirmacion__botones">
                    <Button variant="secondary" onClick={() => abrir(null)} disabled={transicionar.isPending}>
                      Volver
                    </Button>
                    <Button variant="primary" onClick={() => void cambiarEstado('ENVIADO', 'Documento marcado como enviado al cliente.')} disabled={transicionar.isPending}>
                      Confirmar envío
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <p className="documento-error" role="alert">
              {error}
            </p>
          ) : null}

          {revisa ? <SolicitudCorreccionAviso documentoId={id} /> : null}
          {correccionReporte && puedeCorregirReporte(rol, doc.tipo, doc.estado) ? (
            <CorregirReporteSeccion
              correccion={correccionReporte}
              observado={doc.estado === 'OBSERVADO'}
              hoy={hoy}
              regenerando={regenerarReporte.isPending}
              onCorregirInforme={onCorregirInforme && ((informe) => confirmarSalida(() => onCorregirInforme(informe)))}
              onAbrirInforme={verOtroDocumento}
              onRegenerar={regenerar}
            />
          ) : null}
          {observacion ? (
            <section className="documento-seccion documento-observacion" aria-labelledby="observacion-titulo">
              <h2 id="observacion-titulo">Última observación</h2>
              <p className="documento-observacion__motivo">{observacion.motivo}</p>
              <p className="documento-meta">
                {observacion.usuario} · {observacion.rol} · <span className="tabular">{momento(observacion.fecha)}</span>
              </p>
            </section>
          ) : null}

          <section className="documento-seccion" aria-labelledby="datos-titulo">
            <h2 id="datos-titulo">Datos del documento</h2>
            <dl className="documento-datos">
              <div>
                <dt>Tipo</dt>
                <dd>{ETIQUETA_TIPO[doc.tipo]}</dd>
              </div>
              <div>
                <dt>Cliente</dt>
                <dd>{doc.cliente}</dd>
              </div>
              <div>
                <dt>Sede</dt>
                <dd>{doc.proyecto}</dd>
              </div>
              <div>
                <dt>Fecha</dt>
                <dd className="tabular">
                  <time dateTime={doc.fecha}>{fechaCorta(doc.fecha)}</time>
                </dd>
              </div>
            </dl>
          </section>

          <CertificadoSeccion
            tipo={doc.tipo}
            certificado={certificado}
            datosCertificado={datosCertificado}
            accionEmision={accion === 'certificarEnSeccion' ? formularioCertificado : emitirCertificado && accion === null ? (
              <Button variant="primary" onClick={() => abrir('certificarEnSeccion')}>Emitir certificado</Button>
            ) : null}
            onAbrirDocumento={verOtroDocumento}
          />

          <div className="documento-info__secundario">
            <section className="documento-seccion" aria-labelledby="historial-titulo">
              <h2 id="historial-titulo">Historial</h2>
              <ol className="documento-historial" aria-label="Historial de estados">
                {historial.map((e, i) => (
                  <li key={`${e.fecha}-${i}`} className={`documento-historial__item documento-historial__item--${e.estadoNuevo.toLowerCase()}`}>
                    <span className="documento-historial__cambio">
                      {/* Sin cambio de estado (p. ej. un reporte regenerado en revisión) se muestra solo el estado. */}
                      {e.estadoAnterior && e.estadoAnterior !== e.estadoNuevo
                        ? `${ETIQUETA_ESTADO[e.estadoAnterior]} → ${ETIQUETA_ESTADO[e.estadoNuevo]}`
                        : ETIQUETA_ESTADO[e.estadoNuevo]}
                    </span>
                    <span className="documento-meta">
                      {e.usuario} · {e.rol} ·{' '}
                      <time className="tabular" dateTime={e.fecha}>
                        {momento(e.fecha)}
                      </time>
                    </span>
                    {e.motivo ? <span className="documento-motivo">{fechasLegibles(e.motivo)}</span> : null}
                  </li>
                ))}
              </ol>
            </section>

            <CorreccionesContenidoSeccion id={id} habilitada={revisa && esInforme && inspeccionId !== null} momento={momento} />

            <EvidenciasSeccion evidencias={evidencias} momento={momento} />

            <VersionesPdfSeccion
              versiones={versionesPdf}
              puedeDescargar={gestionaPdf}
              ocupado={descargarPdfVersion.isPending}
              onDescargar={(version) => void descargarVersion(version)}
              momento={momento}
            />
          </div>
        </div>

        {conVistasInforme ? (
          <div className="documento-contenido-columna">
            <Pestanas
              etiqueta={esInforme ? 'Vistas del informe' : 'Vistas del reporte'}
              prefijo="documento"
              pestanas={[
                { id: 'contenido', etiqueta: esInforme ? 'Contenido y edición' : 'Contenido' },
                { id: 'previa', etiqueta: 'Vista previa PDF (borrador)' },
              ]}
              activa={verPdf ? 'previa' : 'contenido'}
              onElegir={(vista) => cambiarVista(vista === 'previa')}
            />
            {/* El formulario sigue montado al cambiar de vista para conservar los cambios sin guardar. */}
            <div id="documento-panel-contenido" role="tabpanel" aria-labelledby="documento-tab-contenido" hidden={verPdf}>
              <div className="documento-contenido-columna">
                {contenido ?? <p className="documento-meta">El informe no tiene contenido editable disponible.</p>}
              </div>
            </div>
            <div id="documento-panel-previa" role="tabpanel" aria-labelledby="documento-tab-previa" hidden={!verPdf}>
              {verPdf || previaMontada === id ? mostrarPdf : null}
            </div>
          </div>
        ) : mostrarContenido ? (
          <div className="documento-contenido-columna">
            {aprobado || conVistaPrevia ? mostrarPdf : null}
            {contenido}
          </div>
        ) : !anulado && mostrarPdf}
      </div>
    </div>
  );
}

function Volver({ onVolver }: { onVolver: () => void }) {
  return (
    <button type="button" className="documento-volver" onClick={onVolver} aria-label="Volver a Documentos">
      <IconoVolver />
      Documentos
    </button>
  );
}
