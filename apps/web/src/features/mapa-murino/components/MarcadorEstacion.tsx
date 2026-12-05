import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO } from '@gafer/contracts';
import type { ColorAura, Estacion, EstadoVisitaEstacion, TipoDispositivo } from '@gafer/contracts';
import { marcadorDe, PROPORCION_CIRCULO, RADIO_AURA_MARCADOR, RADIO_MARCADOR, verticesTriangulo } from '../model/marcador';

/** Tinta del contorno: el triángulo amarillo y el círculo crema se leen sobre cualquier fondo. */
const CONTORNO = '#1c1c1c';

const COLOR_AURA: Record<Exclude<ColorAura, 'SIN_COLOR'>, string> = {
  VERDE: 'var(--gf-verde)',
  AMARILLO: 'var(--gf-amarillo)',
  NARANJA: 'var(--gf-naranja)',
  ROJO: 'var(--gf-rojo)',
};

const puntos = (radio: number, centro = { x: 0, y: 0 }) =>
  verticesTriangulo(centro, radio)
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(' ');

interface Props {
  estacion: Estacion;
  /** Capa opcional del aura (tendencia de consumo, §5): halo del color del nivel. */
  aura: boolean;
  /** Lado del dibujo en píxeles. */
  tamano?: number;
  /** Dentro de un control que ya tiene nombre (p. ej. un botón): no se anuncia aparte. */
  decorativo?: boolean;
}

/**
 * Marcador de una estación con la leyenda de GAFER (GAF-102): triángulo del color del tipo de dispositivo, círculo
 * inscrito del color del estado en la visita y el número; con el aura activada, su halo detrás.
 */
export function MarcadorEstacion({ estacion, aura, tamano = 34, decorativo = false }: Props) {
  const m = marcadorDe(estacion);
  const conAura = aura && estacion.colorAura !== 'SIN_COLOR';
  const lado = RADIO_AURA_MARCADOR + 2;
  const accesible = decorativo
    ? { 'aria-hidden': true as const }
    : { role: 'img', 'aria-label': `Estación ${estacion.numero} · ${m.textoTipo} · ${m.textoEstado}` };

  return (
    <svg
      className="marcador-estacion"
      width={tamano}
      height={tamano}
      viewBox={`${-lado} ${-lado} ${lado * 2} ${lado * 2}`}
      data-tipo={m.tipo}
      data-estado={m.estado}
      {...accesible}
    >
      {conAura ? (
        <circle
          data-capa="aura"
          data-aura={estacion.colorAura}
          r={RADIO_AURA_MARCADOR}
          fill={COLOR_AURA[estacion.colorAura as Exclude<ColorAura, 'SIN_COLOR'>]}
          fillOpacity={0.35}
        />
      ) : null}
      <polygon points={puntos(RADIO_MARCADOR)} fill={m.colorTipo} stroke={CONTORNO} strokeWidth={1.2} strokeLinejoin="round" />
      <circle data-capa="estado" r={RADIO_MARCADOR * PROPORCION_CIRCULO} fill={m.colorEstado} stroke={CONTORNO} strokeWidth={0.9} />
      <text
        y={0.5}
        textAnchor="middle"
        dominantBaseline="middle"
        fontFamily="'JetBrains Mono', monospace"
        fontWeight={700}
        fontSize={estacion.numero >= 100 ? 6.5 : 8.5}
        fill={CONTORNO}
      >
        {estacion.numero}
      </text>
    </svg>
  );
}

/** Muestra de la leyenda: triángulo del tipo de dispositivo. */
export function TrianguloTipo({ tipo }: { tipo: TipoDispositivo }) {
  return (
    <svg className="marcador-muestra" width={18} height={18} viewBox="-9 -9 18 18" aria-hidden="true">
      <polygon points={puntos(8, { x: 0, y: 1 })} fill={LEYENDA_TIPO_DISPOSITIVO[tipo].color} stroke={CONTORNO} strokeWidth={1} strokeLinejoin="round" />
    </svg>
  );
}

/** Muestra de la leyenda: círculo del estado en la visita. */
export function CirculoEstado({ estado }: { estado: EstadoVisitaEstacion }) {
  return (
    <svg className="marcador-muestra" width={18} height={18} viewBox="-9 -9 18 18" aria-hidden="true">
      <circle r={6} fill={LEYENDA_ESTADO_VISITA[estado].color} stroke={CONTORNO} strokeWidth={1} />
    </svg>
  );
}
