import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { Estacion } from '@gafer/contracts';
import type { Punto } from '../model/aura';
import { posicionRelativa } from '../model/imagen-plano';
import type { ImagenPlanoVista } from '../model/mapa-mapper';
import { marcadorDe } from '../model/marcador';
import { CapaAura } from './CapaAura';
import { MarcadorEstacion } from './MarcadorEstacion';
import './plano-con-imagen.css';

interface Props {
  nombre: string;
  imagen: ImagenPlanoVista;
  estaciones: Array<{ estacion: Estacion }>;
  seleccionadaId: string | null;
  onSeleccionar: (id: string | null) => void;
  /** GAF-102: capa opcional del mapa de calor. */
  aura?: boolean;
  /** Administración y Supervisión: arrastrar estaciones, o elegir una y hacer clic donde va. */
  editable?: boolean;
  onUbicar?: (estacionId: string, posicion: Punto) => void;
}

interface Arrastre {
  id: string;
  pointerId: number;
  /** Dónde se presionó, en pantalla: hasta pasar el umbral es un clic, no un arrastre. */
  inicio: { x: number; y: number };
  posicion: Punto;
  movida: boolean;
}

/** Píxeles que debe moverse el puntero para que el gesto cuente como arrastre y no como clic. */
const UMBRAL_ARRASTRE = 3;

const porcentaje = (n: number) => `${n * 100}%`;

/**
 * Plano con imagen de fondo (GAF-101): la imagen se escala para caber en el ancho disponible y en el alto de la
 * pantalla, y cada estación se dibuja con su posición relativa a la imagen (0 a 1), así queda en el mismo lugar con
 * cualquier tamaño. El área mide exactamente lo que mide la imagen dibujada (sin borde), por eso sirve para medir.
 *
 * Al ubicar: una estación se arrastra (el área captura el puntero, así el gesto termina aunque se suelte fuera), o se
 * elige (en la imagen, en la lista de las que faltan o en las tarjetas de la página) y se hace clic en su nuevo lugar.
 */
export function PlanoConImagen({ nombre, imagen, estaciones, seleccionadaId, onSeleccionar, aura = true, editable = false, onUbicar }: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  /** El clic que el navegador dispara al terminar un gesto de puntero ya se atendió al soltar. */
  const ignorarClic = useRef(false);
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  const [moviendo, setMoviendo] = useState<string | null>(null);
  /** Posiciones recién guardadas: la estación se queda donde se dejó mientras se guarda. */
  const [guardadas, setGuardadas] = useState<{ imagen: ImagenPlanoVista; posiciones: Record<string, Punto> }>({ imagen, posiciones: {} });
  const [seleccionPrevia, setSeleccionPrevia] = useState(seleccionadaId);

  // Una estación elegida fuera de la imagen (las tarjetas de la página) queda lista para moverse.
  if (seleccionadaId !== seleccionPrevia) {
    setSeleccionPrevia(seleccionadaId);
    if (editable && seleccionadaId) setMoviendo(seleccionadaId);
  }
  // La imagen nueva (releída o actualizada al guardar) ya trae las posiciones guardadas.
  const pendientes = guardadas.imagen === imagen ? guardadas.posiciones : {};
  if (guardadas.imagen !== imagen) setGuardadas({ imagen, posiciones: {} });

  const posicionActual = (id: string): Punto | undefined =>
    arrastre?.id === id && arrastre.movida ? arrastre.posicion : (pendientes[id] ?? imagen.ubicaciones[id]);

  const ubicadas = estaciones.flatMap((e) => {
    const posicion = posicionActual(e.estacion.id);
    return posicion ? [{ ...e, posicion }] : [];
  });
  const sinUbicar = estaciones.filter((e) => !posicionActual(e.estacion.id));
  const heredadas = new Set(imagen.heredadas);
  const numeroDe = (id: string) => estaciones.find((e) => e.estacion.id === id)?.estacion.numero;

  const activo = arrastre !== null || moviendo !== null;
  useEffect(() => {
    if (!activo) return;
    function alPresionar(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      setArrastre(null);
      setMoviendo(null);
    }
    document.addEventListener('keydown', alPresionar);
    return () => document.removeEventListener('keydown', alPresionar);
  }, [activo]);

  function posicionDe(e: { clientX: number; clientY: number }): Punto | null {
    const area = areaRef.current;
    return area ? posicionRelativa(e.clientX, e.clientY, area.getBoundingClientRect()) : null;
  }

  function guardar(id: string, posicion: Punto) {
    setGuardadas((g) => ({ ...g, posiciones: { ...g.posiciones, [id]: posicion } }));
    onUbicar?.(id, posicion);
  }

  function elegir(id: string) {
    setMoviendo(id === moviendo ? null : id);
    onSeleccionar(id);
  }

  function empezarArrastre(e: PointerEvent<HTMLButtonElement>, id: string, posicion: Punto) {
    if (!editable || e.button !== 0) return;
    e.stopPropagation();
    ignorarClic.current = false;
    try {
      areaRef.current?.setPointerCapture?.(e.pointerId);
    } catch {
      // Sin captura el gesto sigue funcionando mientras el puntero esté sobre la imagen.
    }
    setArrastre({ id, pointerId: e.pointerId, inicio: { x: e.clientX, y: e.clientY }, posicion, movida: false });
  }

  function moverArrastre(e: PointerEvent<HTMLDivElement>) {
    if (!arrastre || e.pointerId !== arrastre.pointerId) return;
    const movida = arrastre.movida || Math.hypot(e.clientX - arrastre.inicio.x, e.clientY - arrastre.inicio.y) > UMBRAL_ARRASTRE;
    const posicion = movida ? (posicionDe(e) ?? arrastre.posicion) : arrastre.posicion;
    setArrastre({ ...arrastre, posicion, movida });
  }

  function soltarArrastre(e: PointerEvent<HTMLDivElement>) {
    if (!arrastre || e.pointerId !== arrastre.pointerId) return;
    setArrastre(null);
    // El navegador dispara el clic justo después de soltar; si no llega, la marca no debe comerse el clic siguiente.
    ignorarClic.current = true;
    window.setTimeout(() => {
      ignorarClic.current = false;
    }, 0);
    if (!arrastre.movida) {
      elegir(arrastre.id);
      return;
    }
    guardar(arrastre.id, posicionDe(e) ?? arrastre.posicion);
    setMoviendo(null);
  }

  function cancelarArrastre(e: PointerEvent<HTMLDivElement>) {
    if (arrastre && e.pointerId === arrastre.pointerId) setArrastre(null);
  }

  function clicEnImagen(e: MouseEvent<HTMLDivElement>) {
    if (ignorarClic.current) {
      ignorarClic.current = false;
      return;
    }
    if (!editable || !moviendo) return;
    const posicion = posicionDe(e);
    if (!posicion) return;
    guardar(moviendo, posicion);
    setMoviendo(null);
  }

  const clase = ['plano-imagen__area', editable ? 'plano-imagen__area--editable' : '', moviendo ? 'plano-imagen__area--ubicando' : '']
    .filter(Boolean)
    .join(' ');
  const moviendoUbicada = moviendo !== null && posicionActual(moviendo) !== undefined;

  return (
    <div className="plano-imagen">
      {editable && moviendo ? (
        <p className="plano-imagen__estado" role="status">
          <span>
            {moviendoUbicada
              ? `Moviendo estación N.° ${numeroDe(moviendo)} — haga clic en el nuevo lugar · Esc para cancelar`
              : `Ubicando estación N.° ${numeroDe(moviendo)} — haga clic en su lugar · Esc para cancelar`}
          </span>
          <button type="button" className="plano-imagen__cancelar" onClick={() => setMoviendo(null)}>
            Cancelar
          </button>
        </p>
      ) : null}
      <div
        ref={areaRef}
        className={clase}
        data-testid="plano-imagen-area"
        onPointerDown={() => {
          ignorarClic.current = false;
        }}
        onPointerMove={moverArrastre}
        onPointerUp={soltarArrastre}
        onPointerCancel={cancelarArrastre}
        onDragStart={(e) => e.preventDefault()}
        onClick={clicEnImagen}
      >
        <img className="plano-imagen__fondo" src={imagen.url} alt={`Imagen de fondo de ${nombre}`} draggable={false} />
        {aura ? <CapaAura estaciones={ubicadas} /> : null}
        {ubicadas.map(({ estacion, posicion }) => (
          <button
            type="button"
            key={estacion.id}
            aria-label={`Estación ${estacion.numero} · ${marcadorDe(estacion).textoTipo} · ${marcadorDe(estacion).textoEstado}`}
            draggable={false}
            className={[
              'plano-imagen__estacion',
              estacion.id === seleccionadaId ? 'plano-imagen__estacion--seleccionada' : '',
              editable && estacion.id === moviendo ? 'plano-imagen__estacion--moviendo' : '',
              arrastre?.id === estacion.id && arrastre.movida ? 'plano-imagen__estacion--arrastrando' : '',
              heredadas.has(estacion.id) ? 'plano-imagen__estacion--heredada' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            title={heredadas.has(estacion.id) ? 'Ubicación tomada de otra versión del plano' : undefined}
            style={{ left: porcentaje(posicion.x), top: porcentaje(posicion.y) }}
            onPointerDown={(e) => empezarArrastre(e, estacion.id, posicion)}
            onClick={(e) => {
              e.stopPropagation();
              if (ignorarClic.current) {
                ignorarClic.current = false;
                return;
              }
              if (editable) elegir(estacion.id);
              else onSeleccionar(estacion.id);
            }}
          >
            <MarcadorEstacion estacion={estacion} aura={false} decorativo />
          </button>
        ))}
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
                className={estacion.id === moviendo ? 'plano-imagen__pendiente plano-imagen__pendiente--activa' : 'plano-imagen__pendiente'}
                aria-label={`Ubicar la estación N.° ${estacion.numero}`}
                aria-pressed={estacion.id === moviendo}
                onClick={() => elegir(estacion.id)}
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
          Arrastre una estación o selecciónela y haga clic en la imagen para moverla.
          {sinUbicar.length > 0 ? ' Para ubicar una que falta, elíjala en la lista y haga clic en la imagen.' : ''}
        </p>
      ) : null}
    </div>
  );
}
