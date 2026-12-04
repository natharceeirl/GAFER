import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { Estacion } from '@gafer/contracts';
import type { Punto } from '../model/aura';
import { posicionRelativa } from '../model/imagen-plano';
import type { ImagenPlanoVista } from '../model/mapa-mapper';
import { marcadorDe } from '../model/marcador';
import { MarcadorEstacion } from './MarcadorEstacion';
import './plano-con-imagen.css';

interface Props {
  nombre: string;
  imagen: ImagenPlanoVista;
  estaciones: Array<{ estacion: Estacion }>;
  seleccionadaId: string | null;
  onSeleccionar: (id: string) => void;
  /** GAF-102: capa opcional del aura (halo de cada estación). */
  aura?: boolean;
  /** Administración y Supervisión: arrastrar estaciones y ubicar las que faltan con un clic. */
  editable?: boolean;
  onUbicar?: (estacionId: string, posicion: Punto) => void;
}

const porcentaje = (n: number) => `${n * 100}%`;

/**
 * Plano con imagen de fondo (GAF-101): la imagen se escala para caber en el ancho disponible y en el alto de la
 * pantalla, y cada estación se dibuja con su posición relativa a la imagen (0 a 1), así queda en el mismo lugar con
 * cualquier tamaño. El área mide exactamente lo que mide la imagen dibujada (sin borde), por eso sirve para medir.
 */
export function PlanoConImagen({ nombre, imagen, estaciones, seleccionadaId, onSeleccionar, aura = true, editable = false, onUbicar }: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [arrastre, setArrastre] = useState<{ id: string; posicion: Punto } | null>(null);
  const [porUbicar, setPorUbicar] = useState<string | null>(null);

  const ubicadas = estaciones.flatMap((e) => {
    const posicion = arrastre?.id === e.estacion.id ? arrastre.posicion : imagen.ubicaciones[e.estacion.id];
    return posicion ? [{ ...e, posicion }] : [];
  });
  const sinUbicar = estaciones.filter((e) => !imagen.ubicaciones[e.estacion.id] && arrastre?.id !== e.estacion.id);
  const heredadas = new Set(imagen.heredadas);

  function posicionDe(e: { clientX: number; clientY: number }): Punto | null {
    const area = areaRef.current;
    return area ? posicionRelativa(e.clientX, e.clientY, area.getBoundingClientRect()) : null;
  }

  function empezarArrastre(e: PointerEvent<HTMLButtonElement>, id: string, posicion: Punto) {
    if (!editable) return;
    e.stopPropagation();
    setPorUbicar(null);
    setArrastre({ id, posicion });
  }

  function moverArrastre(e: PointerEvent<HTMLDivElement>) {
    if (!arrastre) return;
    const posicion = posicionDe(e);
    if (posicion) setArrastre({ ...arrastre, posicion });
  }

  function soltarArrastre(e: PointerEvent<HTMLDivElement>) {
    if (!arrastre) return;
    const posicion = posicionDe(e) ?? arrastre.posicion;
    setArrastre(null);
    onUbicar?.(arrastre.id, posicion);
  }

  function clicEnImagen(e: MouseEvent<HTMLDivElement>) {
    if (!editable || !porUbicar) return;
    const posicion = posicionDe(e);
    if (!posicion) return;
    onUbicar?.(porUbicar, posicion);
    setPorUbicar(null);
  }

  const clase = ['plano-imagen__area', editable ? 'plano-imagen__area--editable' : '', porUbicar ? 'plano-imagen__area--ubicando' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div className="plano-imagen">
      <div
        ref={areaRef}
        className={clase}
        data-testid="plano-imagen-area"
        onPointerMove={moverArrastre}
        onPointerUp={soltarArrastre}
        onPointerLeave={() => setArrastre(null)}
        onClick={clicEnImagen}
      >
        <img className="plano-imagen__fondo" src={imagen.url} alt={`Imagen de fondo de ${nombre}`} draggable={false} />
        {ubicadas.map(({ estacion, posicion }) => (
          <button
            type="button"
            key={estacion.id}
            aria-label={`Estación ${estacion.numero} · ${marcadorDe(estacion).textoTipo} · ${marcadorDe(estacion).textoEstado}`}
            className={[
              'plano-imagen__estacion',
              estacion.id === seleccionadaId ? 'plano-imagen__estacion--seleccionada' : '',
              heredadas.has(estacion.id) ? 'plano-imagen__estacion--heredada' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            title={heredadas.has(estacion.id) ? 'Ubicación tomada de otra versión del plano' : undefined}
            style={{ left: porcentaje(posicion.x), top: porcentaje(posicion.y) }}
            onPointerDown={(e) => empezarArrastre(e, estacion.id, posicion)}
            onClick={(e) => {
              e.stopPropagation();
              onSeleccionar(estacion.id);
            }}
          >
            <MarcadorEstacion estacion={estacion} aura={aura} decorativo />
          </button>
        ))}
        {porUbicar ? (
          <div className="plano-imagen__aviso" aria-live="polite">
            Haga clic en la imagen donde está la estación N.° {estaciones.find((e) => e.estacion.id === porUbicar)?.estacion.numero}
          </div>
        ) : null}
      </div>

      <a className="plano-imagen__completa" href={imagen.url} target="_blank" rel="noopener noreferrer">
        Ver la imagen a tamaño completo
      </a>

      {sinUbicar.length > 0 ? (
        <p className="plano-imagen__pendientes">
          Sin ubicar en la imagen:{' '}
          {sinUbicar.map(({ estacion }) =>
            editable ? (
              <button
                type="button"
                key={estacion.id}
                className={estacion.id === porUbicar ? 'plano-imagen__pendiente plano-imagen__pendiente--activa' : 'plano-imagen__pendiente'}
                aria-label={`Ubicar la estación N.° ${estacion.numero}`}
                aria-pressed={estacion.id === porUbicar}
                onClick={() => setPorUbicar(estacion.id === porUbicar ? null : estacion.id)}
              >
                N.° {estacion.numero}
              </button>
            ) : (
              <span key={estacion.id} className="plano-imagen__pendiente">
                N.° {estacion.numero}
              </span>
            ),
          )}
        </p>
      ) : null}
      {editable ? (
        <p className="mapa-terreno__ayuda">
          Arrastre una estación para moverla. Para ubicar una que falta, elíjala en la lista y haga clic en la imagen.
        </p>
      ) : null}
    </div>
  );
}
