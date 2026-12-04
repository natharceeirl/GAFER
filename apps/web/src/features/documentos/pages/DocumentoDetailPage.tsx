import { useState } from 'react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { StateStamp } from '../../../shared/ui/molecules/StateStamp';
import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import type { Rol } from '../../auth/model/roles';
import {
  useDescargarPdf,
  useDescargarPdfVersion,
  useDocumento,
  useReabrirDocumento,
  useSolicitarPdf,
  useTransicionarDocumento,
} from '../api/use-documentos';
import { CargandoDocumentos, ErrorLecturaDocumentos } from '../components/EstadoConsultaDocumentos';
import { ETIQUETA_ESTADO } from '../components/EstadoBadge';
import { DialogoObservacion, type TextosDialogoMotivo } from '../components/DialogoObservacion';
import { VersionesPdfSeccion } from '../components/VersionesPdfSeccion';
import { EvidenciasSeccion } from '../components/EvidenciasSeccion';
import { PdfDocumentoSeccion } from '../components/PdfDocumentoSeccion';
import { CertificadoSeccion } from '../components/CertificadoSeccion';
import { guardarArchivo as guardarArchivoNavegador } from '../model/descarga';
import {
  etiquetaTipoDocumento,
  puedeGenerarPdf,
  puedeGestionarPdf,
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
}

type Accion = 'aprobar' | 'observar' | 'enviar' | 'reabrir';

const TEXTOS_REAPERTURA: TextosDialogoMotivo = {
  titulo: 'Reabrir el documento aprobado',
  etiqueta: 'Motivo de la modificación',
  ayuda:
    'Queda en el historial y en la auditoría. El documento vuelve a Observado con el mismo número; el PDF actual se conserva como versión anterior.',
  placeholder: 'Qué se debe modificar y por qué…',
  confirmar: 'Confirmar reapertura',
};

const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-PE');

/**
 * Revisión de un documento: datos, historial de estados, aprobación u observación (en revisión), PDF y envío al
 * cliente (aprobado con PDF emitido). Observar exige motivo y devuelve el documento al técnico (GAF-48). Solo el
 * Administrador modifica un aprobado: lo reabre con motivo y el PDF emitido queda como versión anterior (GAF-51).
 */
export function DocumentoDetailPage({ id, rol, onVolver, guardarArchivo = guardarArchivoNavegador, onAbrirDocumento }: DocumentoDetailPageProps) {
  const consulta = useDocumento(id);
  const transicionar = useTransicionarDocumento();
  const solicitarPdf = useSolicitarPdf();
  const descargarPdf = useDescargarPdf();
  const reabrirDocumento = useReabrirDocumento();
  const descargarPdfVersion = useDescargarPdfVersion();

  const [accion, setAccion] = useState<Accion | null>(null);
  const [motivo, setMotivo] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorMotivo, setErrorMotivo] = useState<string | undefined>(undefined);
  const [animar, setAnimar] = useState(false);

  const volver = <Volver onVolver={onVolver} />;

  if (consulta.isPending) {
    return (
      <div className="documento-page">
        <TicketHeader code="Documento" title="Detalle del documento" meta="Datos, historial y PDF" action={volver} />
        <div className="documento-page__body">
          <CargandoDocumentos mensaje="Cargando documento…" />
        </div>
      </div>
    );
  }

  if (consulta.isError) {
    return (
      <div className="documento-page">
        <TicketHeader code="Documento" title="Detalle del documento" meta="Datos, historial y PDF" action={volver} />
        <div className="documento-page__body">
          <ErrorLecturaDocumentos error={consulta.error} recurso="este documento" onReintentar={() => void consulta.refetch()} />
        </div>
      </div>
    );
  }

  const { fila: doc, historial, pdf, versionesPdf, evidencias, certificado, datosCertificado } = consulta.data;
  // GAF-39: el PDF aprobado es inmutable; con fotos o firmas pendientes el API rechaza la aprobación (409).
  const conPendientes = evidencias.pendientes > 0;
  const gestionaPdf = puedeGestionarPdf(rol);
  const revisa = puedeRevisarDocumento(rol);
  const observacion = ultimaObservacion(historial);

  function abrir(nueva: Accion | null) {
    setAccion(nueva);
    setError(null);
    setErrorMotivo(undefined);
  }

  async function cambiarEstado(nuevoEstado: 'APROBADO' | 'OBSERVADO' | 'ENVIADO', mensaje: string, motivoTransicion?: string) {
    setError(null);
    setErrorMotivo(undefined);
    setAviso(null);
    try {
      await transicionar.mutateAsync({ id, nuevoEstado, motivo: motivoTransicion });
      setAccion(null);
      setMotivo('');
      setAviso(mensaje);
      setAnimar(true);
      window.setTimeout(() => setAnimar(false), 260);
    } catch (e) {
      const deMotivo = e instanceof ErrorApi ? e.campos.motivo : undefined;
      if (deMotivo) setErrorMotivo(deMotivo);
      else setError(mensajeDeError(e));
    }
  }

  async function reabrir(motivoReapertura: string) {
    setError(null);
    setErrorMotivo(undefined);
    setAviso(null);
    try {
      await reabrirDocumento.mutateAsync({ id, motivo: motivoReapertura });
      setAccion(null);
      setAviso('Documento reabierto para modificar: el PDF anterior se conserva y la nueva aprobación emitirá otro.');
      setAnimar(true);
      window.setTimeout(() => setAnimar(false), 260);
    } catch (e) {
      const deMotivo = e instanceof ErrorApi ? e.campos.motivo : undefined;
      if (deMotivo) setErrorMotivo(deMotivo);
      else setError(mensajeDeError(e));
    }
  }

  async function descargarVersion(version: number) {
    setError(null);
    setAviso(null);
    try {
      guardarArchivo(await descargarPdfVersion.mutateAsync({ id, version }), `${doc.codigo}-v${version}.pdf`);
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
      guardarArchivo(await descargarPdf.mutateAsync(id), `${doc.codigo}.pdf`);
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  const enRevision = doc.estado === 'ENVIADO_A_REVISION';
  const enviable = revisa && puedeMarcarEnviado(doc.estado, pdf);
  const reabrible = puedeReabrirDocumento(rol, doc.estado, pdf);

  return (
    <div className="documento-page">
      <TicketHeader code={doc.codigo} title={`${doc.cliente} · ${doc.proyecto}`} meta={`${etiquetaTipoDocumento(doc.tipo)} · ${doc.fecha}`} action={volver} />

      <div className="documento-page__body">
        <div className="documento-estado-actual">
          <StateStamp estado={doc.estado} animate={animar} />
        </div>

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

        {doc.estado === 'BORRADOR' || doc.estado === 'CERRADO' ? (
          <p className="documento-nota">El técnico todavía no lo ha enviado a revisión. Aparecerá para aprobar cuando lo envíe desde la app Android.</p>
        ) : null}
        {doc.estado === 'OBSERVADO' ? (
          <p className="documento-nota">Se devolvió al técnico para que lo corrija. Volverá a Documentos en revisión cuando lo cierre de nuevo desde la app.</p>
        ) : null}

        {observacion ? (
          <section className="documento-seccion documento-observacion" aria-labelledby="observacion-titulo">
            <h2 id="observacion-titulo">Última observación</h2>
            <p className="documento-observacion__motivo">{observacion.motivo}</p>
            <p className="documento-historial__meta">
              {observacion.usuario} · {observacion.rol} · <span className="tabular">{fechaHora(observacion.fecha)}</span>
            </p>
          </section>
        ) : null}

        <section className="documento-seccion" aria-labelledby="datos-titulo">
          <h2 id="datos-titulo">Datos del documento</h2>
          <dl className="documento-datos">
            <div>
              <dt>Cliente</dt>
              <dd>{doc.cliente}</dd>
            </div>
            <div>
              <dt>Sede</dt>
              <dd>{doc.proyecto}</dd>
            </div>
            <div>
              <dt>Tipo</dt>
              <dd>{etiquetaTipoDocumento(doc.tipo)}</dd>
            </div>
            <div>
              <dt>Fecha</dt>
              <dd className="tabular">{doc.fecha}</dd>
            </div>
          </dl>
        </section>

        <CertificadoSeccion
          documentoId={id}
          tipo={doc.tipo}
          rol={rol}
          certificado={certificado}
          datosCertificado={datosCertificado}
          onAbrirDocumento={onAbrirDocumento}
        />

        <section className="documento-seccion" aria-labelledby="historial-titulo">
          <h2 id="historial-titulo">Historial</h2>
          <ol className="documento-historial" aria-label="Historial de estados">
            {historial.map((e, i) => (
              <li key={`${e.fecha}-${i}`} className="documento-historial__item">
                <span className="documento-historial__cambio">
                  {e.estadoAnterior ? `${ETIQUETA_ESTADO[e.estadoAnterior]} → ${ETIQUETA_ESTADO[e.estadoNuevo]}` : ETIQUETA_ESTADO[e.estadoNuevo]}
                </span>
                <span className="documento-historial__meta">
                  {e.usuario} · {e.rol} · <span className="tabular">{fechaHora(e.fecha)}</span>
                </span>
                {e.motivo ? <span className="documento-historial__motivo">{e.motivo}</span> : null}
              </li>
            ))}
          </ol>
        </section>

        <EvidenciasSeccion evidencias={evidencias} />

        <PdfDocumentoSeccion
          pdf={pdf}
          aprobado={puedeGenerarPdf(doc.estado)}
          puedeGestionar={gestionaPdf}
          ocupado={solicitarPdf.isPending || descargarPdf.isPending}
          onGenerar={() => void generarPdf()}
          onDescargar={() => void descargar()}
        />

        <VersionesPdfSeccion
          versiones={versionesPdf}
          puedeDescargar={gestionaPdf}
          ocupado={descargarPdfVersion.isPending}
          onDescargar={(version) => void descargarVersion(version)}
        />

        {enRevision || enviable || reabrible ? (
          <section className="documento-acciones" aria-label="Acciones del documento">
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
                enviando={transicionar.isPending}
                errorMotivo={errorMotivo}
                onConfirmar={(texto) => void cambiarEstado('OBSERVADO', 'Documento observado: se devolvió al técnico para que lo corrija.', texto)}
                onVolver={() => abrir(null)}
              />
            ) : accion === 'reabrir' ? (
              <DialogoObservacion
                textos={TEXTOS_REAPERTURA}
                enviando={reabrirDocumento.isPending}
                errorMotivo={errorMotivo}
                onConfirmar={(texto) => void reabrir(texto)}
                onVolver={() => abrir(null)}
              />
            ) : accion === 'enviar' ? (
              <div className="documento-confirmacion" role="dialog" aria-labelledby="doc-enviar-titulo">
                <p id="doc-enviar-titulo" className="documento-confirmacion__titulo">
                  Marcar como enviado al cliente
                </p>
                <p className="documento-ayuda">
                  Confirme que ya entregó al cliente el PDF de {doc.codigo}. El documento quedará como Enviado y no se podrá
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
            ) : (
              <div className="documento-acciones__botones">
                {enRevision && revisa ? (
                  <Button variant="secondary" onClick={() => abrir('observar')}>
                    Observar documento
                  </Button>
                ) : null}
                {enRevision ? (
                  <Button variant="primary" onClick={() => abrir('aprobar')} disabled={conPendientes}>
                    Aprobar documento
                  </Button>
                ) : null}
                {enRevision && conPendientes ? (
                  <span className="documento-acciones__nota">Se podrá aprobar cuando lleguen todas las fotos y firmas.</span>
                ) : null}
                {enviable ? (
                  <Button variant="primary" onClick={() => abrir('enviar')}>
                    Marcar como enviado
                  </Button>
                ) : null}
                {reabrible ? (
                  <Button variant="secondary" onClick={() => abrir('reabrir')}>
                    Reabrir para modificar
                  </Button>
                ) : null}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}

function Volver({ onVolver }: { onVolver: () => void }) {
  return (
    <button type="button" className="documento-volver" onClick={onVolver}>
      ← Documentos
    </button>
  );
}
