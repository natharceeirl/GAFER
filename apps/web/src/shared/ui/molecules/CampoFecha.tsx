import type { InputHTMLAttributes, Ref } from 'react';
import { fechaLocal } from '../../lib/fecha';
import './campo-fecha.css';

export type AtajoFecha = 'hoy' | 'mas30' | 'finMes' | 'mas1Anio';
export type AtajoRango = 'hoy' | 'ultimos30' | 'esteMes';

const dos = (n: number) => String(n).padStart(2, '0');

function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

function inicioDeMes(): string {
  const d = new Date();
  return isoLocal(new Date(d.getFullYear(), d.getMonth(), 1));
}

function finDeMes(): string {
  const d = new Date();
  return isoLocal(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

function enUnAnio(): string {
  const d = new Date();
  return isoLocal(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()));
}

const ATAJOS: Record<AtajoFecha, { etiqueta: string; descripcion: string; valor: () => string }> = {
  hoy: { etiqueta: 'Hoy', descripcion: 'Poner la fecha de hoy', valor: () => fechaLocal() },
  mas30: { etiqueta: '+30 días', descripcion: 'Poner la fecha de hoy más 30 días', valor: () => fechaLocal(30) },
  finMes: { etiqueta: 'Fin de este mes', descripcion: 'Poner el último día de este mes', valor: finDeMes },
  mas1Anio: { etiqueta: '+1 año', descripcion: 'Poner la fecha de hoy más un año', valor: enUnAnio },
};

const ATAJOS_RANGO: Record<AtajoRango, { etiqueta: string; descripcion: string; valor: () => { desde: string; hasta: string } }> = {
  hoy: { etiqueta: 'Hoy', descripcion: 'Filtrar solo hoy', valor: () => ({ desde: fechaLocal(), hasta: fechaLocal() }) },
  ultimos30: { etiqueta: 'Últimos 30 días', descripcion: 'Filtrar los últimos 30 días', valor: () => ({ desde: fechaLocal(-30), hasta: fechaLocal() }) },
  esteMes: { etiqueta: 'Este mes', descripcion: 'Filtrar este mes', valor: () => ({ desde: inicioDeMes(), hasta: finDeMes() }) },
};

function dentroDeLimites(valor: string, min?: string, max?: string) {
  return (!min || valor >= min) && (!max || valor <= max);
}

type PropsInput = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max'>;

interface CampoFechaProps extends PropsInput {
  id: string;
  valor: string;
  onCambiar: (valor: string) => void;
  min?: string;
  max?: string;
  /** Atajos que completan la fecha; por defecto «Hoy» y «+30 días». Con una lista vacía no se muestran. */
  atajos?: AtajoFecha[];
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * Campo de fecha común de la web: el calendario del navegador más atajos que completan el valor. Devuelve siempre
 * `AAAA-MM-DD` (o vacío).
 */
export function CampoFecha({ id, valor, onCambiar, min, max, atajos = ['hoy', 'mas30'], inputRef, disabled, className, ...resto }: CampoFechaProps) {
  return (
    <div className={['cf', className].filter(Boolean).join(' ')}>
      <input
        {...resto}
        ref={inputRef}
        id={id}
        type="date"
        className="cf__input"
        value={valor}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(evento) => onCambiar(evento.target.value)}
      />
      {atajos.length > 0 ? (
        <div className="cf__atajos" role="group" aria-label="Atajos de fecha">
          {atajos.map((clave) => {
            const atajo = ATAJOS[clave];
            const fecha = atajo.valor();
            return (
              <button
                key={clave}
                type="button"
                className="cf__atajo"
                aria-label={atajo.descripcion}
                title={atajo.descripcion}
                aria-pressed={valor === fecha}
                disabled={disabled || !dentroDeLimites(fecha, min, max)}
                onClick={() => onCambiar(fecha)}
              >
                {atajo.etiqueta}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

interface RangoFechasProps {
  idPrefijo: string;
  desde: string;
  hasta: string;
  onCambiar: (rango: { desde: string; hasta: string }) => void;
  etiquetas?: { desde: string; hasta: string };
  atajos?: AtajoRango[];
  disabled?: boolean;
  /** Clase de cada etiqueta, para que el rango use el estilo de los demás filtros de la barra. */
  claseCampo?: string;
}

/** Rango desde–hasta para filtros, con atajos «Hoy», «Últimos 30 días» y «Este mes». */
export function RangoFechas({
  idPrefijo,
  desde,
  hasta,
  onCambiar,
  etiquetas = { desde: 'Desde', hasta: 'Hasta' },
  atajos = ['hoy', 'ultimos30', 'esteMes'],
  disabled,
  claseCampo,
}: RangoFechasProps) {
  const claseEtiqueta = ['cf-rango__campo', claseCampo].filter(Boolean).join(' ');
  return (
    <div className="cf-rango" role="group" aria-label={`${etiquetas.desde} – ${etiquetas.hasta}`}>
      <label className={claseEtiqueta} htmlFor={`${idPrefijo}-desde`}>
        <span>{etiquetas.desde}</span>
        <input
          id={`${idPrefijo}-desde`}
          type="date"
          className="cf__input"
          value={desde}
          max={hasta || undefined}
          disabled={disabled}
          onChange={(evento) => onCambiar({ desde: evento.target.value, hasta })}
        />
      </label>
      <label className={claseEtiqueta} htmlFor={`${idPrefijo}-hasta`}>
        <span>{etiquetas.hasta}</span>
        <input
          id={`${idPrefijo}-hasta`}
          type="date"
          className="cf__input"
          value={hasta}
          min={desde || undefined}
          disabled={disabled}
          onChange={(evento) => onCambiar({ desde, hasta: evento.target.value })}
        />
      </label>
      {atajos.length > 0 ? (
        <div className="cf__atajos cf-rango__atajos" role="group" aria-label="Atajos de período">
          {atajos.map((clave) => {
            const atajo = ATAJOS_RANGO[clave];
            const rango = atajo.valor();
            return (
              <button
                key={clave}
                type="button"
                className="cf__atajo"
                aria-label={atajo.descripcion}
                title={atajo.descripcion}
                aria-pressed={desde === rango.desde && hasta === rango.hasta}
                disabled={disabled}
                onClick={() => onCambiar(rango)}
              >
                {atajo.etiqueta}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
