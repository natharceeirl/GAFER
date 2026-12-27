import { useId } from 'react';
import type { ColorAura, Estacion } from '@gafer/contracts';
import type { Punto } from '../model/aura';

type NivelAura = Exclude<ColorAura, 'SIN_COLOR'>;

const NIVELES_AURA: Record<NivelAura, { color: string; radio: number; opacidad: number }> = {
  VERDE: { color: 'var(--gf-verde)', radio: 48, opacidad: 0.68 },
  AMARILLO: { color: 'var(--gf-amarillo)', radio: 64, opacidad: 0.74 },
  NARANJA: { color: 'var(--gf-naranja)', radio: 80, opacidad: 0.8 },
  ROJO: { color: 'var(--gf-rojo)', radio: 96, opacidad: 0.86 },
};
const niveles = Object.keys(NIVELES_AURA) as NivelAura[];

export function GradienteAura({ id, nivel }: { id: string; nivel: NivelAura }) {
  const { color, opacidad } = NIVELES_AURA[nivel];

  return (
    <radialGradient id={id}>
      <stop offset="0%" stopColor={color} stopOpacity={opacidad} />
      <stop offset="35%" stopColor={color} stopOpacity={opacidad * 0.8} />
      <stop offset="70%" stopColor={color} stopOpacity={opacidad * 0.35} />
      <stop offset="100%" stopColor={color} stopOpacity={0} />
    </radialGradient>
  );
}

export function CapaAura({ estaciones }: { estaciones: Array<{ estacion: Estacion; posicion: Punto }> }) {
  const idCapa = useId();

  // Sin viewBox, las coordenadas en % siguen la imagen y los radios se mantienen en píxeles.
  return (
    <svg className="plano-imagen__aura" aria-hidden="true" pointerEvents="none">
      <defs>
        {niveles.map((nivel) => <GradienteAura key={nivel} id={`${idCapa}-${nivel}`} nivel={nivel} />)}
      </defs>
      {estaciones.map(({ estacion, posicion }) => {
        const nivel = estacion.colorAura;
        if (nivel === 'SIN_COLOR') return null;

        return (
          <circle
            key={estacion.id}
            data-capa="aura"
            data-aura={estacion.colorAura}
            cx={`${posicion.x * 100}%`}
            cy={`${posicion.y * 100}%`}
            r={NIVELES_AURA[nivel].radio}
            fill={`url(#${idCapa}-${nivel})`}
          />
        );
      })}
    </svg>
  );
}
