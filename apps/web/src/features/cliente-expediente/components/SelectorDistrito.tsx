import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../../../shared/ui/atoms/Button';
import { Combobox } from '../../../shared/ui/molecules/Combobox';
import { DialogoNuevoTexto } from '../../../shared/ui/molecules/DialogoNuevoTexto';
import { Campo } from '../../../shared/ui/molecules/FormFields';
import { normalizarBusqueda } from '../../../shared/ui/molecules/normalizar-busqueda';

interface Props {
  id: string;
  distritos: readonly string[];
  valor: string;
  error?: string;
  disabled?: boolean;
  onCambiar: (distrito: string) => void;
  /** Guarda el distrito en el catálogo; sin esto no se ofrece agregar. */
  onAgregar?: (distrito: string) => Promise<void>;
}

/** Distrito de una sede: lista con buscador (catálogo «Distritos») y opción de agregar el que falte. */
export function SelectorDistrito({ id, distritos, valor, error, disabled, onCambiar, onAgregar }: Props) {
  const [agregando, setAgregando] = useState(false);
  // El distrito ya guardado se muestra aunque no esté en el catálogo (sedes de otra provincia o anteriores a la lista).
  const lista = valor !== '' && !distritos.includes(valor) ? [valor, ...distritos] : distritos;

  async function agregar(distrito: string) {
    const existente = lista.find((d) => normalizarBusqueda(d) === normalizarBusqueda(distrito));
    if (!existente) await onAgregar?.(distrito);
    onCambiar(existente ?? distrito);
  }

  return (
    <Campo id={id} label="Distrito" ancho="completo" obligatorio error={error}>
      <div className="alta-form__giro">
        <Combobox
          id={id}
          opciones={lista.map((d) => ({ valor: d, etiqueta: d }))}
          valor={valor}
          onChange={onCambiar}
          disabled={disabled}
          requerido
          ariaInvalid={error ? true : undefined}
          ariaDescribedBy={error ? `${id}-error` : undefined}
          placeholder="Buscar distrito…"
          mensajeVacio={onAgregar ? 'No está en la lista: agréguelo con «Nuevo distrito».' : 'No está en la lista.'}
        />
        {onAgregar ? (
          <Button
            type="button"
            variant="secondary"
            tamano="chico"
            aria-haspopup="dialog"
            disabled={disabled}
            onClick={(evento) => { evento.currentTarget.focus(); setAgregando(true); }}
          >
            <Plus size={16} aria-hidden="true" />
            Nuevo distrito
          </Button>
        ) : null}
      </div>
      {agregando ? (
        <DialogoNuevoTexto
          titulo="Nuevo distrito"
          etiqueta="Nombre del distrito"
          mensajeVacio="Ingrese el nombre del distrito."
          textoGuardar="Guardar distrito"
          onGuardar={agregar}
          onCerrar={() => setAgregando(false)}
        />
      ) : null}
    </Campo>
  );
}
