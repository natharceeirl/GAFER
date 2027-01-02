import { useId, useState, type ReactNode } from 'react';
import { NOMBRES_TIPO_SERVICIO, type CertificadoDeInforme, type CertificadoEmitido, type CertificadoSaneamiento } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { Campo } from '../../../shared/ui/molecules/FormFields';
import { mensajeDeError } from '../../../shared/api/errores';
import { useEmitirCertificado } from '../api/use-documentos';
import type { TipoDocumentoApi } from '../model/documento-mapper';
import { fechaCorta } from '../../../shared/lib/fecha';
import { CampoFecha } from '../../../shared/ui/molecules/CampoFecha';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

interface SeccionProps {
  tipo: TipoDocumentoApi;
  /** Solo en un INFORME: lo que dice el API de su certificado. */
  certificado: CertificadoDeInforme | null;
  /** Solo en un CERTIFICADO: sus datos congelados. */
  datosCertificado: CertificadoSaneamiento | null;
  accionEmision?: ReactNode;
  /** Abre otro documento (el certificado desde el informe, o el informe desde el certificado). */
  onAbrirDocumento?: (id: string) => void;
}

/**
 * Certificado de Saneamiento Ambiental en la columna de información del detalle. En un INFORME cuyo servicio lo
 * requiere: el certificado emitido (con enlace), la acción de emitirlo o el requisito que falta.
 * En un CERTIFICADO: sus datos congelados y su informe de origen.
 */
export function CertificadoSeccion({ tipo, certificado, datosCertificado, accionEmision, onAbrirDocumento }: SeccionProps) {
  if (tipo === 'CERTIFICADO' && datosCertificado) return <DatosCertificado datos={datosCertificado} onAbrirDocumento={onAbrirDocumento} />;
  if (tipo !== 'INFORME' || !certificado || (!certificado.requerido && !certificado.emitido)) return null;
  const emitido = certificado.emitido;
  return (
    <section className="documento-seccion" aria-labelledby="certificado-titulo">
      <h2 id="certificado-titulo">Certificado de saneamiento</h2>
      {emitido ? (
        <>
          <p>
            <strong className="tabular">{emitido.codigo}</strong> · emitido el {fechaCorta(emitido.fechaEmision)}, vigente hasta el{' '}
            {fechaCorta(emitido.vigenteHasta)}
          </p>
          {onAbrirDocumento ? (
            <Button variant="secondary" onClick={() => onAbrirDocumento(emitido.id)}>
              Ver certificado
            </Button>
          ) : null}
        </>
      ) : (
        <>
          <p className="documento-ayuda">
            {certificado.emitible
              ? 'El servicio de este informe requiere certificado y aún no se ha emitido.'
              : (certificado.motivoNoEmitible ?? 'El informe requiere certificado. Revise los datos del servicio y de la inspección para emitirlo.')}
          </p>
          {accionEmision}
        </>
      )}
    </section>
  );
}

interface AccionProps {
  informeId: string;
  /** Fechas sugeridas por el API (hoy y hoy + la vigencia del servicio); quien emite puede cambiarlas. */
  sugerencia?: { fechaEmision: string; vigenteHasta: string } | null;
  /** Texto del botón que abre la confirmación. */
  etiqueta?: string;
  /** Mensaje de éxito para el aviso de la página y el certificado emitido. */
  onEmitido: (mensaje: string, emitido: CertificadoEmitido) => void;
  /** Mensaje de error para el aviso de la página. */
  onError: (mensaje: string) => void;
}

/** Acción autónoma de emisión, también usada para reemplazar un certificado anulado. */
export function EmitirCertificadoAccion({ etiqueta = 'Emitir certificado', onEmitido, ...props }: AccionProps) {
  const [confirmando, setConfirmando] = useState(false);
  if (!confirmando) return <Button variant="primary" onClick={() => setConfirmando(true)}>{etiqueta}</Button>;
  return (
    <FormularioEmisionCertificado
      {...props}
      onCancelar={() => setConfirmando(false)}
      onEmitido={(mensaje, emitido) => {
        setConfirmando(false);
        onEmitido(mensaje, emitido);
      }}
    />
  );
}

export function FormularioEmisionCertificado({ informeId, sugerencia, onEmitido, onError, onCancelar }: Omit<AccionProps, 'etiqueta'> & { onCancelar: () => void }) {
  const emitir = useEmitirCertificado();
  const id = useId();
  const [fechaEmision, setFechaEmision] = useState(sugerencia?.fechaEmision ?? '');
  const [vigenteHasta, setVigenteHasta] = useState(sugerencia?.vigenteHasta ?? '');
  useCambiosSinGuardar([fechaEmision, vigenteHasta]);
  const [invalidas, setInvalidas] = useState<string | null>(null);

  async function confirmar() {
    // Spec §4, §7.3: las fechas de emisión y de vencimiento las ingresa quien emite.
    if (!fechaEmision || !vigenteHasta) {
      setInvalidas('Ingrese la fecha de emisión y la de vencimiento.');
      return;
    }
    if (vigenteHasta <= fechaEmision) {
      setInvalidas('La fecha de vencimiento debe ser posterior a la fecha de emisión.');
      return;
    }
    setInvalidas(null);
    try {
      const emitido = await emitir.mutateAsync({ informeId, fechas: { fechaEmision, vigenteHasta } });
      onEmitido(`Certificado ${emitido.codigo} emitido, vigente hasta el ${fechaCorta(emitido.vigenteHasta)}.`, emitido);
    } catch (e) {
      onError(mensajeDeError(e));
    }
  }

  return (
    <div className="documento-confirmacion" role="dialog" aria-labelledby={`${id}-titulo`}>
      <p id={`${id}-titulo`} className="documento-confirmacion__titulo">
        Emitir el certificado de saneamiento
      </p>
      <p className="documento-ayuda">
        Se emite ya aprobado, con la siguiente numeración de certificados, y su PDF se genera enseguida. Toma del informe el
        servicio, la fecha, los productos y el área tratada. Un informe tiene un solo certificado.
      </p>
      <div className="documento-confirmacion__campos">
        <Campo id={`${id}-emision`} label="Fecha de emisión">
          <CampoFecha id={`${id}-emision`} valor={fechaEmision} atajos={['hoy']} onCambiar={setFechaEmision} />
        </Campo>
        <Campo id={`${id}-vencimiento`} label="Fecha de vencimiento" ayuda="Sugerida: la emisión más la vigencia del servicio.">
          <CampoFecha id={`${id}-vencimiento`} valor={vigenteHasta} min={fechaEmision || undefined} atajos={['mas30', 'mas1Anio']} onCambiar={setVigenteHasta} />
        </Campo>
      </div>
      {invalidas ? <p className="documento-error" role="alert">{invalidas}</p> : null}
      <div className="documento-confirmacion__botones">
        <Button variant="secondary" onClick={onCancelar} disabled={emitir.isPending}>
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
          <dd className="tabular">{fechaCorta(datos.fechaServicio)}</dd>
        </div>
        <div>
          <dt>Vigente hasta</dt>
          <dd className="tabular">{fechaCorta(datos.vigenteHasta)}</dd>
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
