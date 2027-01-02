import { useId, useState } from 'react';
import { MOTIVO_TRANSICION_MAXIMO } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { useCatalogosTexto } from '../../mantenimiento/api/use-catalogos-texto';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

/** Lo que el Administrador elige al reabrir: un motivo predefinido (spec §7.7) y, si hace falta, un detalle. */
export interface MotivoReapertura {
  motivoCatalogo: string;
  detalle: string;
}

interface Props {
  enviando: boolean;
  /** Texto de ayuda según el tipo de documento. */
  ayuda: string;
  /** Error del servidor sobre el motivo. */
  errorMotivo?: string;
  onConfirmar: (motivo: MotivoReapertura) => void;
  onVolver: () => void;
}

/**
 * Reabrir un documento aprobado (GAF-51): el motivo se elige del catálogo "Motivos de modificación" que mantiene el
 * Administrador (spec §7.7); el detalle es opcional. Ambos quedan en el historial y en la auditoría.
 */
export function DialogoReapertura({ enviando, ayuda, errorMotivo, onConfirmar, onVolver }: Props) {
  const id = useId();
  const catalogos = useCatalogosTexto();
  const motivos = catalogos.data?.find((c) => c.id === 'motivos-modificacion')?.items ?? [];
  const sinMotivos = catalogos.isSuccess && motivos.length === 0;
  const [motivoCatalogo, setMotivoCatalogo] = useState('');
  const [detalle, setDetalle] = useState('');
  useCambiosSinGuardar([motivoCatalogo, detalle]);
  const [errorLocal, setErrorLocal] = useState<string | undefined>(undefined);
  const error = errorLocal ?? errorMotivo;

  function enviar() {
    if (motivoCatalogo === '') {
      setErrorLocal('Elija un motivo del catálogo.');
      return;
    }
    setErrorLocal(undefined);
    onConfirmar({ motivoCatalogo, detalle: detalle.trim() });
  }

  return (
    <div className="documento-confirmacion" role="dialog" aria-labelledby={`${id}-titulo`}>
      <p id={`${id}-titulo`} className="documento-confirmacion__titulo">
        Reabrir el documento aprobado
      </p>
      <Campo id={`${id}-motivo`} label="Motivo de la modificación" error={error} ayuda={ayuda} ancho="completo">
        <select
          {...ariaError(`${id}-motivo`, error)}
          value={motivoCatalogo}
          disabled={catalogos.isPending}
          onChange={(e) => {
            setMotivoCatalogo(e.target.value);
            setErrorLocal(undefined);
          }}
        >
          <option value="">{catalogos.isPending ? 'Cargando motivos…' : 'Seleccione un motivo…'}</option>
          {motivos.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </Campo>
      {sinMotivos ? (
        <p className="documento-ayuda" role="status">
          No hay motivos de modificación en el catálogo. Agréguelos en Mantenimiento → Catálogos de texto.
        </p>
      ) : null}
      {catalogos.isError ? (
        <p className="documento-error" role="alert">
          No se pudo leer el catálogo de motivos de modificación. Vuelva a intentarlo.
        </p>
      ) : null}
      <Campo id={`${id}-detalle`} label="Detalle (opcional)" ancho="completo">
        <textarea
          id={`${id}-detalle`}
          rows={3}
          maxLength={MOTIVO_TRANSICION_MAXIMO}
          value={detalle}
          onChange={(e) => setDetalle(e.target.value)}
          placeholder="Qué se debe modificar…"
        />
      </Campo>
      <div className="documento-confirmacion__botones">
        <Button type="button" variant="secondary" onClick={onVolver} disabled={enviando}>
          Volver
        </Button>
        <Button type="button" onClick={enviar} disabled={enviando || sinMotivos || catalogos.isPending}>
          Confirmar reapertura
        </Button>
      </div>
    </div>
  );
}
