import type { Periodo } from '../model/periodo';
import { RangoFechas } from '../../../shared/ui/molecules/CampoFecha';

interface Props {
  prefijo: string;
  periodo: Periodo;
  onCambiar: (periodo: Periodo) => void;
}

/** Fechas desde y hasta (inclusive) con que se consulta el API. */
export function FiltroPeriodo({ prefijo, periodo, onCambiar }: Props) {
  return (
    <RangoFechas
      idPrefijo={prefijo}
      desde={periodo.desde}
      hasta={periodo.hasta}
      claseCampo="graf-filtro"
      onCambiar={(rango) => onCambiar({ ...periodo, ...rango })}
    />
  );
}
