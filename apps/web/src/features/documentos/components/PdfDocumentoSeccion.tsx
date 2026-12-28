import { useState } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import { usePdfParaVer } from '../api/use-documentos';
import { useCoincideMedia } from '../lib/use-coincide-media';
import { useUrlDeBlob } from '../lib/use-url-de-blob';
import { etiquetaPdf, type PdfApi } from '../model/documento-mapper';
import { IconoDescargar, IconoDocumento, IconoPestana } from './Iconos';
import { VistaPreviaBorrador } from './VistaPreviaBorrador';

const CLASE: Record<string, string> = {
  PENDIENTE: 'badge badge--amarillo',
  GENERANDO: 'badge badge--amarillo',
  GENERADO: 'badge badge--verde',
  ERROR: 'badge badge--rojo',
};

/** Ancho desde el que la página va en dos columnas y el visor se muestra sin pedirlo (igual que en el CSS). */
export const CONSULTA_DOS_COLUMNAS = '(min-width: 1180px)';

interface Props {
  /** Documento cuyo PDF se muestra en el visor. */
  id: string;
  codigo: string;
  pdf: PdfApi;
  /** El documento ya está aprobado: solo entonces existe un informe definitivo. */
  aprobado: boolean;
  /** El rol puede generar, reintentar, ver y descargar. */
  puedeGestionar: boolean;
  /** Spec §8.3: reporte en revisión u observado: se ofrece la vista previa (borrador), porque el PDF final aún no existe. */
  vistaPrevia?: boolean;
  /** Spec §4: cambia cada vez que se regenera el reporte; entonces se pide una vista previa nueva. */
  actualizarVistaPrevia?: number;
  /** Da formato a un instante (fecha y hora de Lima). */
  momento: (iso: string) => string;
  ocupado: boolean;
  onGenerar: () => void;
  onDescargar: () => void;
}

/**
 * PDF del documento: estado de la generación asíncrona, sus acciones (generar/reintentar, descargar, abrir en otra
 * pestaña) y un visor en la misma página. El API exige el token, así que el visor muestra el archivo descargado como
 * Blob mediante una URL de objeto que se libera al salir. En pantalla ancha se carga solo; en el teléfono, a pedido.
 */
export function PdfDocumentoSeccion({ id, codigo, pdf, aprobado, puedeGestionar, vistaPrevia = false, actualizarVistaPrevia = 0, momento, ocupado, onGenerar, onDescargar }: Props) {
  const enCurso = pdf.estado === 'PENDIENTE' || pdf.estado === 'GENERANDO';
  const conVisor = aprobado && puedeGestionar && pdf.estado === 'GENERADO';
  const ancho = useCoincideMedia(CONSULTA_DOS_COLUMNAS);
  const [desplegado, setDesplegado] = useState(false);
  const visible = conVisor && (ancho || desplegado);
  const archivo = usePdfParaVer(id, pdf.generadoAt, visible);
  const url = useUrlDeBlob(visible ? archivo.data : null);

  return (
    <section className="documento-seccion documento-pdf" aria-labelledby="pdf-titulo">
      <div className="documento-pdf__cabecera">
        <h2 id="pdf-titulo">PDF del documento</h2>
        {aprobado ? <span className={pdf.estado ? CLASE[pdf.estado] : 'badge badge--sin-color'}>{etiquetaPdf(pdf.estado)}</span> : null}
      </div>

      {!aprobado ? (
        vistaPrevia && puedeGestionar ? (
          <VistaPreviaBorrador id={id} codigo={codigo} actualizar={actualizarVistaPrevia} />
        ) : (
          <p className="documento-pdf__nota">Se genera cuando el documento está aprobado.</p>
        )
      ) : (
        <>
          {pdf.estado === 'GENERADO' && pdf.generadoAt ? (
            <p className="documento-pdf__nota">
              Generado: <span className="tabular">{momento(pdf.generadoAt)}</span>
            </p>
          ) : null}
          {enCurso ? <p className="documento-pdf__nota">El PDF se está preparando. Esta pantalla se actualiza sola.</p> : null}
          {pdf.estado === 'ERROR' && pdf.error ? <p className="documento-pdf__error">{pdf.error}</p> : null}

          {puedeGestionar && (pdf.estado === 'GENERADO' || pdf.estado === null || pdf.estado === 'ERROR') ? (
            <div className="documento-pdf__acciones">
              {pdf.estado === 'GENERADO' ? (
                <>
                  <Button variant="secondary" onClick={onDescargar} disabled={ocupado}>
                    <IconoDescargar />
                    Descargar PDF
                  </Button>
                  {url ? (
                    <a className="documento-pdf__pestana" href={url} target="_blank" rel="noopener noreferrer">
                      <IconoPestana />
                      Abrir en pestaña nueva
                    </a>
                  ) : null}
                  {!ancho ? (
                    <Button variant="secondary" aria-expanded={desplegado} aria-controls="documento-pdf-visor" onClick={() => setDesplegado((d) => !d)}>
                      <IconoDocumento />
                      {desplegado ? 'Ocultar PDF' : 'Ver PDF'}
                    </Button>
                  ) : null}
                </>
              ) : (
                <Button variant={pdf.estado === 'ERROR' ? 'secondary' : 'primary'} onClick={onGenerar} disabled={ocupado}>
                  Generar PDF
                </Button>
              )}
            </div>
          ) : null}
        </>
      )}

      {visible ? (
        <div id="documento-pdf-visor" className="documento-pdf__marco">
          {url ? (
            <iframe className="documento-pdf__visor" src={`${url}#view=FitH`} title={`Vista previa de ${codigo}`} />
          ) : archivo.isError ? (
            <p className="documento-pdf__vacio">No se pudo cargar la vista previa. Puede descargar el PDF o intentarlo de nuevo más tarde.</p>
          ) : (
            <p className="documento-pdf__vacio" role="status">
              Cargando el PDF…
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
