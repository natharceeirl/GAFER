import type { ReactNode } from 'react';
import { EstadoVisitaEstacionSchema, LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO, TIPOS_DISPOSITIVO } from '@gafer/contracts';
import type { TipoDispositivo } from '@gafer/contracts';
import { CirculoEstado, TrianguloTipo } from './MarcadorEstacion';

interface Item {
  muestra: ReactNode;
  texto: string;
  detalle?: string;
}

interface Grupo {
  titulo: string;
  nota?: string;
  items: Item[];
}

const clase = (muestra: string) => <span className={`mapa-leyenda__muestra mapa-leyenda__muestra--${muestra}`} aria-hidden="true" />;

const AURA: Grupo = {
  titulo: 'Aura · tendencia de las últimas 4 inspecciones',
  nota: 'Sube o baja un nivel por visita y se cuenta desde la visita siguiente a la instalación.',
  items: [
    { muestra: clase('aura-sin-color'), texto: 'Sin aura' },
    { muestra: clase('aura-verde'), texto: 'Verde' },
    { muestra: clase('aura-amarillo'), texto: 'Amarillo' },
    { muestra: clase('aura-naranja'), texto: 'Naranja' },
    { muestra: clase('aura-rojo'), texto: 'Rojo' },
  ],
};

const CAMBIOS: Grupo = {
  titulo: 'Cambios en la visita',
  items: [
    { muestra: clase('reubicada'), texto: 'Reubicada', detalle: 'flecha desde donde estaba' },
    { muestra: clase('nueva'), texto: 'Nueva', detalle: 'instalada en esta visita' },
  ],
};

function grupos(aura: boolean, conSinEspecificar: boolean): Grupo[] {
  const tipos: TipoDispositivo[] = [...TIPOS_DISPOSITIVO, ...(conSinEspecificar ? (['TRAMPA_SIN_ESPECIFICAR'] as const) : [])];
  return [
    {
      titulo: 'Tipo de dispositivo · triángulo',
      items: tipos.map((t) => ({
        muestra: <TrianguloTipo tipo={t} />,
        texto: LEYENDA_TIPO_DISPOSITIVO[t].texto,
        ...(t === 'TRAMPA_SIN_ESPECIFICAR' ? { detalle: 'registrada antes como otra trampa' } : {}),
      })),
    },
    {
      titulo: 'Estado en la visita · círculo',
      items: EstadoVisitaEstacionSchema.options.map((e) => ({ muestra: <CirculoEstado estado={e} />, texto: LEYENDA_ESTADO_VISITA[e].texto })),
    },
    ...(aura ? [AURA] : []),
    CAMBIOS,
  ];
}

interface Props {
  /** Si el mapa muestra la capa del aura (tendencia de consumo, §5). */
  aura: boolean;
  /** Activa o desactiva el aura; sin esto la leyenda no ofrece el interruptor. */
  onCambiarAura?: (aura: boolean) => void;
  /** Alguna estación del plano es una trampa registrada antes de GAF-102 sin su tipo. */
  conSinEspecificar?: boolean;
}

/**
 * Leyenda del mapa murino con la de los reportes de GAFER (GAF-102): el tipo de dispositivo (triángulo) y el estado en
 * la visita (círculo) por separado; el aura es una capa opcional que se activa desde aquí.
 */
export function LeyendaMapa({ aura, onCambiarAura, conSinEspecificar = false }: Props) {
  return (
    <aside className="mapa-leyenda" aria-label="Leyenda del mapa">
      <h3 className="mapa-leyenda__titulo">Leyenda</h3>
      {onCambiarAura ? (
        <label className="mapa-leyenda__interruptor">
          <input type="checkbox" checked={aura} onChange={(e) => onCambiarAura(e.target.checked)} />
          <span>Mostrar aura (tendencia de consumo)</span>
        </label>
      ) : null}
      {grupos(aura, conSinEspecificar).map((g) => (
        <div key={g.titulo} className="mapa-leyenda__grupo">
          <p className="mapa-leyenda__subtitulo">{g.titulo}</p>
          <ul className="mapa-leyenda__lista">
            {g.items.map((i) => (
              <li key={i.texto} className="mapa-leyenda__item">
                {i.muestra}
                <span>{i.texto}</span>
                {i.detalle ? <small className="mapa-leyenda__detalle">{i.detalle}</small> : null}
              </li>
            ))}
          </ul>
          {g.nota ? <p className="mapa-leyenda__nota">{g.nota}</p> : null}
        </div>
      ))}
    </aside>
  );
}
