import { useId, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ImagenInforme } from '@gafer/contracts';
import { ErrorApi } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { documentosKeys, useEvidenciaInforme } from '../api/use-documentos';
import { useUrlDeBlob } from '../lib/use-url-de-blob';
import { ErrorLecturaDocumentos } from './EstadoConsultaDocumentos';

interface Props {
  documentoId: string;
  imagen: ImagenInforme;
  momento: (iso: string) => string;
  /** Controles bajo la miniatura (por ejemplo, para elegirla para el PDF). */
  children?: ReactNode;
}

export function ImagenInformeMiniatura({ documentoId, imagen, momento, children }: Props) {
  const cliente = useQueryClient();
  const archivo = useEvidenciaInforme(documentoId, imagen.id, !imagen.soloPendiente);
  const url = useUrlDeBlob(archivo.data);
  const [falloUrl, setFalloUrl] = useState<string | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const miniatura = useRef<HTMLButtonElement>(null);
  const titulo = useId();

  const disponible = !imagen.soloPendiente && url && url !== falloUrl;
  const pendiente = imagen.pendiente && archivo.error instanceof ErrorApi && archivo.error.tipo === 'no-encontrado';
  const reintentar = async () => {
    const recibida = !imagen.soloPendiente && (await archivo.refetch()).isSuccess;
    if (imagen.soloPendiente || (recibida && imagen.pendiente)) {
      // El detalle comprueba la recepción y actualiza el bloqueo de aprobación.
      await cliente.invalidateQueries({ queryKey: documentosKeys.detalle(documentoId), exact: true });
      if (imagen.tipo === 'SIGNATURE') {
        await cliente.invalidateQueries({ queryKey: documentosKeys.contenido(documentoId), exact: true });
      }
    }
  };

  return (
    <li className="contenido-informe__evidencia">
      <div>
        <strong>{imagen.etiqueta}</strong>
        {imagen.capturadaEn ? (
          <time className="documento-meta" dateTime={imagen.capturadaEn}>{momento(imagen.capturadaEn)}</time>
        ) : null}
      </div>
      {disponible ? (
        <>
          <button
            type="button"
            ref={miniatura}
            className="contenido-informe__miniatura"
            aria-label={`Ampliar ${imagen.etiqueta.toLowerCase()}`}
            aria-haspopup="dialog"
            onClick={() => {
              dialogo.current?.showModal();
              dialogo.current?.querySelector('button')?.focus();
            }}
          >
            <img src={url} alt="" onError={() => setFalloUrl(url)} />
          </button>
          <dialog
            className="contenido-informe__dialogo"
            ref={dialogo}
            aria-labelledby={titulo}
            onClose={() => miniatura.current?.focus()}
            onCancel={(e) => {
              e.preventDefault();
              dialogo.current?.close();
            }}
          >
            <div className="contenido-informe__dialogo-cabecera">
              <h3 id={titulo}>{imagen.etiqueta}</h3>
              <Button variant="secondary" type="button" onClick={() => dialogo.current?.close()}>
                Cerrar
              </Button>
            </div>
            <img src={url} alt={imagen.etiqueta} />
          </dialog>
        </>
      ) : !imagen.soloPendiente && (archivo.isFetching || archivo.isPending || (archivo.data && !url)) ? (
        <p className="documento-meta" role="status">{imagen.pendiente ? 'Imagen pendiente' : 'Cargando imagen…'}</p>
      ) : imagen.soloPendiente || pendiente ? (
        <div className="contenido-informe__grupo">
          <p className="documento-meta" role="status">Imagen pendiente</p>
          <Button variant="secondary" type="button" onClick={() => void reintentar()} aria-label={`Reintentar cargar ${imagen.etiqueta.toLowerCase()}`}>
            Reintentar
          </Button>
        </div>
      ) : (
        <ErrorLecturaDocumentos
          error={archivo.error}
          recurso="esta imagen"
          onReintentar={() => void reintentar()}
        />
      )}
      {children}
    </li>
  );
}
