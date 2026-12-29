import { useState } from 'react';
import { LARGO_MAXIMO_PROVEEDOR, mismoProveedor } from '@gafer/contracts';
import { Plus } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { Combobox } from '../../../shared/ui/molecules/Combobox';
import { DialogoNuevoTexto } from '../../../shared/ui/molecules/DialogoNuevoTexto';
import { useCrearProveedor, useProveedores } from '../api/use-proveedores';
import './selector-proveedor.css';

interface Props {
  id: string;
  /** Razón social: los insumos y las entradas guardan el nombre, no una referencia. */
  valor: string;
  error?: string;
  requerido?: boolean;
  disabled?: boolean;
  onCambiar: (proveedor: string) => void;
}

/** Lista con buscador de los proveedores activos y alta rápida del que falte. Va dentro de un `Campo` con el mismo `id`. */
export function SelectorProveedor({ id, valor, error, requerido, disabled, onCambiar }: Props) {
  const proveedores = useProveedores();
  const crear = useCrearProveedor();
  const [agregando, setAgregando] = useState(false);

  const activos = (proveedores.data ?? []).filter((p) => p.estado === 'ACTIVO').map((p) => p.razonSocial);
  // Un insumo puede tener escrito el nombre con otras mayúsculas: se muestra como está en el catálogo.
  const elegido = activos.find((nombre) => mismoProveedor(nombre, valor)) ?? valor;
  // El ya guardado se muestra aunque esté inactivo o no esté en el catálogo.
  const nombres = elegido !== '' && !activos.includes(elegido) ? [elegido, ...activos] : activos;

  async function agregar(razonSocial: string) {
    const existente = activos.find((nombre) => mismoProveedor(nombre, razonSocial));
    onCambiar(existente ?? (await crear.mutateAsync({ razonSocial })).razonSocial);
  }

  return (
    <>
      <div className="selector-proveedor">
        <Combobox
          id={id}
          opciones={nombres.map((nombre) => ({ valor: nombre, etiqueta: nombre }))}
          valor={elegido}
          onChange={onCambiar}
          disabled={disabled}
          requerido={requerido}
          ariaInvalid={error ? true : undefined}
          ariaDescribedBy={error ? `${id}-error` : undefined}
          placeholder="Buscar proveedor…"
          mensajeVacio={
            proveedores.isPending ? 'Cargando proveedores…'
            : proveedores.isError ? mensajeDeError(proveedores.error)
            : 'No está en la lista: agréguelo con «Nuevo proveedor».'
          }
        />
        <Button
          type="button"
          variant="secondary"
          tamano="chico"
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={(evento) => { evento.currentTarget.focus(); setAgregando(true); }}
        >
          <Plus size={16} aria-hidden="true" />
          Nuevo proveedor
        </Button>
      </div>
      {agregando ? (
        <DialogoNuevoTexto
          titulo="Nuevo proveedor"
          etiqueta="Razón social"
          mensajeVacio="Ingrese la razón social."
          textoGuardar="Guardar proveedor"
          ayuda="El RUC y el contacto se completan en Mantenimiento › Proveedores."
          largoMaximo={LARGO_MAXIMO_PROVEEDOR}
          onGuardar={agregar}
          onCerrar={() => setAgregando(false)}
        />
      ) : null}
    </>
  );
}
