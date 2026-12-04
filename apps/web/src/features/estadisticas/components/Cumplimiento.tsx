import { porcentaje, tonoCumplimiento } from '../model/formato';

/** Cumplimiento de una fila de tabla: porcentaje con el tono del semáforo y una barra corta de apoyo. */
export function Cumplimiento({ pct }: { pct: number }) {
  const tono = tonoCumplimiento(pct);
  const ancho = Math.max(0, Math.min(100, pct));
  return (
    <span className={`dash-cumpl dash-cumpl--${tono}`}>
      <span className="dash-cumpl__valor">{porcentaje(pct)}</span>
      <span className="dash-cumpl__pista" aria-hidden="true">
        <span className="dash-cumpl__barra" style={{ width: `${ancho}%` }} />
      </span>
    </span>
  );
}
