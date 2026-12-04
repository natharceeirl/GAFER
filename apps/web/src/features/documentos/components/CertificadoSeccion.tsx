import { useState } from 'react';
import { NOMBRES_TIPO_SERVICIO, type CertificadoDeInforme, type CertificadoSaneamiento } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { mensajeDeError } from '../../../shared/api/errores';
import { useEmitirCertificado } from '../api/use-documentos';
import { puedeEmitirCertificado, type TipoDocumentoApi } from '../model/documento-mapper';

interface Props {
  documentoId: string;
  tipo: TipoDocumentoApi;
  rol: string;
  /** Solo en un INFORME: lo que dice el API de su certificado. */
  certificado: CertificadoDeInforme | null;
  /** Solo en un CERTIFICADO: sus datos congelados. */
  datosCertificado: CertificadoSaneamiento | null;
  /** Abre otro documento (el certificado desde el informe, o el informe desde el certificado). */
  onAbrirDocumento?: (id: string) => void;
}

/** AAAA-MM-DD → dd/mm/aaaa. */
function fecha(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/**
 * Certificado de Saneamiento Ambiental en el detalle de un documento. En un INFORME cuyo servicio lo requiere: el
 * certificado emitido (con enlace) o la acción "Emitir certificado" (Administrador y Supervisor) cuando el API indica que
 * se puede; si aún no se puede, el motivo. En un CERTIFICADO: sus datos congelados y el enlace al informe de origen.
 */
export function CertificadoSeccion({ documentoId, tipo, rol, certificado, datosCertificado, onAbrirDocumento }: Props) {
  if (tipo === 'CERTIFICADO' && datosCertificado) return <DatosCertificado datos={datosCertificado} onAbrirDocumento={onAbrirDocumento} />;
  if (tipo !== 'INFORME' || !certificado || (!certificado.requerido && !certificado.emitido)) return null;
  return <CertificadoDelInforme informeId={documentoId} rol={rol} certificado={certificado} onAbrirDocumento={onAbrirDocumento} />;
}

function CertificadoDelInforme({
  informeId,
  rol,
  certificado,
  onAbrirDocumento,
}: {
  informeId: string;
  rol: string;
  certificado: CertificadoDeInforme;
  onAbrirDocumento?: (id: string) => void;
}) {
  const emitir = useEmitirCertificado();
  const [confirmando, setConfirmando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function confirmar() {
    setError(null);
    try {
      const emitido = await emitir.mutateAsync(informeId);
      setConfirmando(false);
      setAviso(`Certificado ${emitido.codigo} emitido, vigente hasta el ${fecha(emitido.vigenteHasta)}.`);
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  const emitido = certificado.emitido;
  return (
    <section className="documento-seccion" aria-labelledby="certificado-titulo">
      <h2 id="certificado-titulo">Certificado de saneamiento</h2>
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
      {emitido ? (
        <div className="documento-acciones__botones">
          <p>
            <strong className="tabular">{emitido.codigo}</strong> · emitido el {fecha(emitido.fechaEmision)}, vigente hasta el{' '}
            {fecha(emitido.vigenteHasta)}
          </p>
          {onAbrirDocumento ? (
            <Button variant="secondary" onClick={() => onAbrirDocumento(emitido.id)}>
              Ver certificado
            </Button>
          ) : null}
        </div>
      ) : confirmando ? (
        <div className="documento-confirmacion" role="dialog" aria-labelledby="certificado-confirmar-titulo">
          <p id="certificado-confirmar-titulo" className="documento-confirmacion__titulo">
            Emitir el certificado de saneamiento
          </p>
          <p className="documento-ayuda">
            Se emite ya aprobado, con la siguiente numeración de certificados, y su PDF se genera enseguida. Toma del informe
            el servicio, la fecha, los productos y el área tratada. Un informe tiene un solo certificado.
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
      ) : puedeEmitirCertificado(rol, certificado) ? (
        <div className="documento-acciones__botones">
          <p className="documento-ayuda">El servicio de este informe requiere certificado y aún no se ha emitido.</p>
          <Button variant="primary" onClick={() => setConfirmando(true)}>
            Emitir certificado
          </Button>
        </div>
      ) : (
        <p className="documento-ayuda">
          {certificado.motivoNoEmitible ?? 'El servicio de este informe requiere certificado.'}
        </p>
      )}
    </section>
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
