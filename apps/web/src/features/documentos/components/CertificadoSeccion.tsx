import { useState } from 'react';
import { NOMBRES_TIPO_SERVICIO, type CertificadoDeInforme, type CertificadoSaneamiento } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { mensajeDeError } from '../../../shared/api/errores';
import { useEmitirCertificado } from '../api/use-documentos';
import type { TipoDocumentoApi } from '../model/documento-mapper';

/** AAAA-MM-DD → dd/mm/aaaa. */
function fecha(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

interface SeccionProps {
  tipo: TipoDocumentoApi;
  /** Solo en un INFORME: lo que dice el API de su certificado. */
  certificado: CertificadoDeInforme | null;
  /** Solo en un CERTIFICADO: sus datos congelados. */
  datosCertificado: CertificadoSaneamiento | null;
  /** Abre otro documento (el certificado desde el informe, o el informe desde el certificado). */
  onAbrirDocumento?: (id: string) => void;
}

/**
 * Certificado de Saneamiento Ambiental en la columna de información del detalle. En un INFORME cuyo servicio lo
 * requiere: el certificado emitido (con enlace), que falta emitirlo, o por qué aún no se puede. La acción de emitir va
 * en la barra de acciones (`EmitirCertificadoAccion`). En un CERTIFICADO: sus datos congelados y su informe de origen.
 */
export function CertificadoSeccion({ tipo, certificado, datosCertificado, onAbrirDocumento }: SeccionProps) {
  if (tipo === 'CERTIFICADO' && datosCertificado) return <DatosCertificado datos={datosCertificado} onAbrirDocumento={onAbrirDocumento} />;
  if (tipo !== 'INFORME' || !certificado || (!certificado.requerido && !certificado.emitido)) return null;
  const emitido = certificado.emitido;
  return (
    <section className="documento-seccion" aria-labelledby="certificado-titulo">
      <h2 id="certificado-titulo">Certificado de saneamiento</h2>
      {emitido ? (
        <>
          <p>
            <strong className="tabular">{emitido.codigo}</strong> · emitido el {fecha(emitido.fechaEmision)}, vigente hasta el{' '}
            {fecha(emitido.vigenteHasta)}
          </p>
          {onAbrirDocumento ? (
            <Button variant="secondary" onClick={() => onAbrirDocumento(emitido.id)}>
              Ver certificado
            </Button>
          ) : null}
        </>
      ) : (
        <p className="documento-ayuda">
          {certificado.emitible
            ? 'El servicio de este informe requiere certificado y aún no se ha emitido.'
            : (certificado.motivoNoEmitible ?? 'El servicio de este informe requiere certificado.')}
        </p>
      )}
    </section>
  );
}

interface AccionProps {
  informeId: string;
  /** Mensaje de éxito para el aviso de la página. */
  onEmitido: (mensaje: string) => void;
  /** Mensaje de error para el aviso de la página. */
  onError: (mensaje: string) => void;
}

/**
 * "Emitir certificado" para la barra de acciones (Administrador y Supervisor, cuando el API indica que se puede; lo
 * decide la página). Pide confirmación en el mismo lugar antes de llamar al API.
 */
export function EmitirCertificadoAccion({ informeId, onEmitido, onError }: AccionProps) {
  const emitir = useEmitirCertificado();
  const [confirmando, setConfirmando] = useState(false);

  async function confirmar() {
    try {
      const emitido = await emitir.mutateAsync(informeId);
      setConfirmando(false);
      onEmitido(`Certificado ${emitido.codigo} emitido, vigente hasta el ${fecha(emitido.vigenteHasta)}.`);
    } catch (e) {
      onError(mensajeDeError(e));
    }
  }

  if (!confirmando) {
    return (
      <Button variant="primary" onClick={() => setConfirmando(true)}>
        Emitir certificado
      </Button>
    );
  }
  return (
    <div className="documento-confirmacion" role="dialog" aria-labelledby="certificado-confirmar-titulo">
      <p id="certificado-confirmar-titulo" className="documento-confirmacion__titulo">
        Emitir el certificado de saneamiento
      </p>
      <p className="documento-ayuda">
        Se emite ya aprobado, con la siguiente numeración de certificados, y su PDF se genera enseguida. Toma del informe el
        servicio, la fecha, los productos y el área tratada. Un informe tiene un solo certificado.
      </p>
      <div className="documento-confirmacion__botones">
        <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={emitir.isPending}>
          Cancelar
        </Button>
        <Button variant="primary" onClick={() => void confirmar()} disabled={emitir.isPending}>
          Confirmar emisión
        </Button>
      </div>
    </div>
  );
}

function DatosCertificado({ datos, onAbrirDocumento }: { datos: CertificadoSaneamiento; onAbrirDocumento?: (id: string) => void }) {
  return (
    <section className="documento-seccion" aria-labelledby="certificado-datos-titulo">
      <h2 id="certificado-datos-titulo">Datos del certificado</h2>
      <dl className="documento-datos">
        <div>
          <dt>Servicios</dt>
          <dd>{datos.tiposServicio.map((t) => NOMBRES_TIPO_SERVICIO[t] ?? t).join(', ')}</dd>
        </div>
        <div>
          <dt>Fecha del servicio</dt>
          <dd className="tabular">{fecha(datos.fechaServicio)}</dd>
        </div>
        <div>
          <dt>Vigente hasta</dt>
          <dd className="tabular">{fecha(datos.vigenteHasta)}</dd>
        </div>
        <div>
          <dt>Vigencia</dt>
          <dd>{datos.vigenciaDias} días</dd>
        </div>
        <div>
          <dt>Productos</dt>
          <dd>{datos.productos.length ? datos.productos.map((p) => (p.registroDigesa ? `${p.nombre} (${p.registroDigesa})` : p.nombre)).join('; ') : 'Sin productos registrados'}</dd>
        </div>
        <div>
          <dt>Informe de origen</dt>
          <dd>
            {onAbrirDocumento ? (
              <Button variant="secondary" onClick={() => onAbrirDocumento(datos.informeId)} aria-label={`Ver informe ${datos.informeCodigo}`}>
                {datos.informeCodigo}
              </Button>
            ) : (
              datos.informeCodigo
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
