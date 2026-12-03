import type { Periodo } from '../model/periodo';

interface Props {
  prefijo: string;
  periodo: Periodo;
  onCambiar: (periodo: Periodo) => void;
}

/** Fechas desde y hasta (inclusive) con que se consulta el API. */
export function FiltroPeriodo({ prefijo, periodo, onCambiar }: Props) {
  return (
    <>
      <label className="graf-filtro" htmlFor={`${prefijo}-desde`}>
        <span>Desde</span>
        <input
          id={`${prefijo}-desde`}
          type="date"
          value={periodo.desde}
          max={periodo.hasta || undefined}
          onChange={(e) => onCambiar({ ...periodo, desde: e.target.value })}
        />
      </label>
      <label className="graf-filtro" htmlFor={`${prefijo}-hasta`}>
        <span>Hasta</span>
        <input
          id={`${prefijo}-hasta`}
          type="date"
          value={periodo.hasta}
          min={periodo.desde || undefined}
          onChange={(e) => onCambiar({ ...periodo, hasta: e.target.value })}
        />
      </label>
    </>
  );
}
