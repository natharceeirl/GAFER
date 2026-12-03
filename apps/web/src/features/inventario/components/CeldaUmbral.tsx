import { useState, type FormEvent } from 'react';
import type { StockInsumo } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { mensajeDeError } from '../../../shared/api/errores';
import { useFijarUmbral } from '../api/use-inventario';
import { validarUmbral } from '../model/entradas';

/** Umbral mínimo editable por el Administrador (GAF-79). Vacío quita el umbral. */
export function CeldaUmbral({ stock }: { stock: StockInsumo }) {
  const [texto, setTexto] = useState(stock.umbralMinimo === null ? '' : String(stock.umbralMinimo));
  const [error, setError] = useState<string | null>(null);
  const fijar = useFijarUmbral();
  const id = `inv-umbral-${stock.insumoId}`;

  function guardar(e: FormEvent) {
    e.preventDefault();
    const resultado = validarUmbral(texto);
    if (!resultado.ok) {
      setError(resultado.error);
      return;
    }
    setError(null);
    fijar.mutate({ insumoId: stock.insumoId, umbralMinimo: resultado.valor }, { onError: (err) => setError(mensajeDeError(err)) });
  }

  return (
    <form className="inv-umbral" onSubmit={guardar} noValidate>
      <label htmlFor={id} className="inv-umbral__etiqueta">
        Umbral de {stock.nombreComercial}
      </label>
      <input
        id={id}
        type="number"
        min={0}
        inputMode="decimal"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Sin umbral"
        aria-invalid={error ? true : undefined}
      />
      <span>{stock.unidadMedida}</span>
      <Button type="submit" variant="secondary" disabled={fijar.isPending}>
        Guardar
      </Button>
      {error ? (
        <span className="inv-umbral__error" role="alert">
          {error}
        </span>
      ) : null}
    </form>
  );
}
