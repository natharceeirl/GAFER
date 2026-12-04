import type { ReactNode } from 'react';
import type { ColorAura } from '@gafer/contracts';
import './station-tag.css';

const AURA_A_CLASE: Record<ColorAura, string> = {
  SIN_COLOR: 'station-tag--sin-color',
  VERDE: 'station-tag--verde',
  AMARILLO: 'station-tag--amarillo',
  NARANJA: 'station-tag--naranja',
  ROJO: 'station-tag--rojo',
};

interface StationTagProps {
  /** Marcador de la estación (lo dibuja la feature: forma, colores y número). */
  icono: ReactNode;
  /** Texto corto bajo el marcador: tipo y estado de la estación. */
  etiqueta: string;
  /** Aura de tendencia; `null` cuando la capa del aura está desactivada (tarjeta neutra). */
  aura: ColorAura | null;
}

/**
 * La estación de campo, como la etiqueta física numerada de un cebadero. Con el aura activada, su nivel inunda toda la
 * tarjeta en un color sólido —nunca un acento tenue— para que una escalada se note sin leer texto.
 */
export function StationTag({ icono, etiqueta, aura }: StationTagProps) {
  return (
    <div className={`station-tag ${AURA_A_CLASE[aura ?? 'SIN_COLOR']}`}>
      <span className="station-tag__icono">{icono}</span>
      <span className="station-tag__label">
        {etiqueta}
        {aura ? <small className="station-tag__aura">{aura === 'SIN_COLOR' ? 'sin tendencia' : `aura ${aura.toLowerCase()}`}</small> : null}
      </span>
    </div>
  );
}
