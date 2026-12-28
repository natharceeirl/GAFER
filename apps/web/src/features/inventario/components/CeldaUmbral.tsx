import { useState, type FormEvent } from 'react';
import type { StockInsumo } from '@gafer/contracts';
import { Save } from 'lucide-react';
import { Button } from '../../../shared/ui/atoms/Button';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { ariaError } from '../../../shared/ui/molecules/FormFields';
import { useFijarUmbral } from '../api/use-inventario';
import { validarUmbral } from '../model/entradas';

/** Umbral mínimo editable por el Administrador (GAF-79). Vacío quita el umbral. */
export function CeldaUmbral({ stock }: { stock: StockInsumo }) {
  const [texto, setTexto] = useState(stock.umbralMinimo === null ? '' : String(stock.umbralMinimo));
  const [error, setError] = useState<string | null>(null);
  const fijar = useFijarUmbral();
  const id = `inv-umbral-${stock.insumoId}`;
  const dirty = (texto === '' ? null : Number(texto)) !== stock.umbralMinimo;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const resultado = validarUmbral(texto);
    if (!resultado.ok) {
      setError(resultado.error);
      return;
    }
    setError(null);
    try {
      await fijar.mutateAsync({ insumoId: stock.insumoId, umbralMinimo: resultado.valor });
      toast.exito(`Umbral de ${stock.nombreComercial} ${resultado.valor === null ? 'eliminado' : 'guardado'}.`);
    } catch (err) {
      const mensaje = mensajeDeError(err);
      setError(mensaje);
      toast.error(mensaje);
    }
  }

  return (
    <form className="inv-umbral" onSubmit={guardar} noValidate>
      <label htmlFor={id} className="inv-umbral__etiqueta">
        Umbral de {stock.nombreComercial}
      </label>
      <input
        {...ariaError(id, error ?? undefined)}
        type="number"
        min={0}
        inputMode="decimal"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Sin umbral"
      />
      <Button
        type="submit"
        variant={dirty ? 'primary' : 'secondary'}
        className="inv-umbral__guardar"
        aria-label="Guardar umbral"
        title="Guardar umbral"
        disabled={fijar.isPending}
      >
        <Save size={15} aria-hidden="true" />
      </Button>
      {error ? (
        <span className="inv-umbral__error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </form>
  );
}
