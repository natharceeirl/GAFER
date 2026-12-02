import { useId, useState } from 'react';
import { MOTIVO_OBSERVACION_MINIMO, MOTIVO_TRANSICION_MAXIMO } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { Campo, ariaError } from '../../../shared/ui/molecules/FormFields';

interface Props {
  enviando: boolean;
  /** Error del servidor sobre el motivo. */
  errorMotivo?: string;
  onConfirmar: (motivo: string) => void;
  onVolver: () => void;
}

/**
 * Observar un documento en revisión (GAF-48): el motivo es obligatorio porque el técnico lo recibe para saber qué
 * corregir. Si el documento sale de una inspección, esta vuelve a la app del técnico.
 */
export function DialogoObservacion({ enviando, errorMotivo, onConfirmar, onVolver }: Props) {
  const id = useId();
  const [motivo, setMotivo] = useState('');
  const [errorLocal, setErrorLocal] = useState<string | undefined>(undefined);
  const error = errorLocal ?? errorMotivo;

  function enviar() {
    const texto = motivo.trim();
    if (texto.length < MOTIVO_OBSERVACION_MINIMO) {
      setErrorLocal(`Indique un motivo de al menos ${MOTIVO_OBSERVACION_MINIMO} caracteres.`);
      return;
    }
    setErrorLocal(undefined);
    onConfirmar(texto);
  }

  return (
    <div className="documento-confirmacion" role="dialog" aria-labelledby={`${id}-titulo`}>
      <p id={`${id}-titulo`} className="documento-confirmacion__titulo">
        Observar y devolver al técnico
      </p>
      <Campo
        id={`${id}-motivo`}
        label="Motivo de la observación"
        error={error}
        ayuda="El técnico lo verá en la app para corregir; queda en el historial."
        ancho="completo"
      >
        <textarea
          {...ariaError(`${id}-motivo`, error)}
          rows={3}
          maxLength={MOTIVO_TRANSICION_MAXIMO}
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value);
            setErrorLocal(undefined);
          }}
          placeholder="Qué debe corregir el técnico…"
        />
      </Campo>
      <div className="documento-confirmacion__botones">
        <Button type="button" variant="secondary" onClick={onVolver} disabled={enviando}>
          Volver
        </Button>
        <Button type="button" onClick={enviar} disabled={enviando}>
          Confirmar observación
        </Button>
      </div>
    </div>
  );
}
