import { useState } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import { mensajeDeError } from '../../../shared/api/errores';
import { useSolicitarVistaPrevia, useVistaPrevia } from '../api/use-documentos';
import { useUrlDeBlob } from '../lib/use-url-de-blob';
import { IconoDocumento, IconoPestana } from './Iconos';

interface Props {
  id: string;
  codigo: string;
  /** Cada cuánto se consulta el avance mientras el worker la dibuja (las pruebas lo acortan). */
  intervaloMs?: number;
}

/**
 * Vista previa (borrador) del PDF mientras el documento está en revisión u observado: el Supervisor ve el contenido
 * antes de aprobar u observar. La dibuja el worker con el mismo generador del PDF final y la marca "BORRADOR"; no es
 * el PDF final ni se guarda como tal. Se pide a demanda y se muestra en el mismo visor que el PDF aprobado.
 */
export function VistaPreviaBorrador({ id, codigo, intervaloMs }: Props) {
  const solicitar = useSolicitarVistaPrevia();
  const [solicitudId, setSolicitudId] = useState<string | null>(null);
  const { estado, archivo } = useVistaPrevia(id, solicitudId, { intervaloMs });
  const url = useUrlDeBlob(archivo.data);

  async function pedir() {
    setSolicitudId(null);
    try {
      setSolicitudId((await solicitar.mutateAsync(id)).solicitudId);
    } catch {
      // El mensaje se muestra desde el estado de la mutación.
    }
  }

  const fallo = estado.data?.estado === 'ERROR';
  const error = solicitar.isError
    ? mensajeDeError(solicitar.error)
    : fallo
      ? 'No se pudo generar la vista previa. Inténtelo de nuevo.'
      : estado.isError
        ? mensajeDeError(estado.error)
        : archivo.isError
          ? mensajeDeError(archivo.error)
          : null;
  const preparando = !error && (solicitar.isPending || (solicitudId !== null && !url));
  const pedida = solicitudId !== null || solicitar.isPending || solicitar.isError;

  return (
    <>
      <p className="documento-pdf__nota">
        El PDF final se genera al aprobar. Mientras tanto puede revisar una vista previa con la marca de agua «BORRADOR»: no
        es válida como documento final.
      </p>
      {error ? (
        <p className="documento-pdf__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="documento-pdf__acciones">
        <Button variant={pedida ? 'secondary' : 'primary'} onClick={() => void pedir()} disabled={preparando}>
          <IconoDocumento />
          {!pedida ? 'Ver vista previa (borrador)' : error ? 'Intentar de nuevo' : 'Actualizar vista previa'}
        </Button>
        {url ? (
          <a className="documento-pdf__pestana" href={url} target="_blank" rel="noopener noreferrer">
            <IconoPestana />
            Abrir en pestaña nueva
          </a>
        ) : null}
      </div>
      {preparando || url ? (
        <div id="documento-pdf-visor" className="documento-pdf__marco">
          {url ? (
            <iframe className="documento-pdf__visor" src={`${url}#view=FitH`} title={`Vista previa (borrador) de ${codigo}`} />
          ) : (
            <p className="documento-pdf__vacio" role="status">
              Preparando la vista previa…
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}
