import { useEffect, useRef, useState } from 'react';
import { MENSAJE_VISTA_PREVIA_SIN_RESPUESTA, TIEMPO_MAXIMO_VISTA_PREVIA_MS } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { mensajeDeError } from '../../../shared/api/errores';
import { useSolicitarVistaPrevia, useVistaPrevia } from '../api/use-documentos';
import { useUrlDeBlob } from '../lib/use-url-de-blob';
import { IconoDocumento, IconoPestana } from './Iconos';

/** Margen sobre el tiempo máximo del API: si ni así llega respuesta, la web deja de esperar por su cuenta. */
const MARGEN_ESPERA_MS = 15_000;

interface Props {
  id: string;
  codigo: string;
  /** Cada cuánto se consulta el avance mientras el worker la dibuja (las pruebas lo acortan). */
  intervaloMs?: number;
  /** Cuánto se espera como máximo antes de dejar de consultar y ofrecer reintentar (las pruebas lo acortan). */
  tiempoMaximoMs?: number;
  /**
   * Spec §4: cambia cada vez que se regenera el reporte. El borrador anterior ya no vale (el API lo rechaza), así que se
   * pide uno nuevo sin esperar a que el Supervisor lo pida.
   */
  actualizar?: number;
  /** E1: cambia al guardar una corrección del contenido; si la vista previa ya estaba abierta se pide de nuevo. */
  refrescarSiAbierta?: number;
}

/**
 * Vista previa del informe o reporte en revisión u observado. Se pide a demanda y el worker la dibuja con el mismo
 * generador del PDF final y la marca "BORRADOR".
 */
export function VistaPreviaBorrador({
  id,
  codigo,
  intervaloMs,
  tiempoMaximoMs = TIEMPO_MAXIMO_VISTA_PREVIA_MS + MARGEN_ESPERA_MS,
  actualizar = 0,
  refrescarSiAbierta = 0,
}: Props) {
  const solicitar = useSolicitarVistaPrevia();
  const [solicitudId, setSolicitudId] = useState<string | null>(null);
  const [agotada, setAgotada] = useState(false);
  const { estado, archivo } = useVistaPrevia(id, solicitudId, { intervaloMs, activa: !agotada });
  const url = useUrlDeBlob(archivo.data);
  const pendiente = solicitudId !== null && (estado.data === undefined || estado.data.estado === 'PENDIENTE');

  // Si el servicio de PDF no responde, no se espera para siempre: se deja de consultar y se ofrece reintentar.
  useEffect(() => {
    if (!pendiente) return undefined;
    const temporizador = setTimeout(() => setAgotada(true), tiempoMaximoMs);
    return () => clearTimeout(temporizador);
  }, [pendiente, solicitudId, tiempoMaximoMs]);

  // Tras regenerar el reporte se pide la vista previa de su nueva revisión (la primera vez, a pedido del usuario).
  const pedirAlActualizar = useRef(pedir);
  pedirAlActualizar.current = pedir;
  useEffect(() => {
    if (actualizar > 0) void pedirAlActualizar.current();
  }, [actualizar]);

  // Tras guardar una corrección, la vista previa abierta muestra el cambio sin volver a pedirla a mano.
  const abierta = useRef(false);
  useEffect(() => {
    if (refrescarSiAbierta > 0 && abierta.current) void pedirAlActualizar.current();
  }, [refrescarSiAbierta]);

  async function pedir() {
    abierta.current = true;
    setSolicitudId(null);
    setAgotada(false);
    try {
      setSolicitudId((await solicitar.mutateAsync(id)).solicitudId);
    } catch {
      // El mensaje se muestra desde el estado de la mutación.
    }
  }

  const fallo = estado.data?.estado === 'ERROR';
  const error = solicitar.isError
    ? mensajeDeError(solicitar.error)
    : agotada && pendiente
      ? MENSAJE_VISTA_PREVIA_SIN_RESPUESTA
      : fallo
        ? estado.data?.error === MENSAJE_VISTA_PREVIA_SIN_RESPUESTA
          ? MENSAJE_VISTA_PREVIA_SIN_RESPUESTA
          : 'No se pudo generar la vista previa. Intente de nuevo.'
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
