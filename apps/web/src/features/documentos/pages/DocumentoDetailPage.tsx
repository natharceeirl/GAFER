import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { EstadoDocumento } from '@gafer/contracts';
import { admiteVistaPrevia, codigoDocumentoVisible, sugerenciaFechasCertificado } from '@gafer/contracts';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { Button } from '../../../shared/ui/atoms/Button';
import { fechaCorta, fechaLocal } from '../../../shared/lib/fecha';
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
import { IconoVolver } from '../components/Iconos';
import { DialogoObservacion, type TextosDialogoMotivo } from '../components/DialogoObservacion';
import { DialogoReapertura, type MotivoReapertura } from '../components/DialogoReapertura';
import { VersionesPdfSeccion } from '../components/VersionesPdfSeccion';
import { EvidenciasSeccion } from '../components/EvidenciasSeccion';
import { PdfDocumentoSeccion } from '../components/PdfDocumentoSeccion';
import { ContenidoInformeSeccion } from '../components/ContenidoInformeSeccion';
import { CorreccionesContenidoSeccion } from '../components/CorreccionesContenidoSeccion';
import { CorregirReporteSeccion } from '../components/CorregirReporteSeccion';
import { SeleccionPdfSeccion } from '../components/SeleccionPdfSeccion';
import { SolicitudCorreccionAviso } from '../../estadisticas/components/SolicitudCorreccionAviso';
import { CertificadoSeccion, EmitirCertificadoAccion } from '../components/CertificadoSeccion';
import { guardarArchivo as guardarArchivoNavegador } from '../model/descarga';
import { momentoLima } from '../model/momento';
import {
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
  /** Spec §4: abre el Mapa Murino en el cliente, la sede y la visita de un reporte de roedores. */
  onAbrirMapaMurino?: (seleccion: { clienteId: string; proyectoId: string; visitaId: string }) => void;
  /** Spec §4: el informe se abrió para corregirlo desde su reporte de roedores: entra directo a editar el contenido. */
  editarContenidoAlAbrir?: boolean;
}

type Accion = 'aprobar' | 'observar' | 'enviar' | 'reabrir' | 'anular';

const AYUDA_REAPERTURA =
  'Queda en el historial y en la auditoría. El documento vuelve a Observado con el mismo número; el PDF actual se conserva como versión anterior.';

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
 * Alto de la franja superior (TicketHeader) como `--alto-cabecera` en la página: la barra de acciones y el visor se
 * quedan fijos justo debajo aunque el título ocupe dos líneas.
 */
function useAltoCabecera() {
  const pagina = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const raiz = pagina.current;
    const cabecera = raiz?.querySelector('.ticket-header');
    if (!raiz || !cabecera || typeof ResizeObserver === 'undefined') return undefined;
    const medir = () => raiz.style.setProperty('--alto-cabecera', `${Math.ceil(cabecera.getBoundingClientRect().height)}px`);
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
 * En pantalla ancha va en dos columnas: la información con la barra de acciones fija a la izquierda y el PDF a la
 * derecha.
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
  onAbrirMapaMurino,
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

  const [accion, setAccion] = useState<Accion | null>(null);
  const [motivo, setMotivo] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorMotivo, setErrorMotivo] = useState<string | undefined>(undefined);
  const pagina = useAltoCabecera();
  const hoy = fechaLocal();
  const momento = (iso: string) => momentoLima(iso, hoy);

  const volver = <Volver onVolver={onVolver} />;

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

  const { fila: doc, historial, pdf, versionesPdf, evidencias, certificado, datosCertificado, inspeccionId, origenReporte, correccionReporte } =
    consulta.data;
  // GAF-39: el PDF aprobado es inmutable; con fotos o firmas pendientes el API rechaza la aprobación (409).
  const conPendientes = evidencias.pendientes > 0;
  const anulado = doc.estado === 'ANULADO';
  const esInforme = doc.tipo === 'INFORME';
  const gestionaPdf = !anulado && puedeGestionarPdf(rol);
  const revisa = puedeRevisarDocumento(rol);
  const observacion = ultimaObservacion(historial);
  const mostrarContenido = !anulado && revisa && inspeccionId !== null && pdf.estado !== 'GENERADO';
  // Spec §8.3: el reporte de roedores en revisión se revisa en su vista previa (borrador). La sección del PDF se muestra
  // siempre que la admita, con o sin la columna de contenido.
  const conVistaPrevia = gestionaPdf && admiteVistaPrevia(doc.tipo, doc.estado);
  const mostrarPdf = (
    <PdfDocumentoSeccion
      id={id}
      codigo={codigoDocumentoVisible(doc.codigo)}
      pdf={pdf}
      aprobado={puedeGenerarPdf(doc.estado)}
      puedeGestionar={gestionaPdf}
      vistaPrevia={conVistaPrevia}
      actualizarVistaPrevia={regeneraciones}
      momento={momento}
      ocupado={solicitarPdf.isPending || descargarPdf.isPending}
      onGenerar={() => void generarPdf()}
      onDescargar={() => void descargar()}
    />
  );

  function abrir(nueva: Accion | null) {
    setAccion(nueva);
    setError(null);
    setErrorMotivo(undefined);
  }

  async function cambiarEstado(nuevoEstado: EstadoDocumento, mensaje: string, motivoTransicion?: string) {
    setError(null);
    setErrorMotivo(undefined);
    setAviso(null);
    try {
      await transicionar.mutateAsync({ id, nuevoEstado, motivo: motivoTransicion });
      setAccion(null);
      setMotivo('');
      setAviso(mensaje);
    } catch (e) {
      const deMotivo = e instanceof ErrorApi ? e.campos.motivo : undefined;
      if (deMotivo) setErrorMotivo(deMotivo);
      else setError(mensajeDeError(e));
    }
  }

  async function reabrir(motivoReapertura: MotivoReapertura) {
    setError(null);
    setErrorMotivo(undefined);
    setAviso(null);
    try {
      await reabrirDocumento.mutateAsync({ id, ...motivoReapertura });
      setAccion(null);
      setAviso(esInforme
        ? 'Documento reabierto para modificar: el PDF anterior se conserva y la nueva aprobación emitirá otro.'
        : 'Documento reabierto. Ahora puede anularlo para crear uno nuevo.');
    } catch (e) {
      const deMotivo = e instanceof ErrorApi ? (e.campos.motivoCatalogo ?? e.campos.detalle) : undefined;
      if (deMotivo) setErrorMotivo(deMotivo);
      else setError(mensajeDeError(e));
    }
  }

  async function crearUnoNuevo() {
    setError(null);
    setAviso(null);
    try {
      const nuevo = origenReporte ? await crearReporte.mutateAsync(origenReporte) : null;
      if (nuevo) {
        setAviso(nuevo.codigo ? `Documento ${nuevo.codigo} creado.` : 'Documento creado. Recibirá su número al aprobarlo.');
        onAbrirDocumento?.(nuevo.id);
      }
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  async function regenerar(): Promise<boolean> {
    setError(null);
    setAviso(null);
    try {
      await regenerarReporte.mutateAsync(id);
      setRegeneraciones((n) => n + 1);
      setAviso('Reporte regenerado con los datos actuales del mapa murino. La vista previa se actualizó.');
      return true;
    } catch (e) {
      setError(mensajeDeError(e));
      return false;
    }
  }

  async function descargarVersion(version: number) {
    setError(null);
    setAviso(null);
    try {
      guardarArchivo(await descargarPdfVersion.mutateAsync({ id, version }), `${nombrePdf(doc)}-v${version}.pdf`);
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  async function generarPdf() {
    setError(null);
    setAviso(null);
    try {
      await solicitarPdf.mutateAsync(id);
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  async function descargar() {
    setError(null);
    setAviso(null);
    try {
      guardarArchivo(await descargarPdf.mutateAsync(id), `${nombrePdf(doc)}.pdf`);
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  const enRevision = doc.estado === 'ENVIADO_A_REVISION';
  const enviable = revisa && puedeMarcarEnviado(doc.estado, pdf);
  const reabrible = puedeReabrirDocumento(rol, doc.estado, pdf);
  const anulable = !esInforme && revisa && doc.estado === 'OBSERVADO';
  const puedeCrearOtro = anulado && revisa && (origenReporte || datosCertificado);
  const bloqueoAprobacion = motivoAprobacionBloqueada(evidencias);
  const nota =
    doc.estado === 'BORRADOR' || doc.estado === 'CERRADO'
      ? 'El técnico todavía no lo ha enviado a revisión. Aparecerá para aprobar cuando lo envíe desde la app Android.'
      : doc.estado === 'OBSERVADO'
        ? esInforme
          ? 'Se devolvió al técnico para que lo corrija. Volverá a Documentos en revisión cuando lo cierre de nuevo desde la app.'
          : doc.tipo === 'REPORTE' && correccionReporte
            ? 'Corrija el reporte y regénerelo para devolverlo a revisión, o anúlelo y cree uno nuevo con los datos de su origen.'
            : 'Puede anular este documento y crear uno nuevo con los datos de su origen.'
        : null;

  return (
    <div className="documento-page" ref={pagina}>
      <TicketHeader
        code={codigoDocumentoVisible(doc.codigo)}
        title={`${doc.cliente} · ${doc.proyecto}`}
        meta={`${ETIQUETA_TIPO[doc.tipo]} · ${fechaCorta(doc.fecha, hoy)}`}
        action={volver}
      />

      <div className="documento-page__body">
        <div className="documento-info">
          <section className="documento-acciones" aria-label="Acciones del documento">
            <div className="documento-acciones__fila">
              <EstadoBadge estado={doc.estado} />
              {accion === null ? (
                <div className="documento-acciones__botones">
                  {/* Acciones adicionales (p. ej. emitir certificado): van antes de las del flujo de revisión. */}
                  {!anulado && accionesExtra}
                  {anulable ? (
                    <Button variant="secondary" onClick={() => abrir('anular')}>Anular documento</Button>
                  ) : null}
                  {puedeCrearOtro && datosCertificado && !origenReporte ? (
                    // Spec §4, §7.3: el certificado de reemplazo también lleva las fechas que ingresa quien lo emite.
                    <EmitirCertificadoAccion
                      informeId={datosCertificado.informeId}
                      etiqueta="Crear uno nuevo"
                      sugerencia={sugerenciaFechasCertificado(hoy, datosCertificado.vigenciaDias)}
                      onEmitido={(mensaje, emitido) => {
                        setError(null);
                        setAviso(mensaje);
                        onAbrirDocumento?.(emitido.id);
                      }}
                      onError={(mensaje) => {
                        setAviso(null);
                        setError(mensaje);
                      }}
                    />
                  ) : puedeCrearOtro ? (
                    <Button variant="primary" onClick={() => void crearUnoNuevo()} disabled={crearReporte.isPending}>
                      Crear uno nuevo
                    </Button>
                  ) : null}
                  {doc.tipo === 'INFORME' && puedeEmitirCertificado(rol, certificado) ? (
                    <EmitirCertificadoAccion
                      informeId={id}
                      sugerencia={certificado?.sugerencia}
                      onEmitido={(mensaje) => {
                        setError(null);
                        setAviso(mensaje);
                      }}
                      onError={(mensaje) => {
                        setAviso(null);
                        setError(mensaje);
                      }}
                    />
                  ) : null}
                  {enRevision && revisa ? (
                    <Button variant="secondary" onClick={() => abrir('observar')}>
                      Observar documento
                    </Button>
                  ) : null}
                  {enRevision ? (
                    // Un botón deshabilitado no muestra su title en todos los navegadores: el motivo va en el envoltorio.
                    <span className="documento-acciones__envoltura" title={bloqueoAprobacion ?? undefined}>
                      <Button
                        variant="primary"
                        onClick={() => abrir('aprobar')}
                        disabled={conPendientes}
                        aria-describedby={bloqueoAprobacion ? 'doc-aprobar-bloqueo' : undefined}
                      >
                        Aprobar documento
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
            </div>

            {accion === null && enRevision && bloqueoAprobacion ? (
              <p id="doc-aprobar-bloqueo" className="documento-acciones__nota">
                {bloqueoAprobacion}. Se podrá aprobar cuando lleguen todas las fotos y firmas.
              </p>
            ) : null}
            {accion === null && nota ? <p className="documento-acciones__nota">{nota}</p> : null}

            {accion === 'aprobar' ? (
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
                  <Button variant="primary" onClick={() => void cambiarEstado('APROBADO', 'Documento aprobado.', motivo)} disabled={transicionar.isPending}>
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
          </section>

          {aviso ? (
            <p className="documento-aviso" role="status">
              {aviso}
            </p>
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
              onCorregirInforme={onCorregirInforme}
              onAbrirInforme={onAbrirDocumento}
              onAbrirMapa={
                onAbrirMapaMurino
                  ? () => onAbrirMapaMurino({ clienteId: doc.clienteId, proyectoId: correccionReporte.proyectoId, visitaId: correccionReporte.visitaId })
                  : undefined
              }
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
                  <time dateTime={doc.fecha}>{fechaCorta(doc.fecha, hoy)}</time>
                </dd>
              </div>
            </dl>
          </section>

          <CertificadoSeccion
            tipo={doc.tipo}
            certificado={certificado}
            datosCertificado={datosCertificado}
            onAbrirDocumento={onAbrirDocumento}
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
                    {e.motivo ? <span className="documento-motivo">{e.motivo}</span> : null}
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

        {mostrarContenido ? (
          <div className="documento-contenido-columna">
            {puedeGenerarPdf(doc.estado) || conVistaPrevia ? mostrarPdf : null}
            <ContenidoInformeSeccion key={id} id={id} hoy={hoy} momento={momento} editarAlAbrir={editarContenidoAlAbrir && esInforme} />
            {esInforme ? <SeleccionPdfSeccion key={`seleccion-${id}`} id={id} momento={momento} /> : null}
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
