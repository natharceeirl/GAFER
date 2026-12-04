interface Item {
  muestra: string;
  texto: string;
  detalle?: string;
}

interface Grupo {
  titulo: string;
  nota?: string;
  items: Item[];
}

const GRUPOS: Grupo[] = [
  {
    titulo: 'Ícono · estado en esta visita',
    items: [
      { muestra: 'icono-verde', texto: 'Sin consumo' },
      { muestra: 'icono-rojo', texto: 'Con consumo' },
    ],
  },
  {
    titulo: 'Aura · tendencia de las últimas 4 inspecciones',
    nota: 'Sube o baja un nivel por visita y se cuenta desde la visita siguiente a la instalación.',
    items: [
      { muestra: 'aura-sin-color', texto: 'Sin aura' },
      { muestra: 'aura-verde', texto: 'Verde' },
      { muestra: 'aura-amarillo', texto: 'Amarillo' },
      { muestra: 'aura-naranja', texto: 'Naranja' },
      { muestra: 'aura-rojo', texto: 'Rojo' },
    ],
  },
  {
    titulo: 'Forma',
    items: [
      { muestra: 'circulo', texto: 'Círculo', detalle: 'cebo raticida' },
      { muestra: 'cuadrado', texto: 'Cuadrado', detalle: 'otra trampa' },
    ],
  },
  {
    titulo: 'Cambios en la visita',
    items: [
      { muestra: 'reubicada', texto: 'Reubicada', detalle: 'flecha desde donde estaba' },
      { muestra: 'nueva', texto: 'Nueva', detalle: 'instalada en esta visita' },
    ],
  },
];

/** Leyenda del mapa murino: siempre a la vista, con una muestra de cada símbolo que se dibuja sobre el plano. */
export function LeyendaMapa() {
  return (
    <aside className="mapa-leyenda" aria-label="Leyenda del mapa">
      <h3 className="mapa-leyenda__titulo">Leyenda</h3>
      {GRUPOS.map((g) => (
        <div key={g.titulo} className="mapa-leyenda__grupo">
          <p className="mapa-leyenda__subtitulo">{g.titulo}</p>
          <ul className="mapa-leyenda__lista">
            {g.items.map((i) => (
              <li key={i.texto} className="mapa-leyenda__item">
                <span className={`mapa-leyenda__muestra mapa-leyenda__muestra--${i.muestra}`} aria-hidden="true" />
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
