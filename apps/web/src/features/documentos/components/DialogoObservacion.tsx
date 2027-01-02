import { useId, useState } from 'react';
import { MOTIVO_OBSERVACION_MINIMO, MOTIVO_TRANSICION_MAXIMO } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';

/** Textos del formulario que pide el motivo de una transición. */
export interface TextosDialogoMotivo {
  titulo: string;
  etiqueta: string;
  ayuda: string;
  placeholder: string;
  confirmar: string;
}

const TEXTOS_OBSERVACION: TextosDialogoMotivo = {
  titulo: 'Observar y devolver al técnico',
  etiqueta: 'Motivo de la observación',
  ayuda: 'El técnico lo verá en la app para corregir; queda en el historial.',
  placeholder: 'Qué debe corregir el técnico…',
  confirmar: 'Confirmar observación',
};

interface Props {
  enviando: boolean;
  textos?: TextosDialogoMotivo;
  minimo?: number;
  /** Error del servidor sobre el motivo. */
  errorMotivo?: string;
  onConfirmar: (motivo: string) => void;
  onVolver: () => void;
}

/**
 * Observar un documento en revisión (GAF-48): el motivo es obligatorio porque el técnico lo recibe para saber qué
 * corregir. Si el documento sale de una inspección, esta vuelve a la app del técnico.
 */
export function DialogoObservacion({ enviando, textos = TEXTOS_OBSERVACION, minimo = MOTIVO_OBSERVACION_MINIMO, errorMotivo, onConfirmar, onVolver }: Props) {
  const id = useId();
  const [motivo, setMotivo] = useState('');
  useAvisarCambios(motivo.trim() !== '');
  const [errorLocal, setErrorLocal] = useState<string | undefined>(undefined);
  const error = errorLocal ?? errorMotivo;

  function enviar() {
    const texto = motivo.trim();
    if (texto.length < minimo) {
      setErrorLocal(minimo === 1 ? 'Indique el motivo.' : `Indique un motivo de al menos ${minimo} caracteres.`);
      return;
    }
    setErrorLocal(undefined);
    onConfirmar(texto);
  }

  return (
    <div className="documento-confirmacion" role="dialog" aria-labelledby={`${id}-titulo`}>
      <p id={`${id}-titulo`} className="documento-confirmacion__titulo">
        {textos.titulo}
      </p>
      <Campo
        id={`${id}-motivo`}
        label={textos.etiqueta}
        error={error}
        ayuda={textos.ayuda}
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
          placeholder={textos.placeholder}
        />
      </Campo>
      <div className="documento-confirmacion__botones">
        <Button type="button" variant="secondary" onClick={onVolver} disabled={enviando}>
          Volver
        </Button>
        <Button type="button" onClick={enviar} disabled={enviando}>
          {textos.confirmar}
        </Button>
      </div>
    </div>
  );
}
