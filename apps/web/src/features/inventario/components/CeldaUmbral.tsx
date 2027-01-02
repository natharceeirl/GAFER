import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cantidadConUnidad, type StockInsumo } from '@gafer/contracts';
import { Check, Pencil, X } from 'lucide-react';
import { BotonIcono } from '../../../shared/ui/atoms/BotonIcono';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { ariaError } from '../../../shared/ui/molecules/FormFields';
import { useFijarUmbral } from '../api/use-inventario';
import { validarUmbral } from '../model/entradas';
import { useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';

/**
 * Umbral mínimo (GAF-79): se lee como texto y el Administrador lo edita en su sitio. Enter guarda, Escape cancela y el
 * foco vuelve al botón de editar. Vacío quita el umbral.
 */
export function CeldaUmbral({ stock }: { stock: StockInsumo }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fijar = useFijarUmbral();
  const campo = useRef<HTMLInputElement>(null);
  const lectura = useRef<HTMLSpanElement>(null);
  const devolverFoco = useRef(false);
  const id = `inv-umbral-${stock.insumoId}`;

  useEffect(() => {
    if (editando) {
      campo.current?.focus();
      campo.current?.select();
    } else if (devolverFoco.current) {
      devolverFoco.current = false;
      lectura.current?.querySelector('button')?.focus();
    }
  }, [editando]);

  const guardado = stock.umbralMinimo === null ? '' : String(stock.umbralMinimo);
  useAvisarCambios(editando && texto !== guardado);

  function abrir() {
    setTexto(guardado);
    setError(null);
    setEditando(true);
  }

  function cerrar() {
    devolverFoco.current = true;
    setEditando(false);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (fijar.isPending) return;
    // Con algo que no es un número el campo entrega «»: no es lo mismo que dejarlo vacío para quitar el umbral.
    const resultado = validarUmbral(campo.current?.validity.badInput ? 'x' : texto);
    if (!resultado.ok) {
      setError(resultado.error);
      return;
    }
    setError(null);
    if (resultado.valor === stock.umbralMinimo) {
      cerrar();
      return;
    }
    try {
      await fijar.mutateAsync({ insumoId: stock.insumoId, umbralMinimo: resultado.valor });
      toast.exito(`Umbral de ${stock.nombreComercial} ${resultado.valor === null ? 'eliminado' : 'guardado'}.`);
      cerrar();
    } catch (err) {
      const mensaje = mensajeDeError(err);
      setError(mensaje);
      toast.error(mensaje);
    }
  }

  if (!editando) {
    return (
      <span className="inv-umbral-lectura" ref={lectura}>
        {stock.umbralMinimo === null ? <span className="inv-umbral-lectura__vacio">Sin umbral</span> : cantidadConUnidad(stock.umbralMinimo, stock.unidadMedida)}
        <BotonIcono icono={Pencil} tamano={14} className="inv-umbral-lectura__editar" etiqueta={`Editar umbral de ${stock.nombreComercial}`} title="Editar umbral" onClick={abrir} />
      </span>
    );
  }

  return (
    <form
      className="inv-umbral"
      onSubmit={guardar}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || fijar.isPending) return;
        e.preventDefault();
        cerrar();
      }}
      noValidate
    >
      <label htmlFor={id} className="inv-umbral__etiqueta">
        Umbral de {stock.nombreComercial}
      </label>
      <input
        {...ariaError(id, error ?? undefined)}
        ref={campo}
        type="number"
        min={0}
        inputMode="decimal"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Sin umbral"
        title="Déjelo vacío para quitar el umbral"
        readOnly={fijar.isPending}
      />
      <BotonIcono type="submit" icono={Check} etiqueta="Guardar umbral" disabled={fijar.isPending} />
      <BotonIcono icono={X} etiqueta="Cancelar edición del umbral" title="Cancelar" disabled={fijar.isPending} onClick={cerrar} />
      {error ? (
        <span className="inv-umbral__error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </form>
  );
}
