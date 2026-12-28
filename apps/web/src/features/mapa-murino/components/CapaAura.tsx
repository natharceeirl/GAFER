import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Estacion } from '@gafer/contracts';
import type { Punto } from '../model/aura';
import { paletaCalorDelTema, rasterDeCalor, volcarEnLienzo } from '../model/campo-calor';

interface Tamano {
  ancho: number;
  alto: number;
}

/**
 * Mapa de calor del aura sobre la imagen del plano (spec §5.4): el mismo campo que el terreno dibujado y el PDF. Las
 * posiciones son relativas a la imagen (0 a 1); el campo se calcula en píxeles del área para que las manchas sean
 * redondas con cualquier proporción. El <canvas> tiene el tamaño de la grilla y el navegador lo estira con suavizado.
 */
export function CapaAura({ estaciones }: { estaciones: Array<{ estacion: Estacion; posicion: Punto }> }) {
  const lienzoRef = useRef<HTMLCanvasElement>(null);
  const [tamano, setTamano] = useState<Tamano>({ ancho: 0, alto: 0 });
  const [tema, setTema] = useState(0);

  // El área mide lo que mide la imagen dibujada: se sigue su tamaño (ventana, paneles plegables).
  useLayoutEffect(() => {
    const area = lienzoRef.current?.parentElement;
    if (!area) return;
    const medir = () => {
      const { width, height } = area.getBoundingClientRect();
      setTamano((t) => (t.ancho === width && t.alto === height ? t : { ancho: width, alto: height }));
    };
    medir();
    const observador = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null;
    observador?.observe(area);
    const imagen = area.querySelector('img');
    imagen?.addEventListener('load', medir);
    return () => {
      observador?.disconnect();
      imagen?.removeEventListener('load', medir);
    };
  }, []);

  // Los colores del aura salen del tema (claro u oscuro).
  useEffect(() => {
    const cambio = () => setTema((n) => n + 1);
    const observador = new MutationObserver(cambio);
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const medio = window.matchMedia('(prefers-color-scheme: dark)');
    medio.addEventListener('change', cambio);
    return () => {
      observador.disconnect();
      medio.removeEventListener('change', cambio);
    };
  }, []);

  // La lista llega nueva en cada render del plano: el campo solo se recalcula si cambian posiciones o auras.
  const clave = JSON.stringify(estaciones.map(({ estacion, posicion }) => [posicion.x, posicion.y, estacion.colorAura]));

  useEffect(() => {
    const lienzo = lienzoRef.current;
    if (!lienzo) return;
    const { ancho, alto } = tamano;
    const relativas = JSON.parse(clave) as Array<[number, number, Estacion['colorAura']]>;
    const focos = relativas.map(([x, y, colorAura]) => ({ x: x * ancho, y: y * alto, colorAura }));
    const estilo = getComputedStyle(lienzo);
    const raster = rasterDeCalor({ focos, posiciones: focos, ancho, alto, paleta: paletaCalorDelTema((t) => estilo.getPropertyValue(t)) });
    if (raster) {
      volcarEnLienzo(lienzo, raster);
      lienzo.hidden = false;
    } else {
      lienzo.hidden = true;
    }
  }, [clave, tamano, tema]);

  return <canvas ref={lienzoRef} className="plano-imagen__aura" data-capa="aura" aria-hidden="true" />;
}
