import { describe, it, expect } from 'vitest';
import {
  ajustarImagen,
  contenidoAPantalla,
  RADIO_TOQUE_PT,
  estacionTocada,
  limitarVista,
  normalizadoAPantalla,
  pantallaANormalizado,
  tocaImagen,
  zoomEnPunto,
  vistaGeneral,
  ESCALA_MAX,
  VISTA_INICIAL,
  type VistaMapa,
} from './mapa-geometria';

// Visor 400x300 con una imagen 1000x500: se ajusta a 400x200, centrada (y = 50).
const RECT = ajustarImagen(400, 300, 1000, 500);

describe('geometría del plano', () => {
  it('ajusta la imagen sin recortar y centrada', () => {
    expect(RECT).toEqual({ x: 0, y: 50, ancho: 400, alto: 200 });
    expect(ajustarImagen(300, 400, 1000, 500)).toEqual({ x: 0, y: 400 / 2 - 75, ancho: 300, alto: 150 });
  });

  it('normaliza un toque a 0..1 sobre la imagen sin zoom', () => {
    expect(pantallaANormalizado(200, 150, VISTA_INICIAL, RECT)).toEqual({ x: 0.5, y: 0.5 });
    expect(pantallaANormalizado(100, 100, VISTA_INICIAL, RECT)).toEqual({ x: 0.25, y: 0.25 });
  });

  it('la misma posición normalizada se obtiene con cualquier zoom y desplazamiento', () => {
    const objetivo = { x: 0.3, y: 0.7 };
    const vistas: VistaMapa[] = [
      VISTA_INICIAL,
      { escala: 2, tx: -120, ty: -30 },
      { escala: 4.5, tx: -900, ty: -400 },
      { escala: 1.3, tx: -20, ty: 0 },
    ];
    for (const vista of vistas) {
      const p = normalizadoAPantalla(objetivo, vista, RECT);
      const n = pantallaANormalizado(p.x, p.y, vista, RECT);
      expect(n.x).toBeCloseTo(objetivo.x, 10);
      expect(n.y).toBeCloseTo(objetivo.y, 10);
    }
  });

  it('un toque fuera de la imagen se recorta a 0..1 y no cuenta como toque sobre ella', () => {
    expect(pantallaANormalizado(-50, 10, VISTA_INICIAL, RECT)).toEqual({ x: 0, y: 0 });
    expect(pantallaANormalizado(900, 900, VISTA_INICIAL, RECT)).toEqual({ x: 1, y: 1 });
    expect(tocaImagen(200, 10, VISTA_INICIAL, RECT)).toBe(false);
    expect(tocaImagen(200, 120, VISTA_INICIAL, RECT)).toBe(true);
  });

  it('el arrastre tampoco sale de la imagen aunque el dedo salga del visor con zoom', () => {
    const vista = { escala: 3, tx: -400, ty: -150 };
    const n = pantallaANormalizado(5000, -5000, vista, RECT);
    expect(n).toEqual({ x: 1, y: 0 });
  });

  it('detecta la estación más cercana dentro de 22 pt en pantalla, sea cual sea el zoom', () => {
    const marcadores = [
      { numero: 1, posicion: { x: 0.5, y: 0.5 } },
      { numero: 2, posicion: { x: 0.52, y: 0.5 } },
    ];
    expect(estacionTocada(200, 150, marcadores, VISTA_INICIAL, RECT)).toBe(1);
    expect(estacionTocada(215, 150, marcadores, VISTA_INICIAL, RECT)).toBe(2);
    expect(estacionTocada(300, 150, marcadores, VISTA_INICIAL, RECT)).toBeNull();
    // Con 4x de zoom la estación 1 queda en otro lugar de la pantalla y se toca allí.
    const vista = { escala: 4, tx: -600, ty: -400 };
    const p = normalizadoAPantalla({ x: 0.5, y: 0.5 }, vista, RECT);
    expect(estacionTocada(p.x + 10, p.y - 10, marcadores, vista, RECT)).toBe(1);
  });

  it('limita zoom y desplazamiento', () => {
    expect(limitarVista({ escala: 20, tx: 50, ty: 50 }, 400, 300)).toEqual({ escala: ESCALA_MAX, tx: 0, ty: 0 });
    expect(limitarVista({ escala: 0.2, tx: -500, ty: -500 }, 400, 300)).toEqual(VISTA_INICIAL);
    const v = limitarVista({ escala: 2, tx: -9999, ty: -9999 }, 400, 300);
    expect(v).toEqual({ escala: 2, tx: -400, ty: -300 });
  });

  it('el zoom en un punto mantiene fijo lo que hay bajo los dedos', () => {
    const antes = pantallaANormalizado(120, 90, VISTA_INICIAL, RECT);
    const vista = zoomEnPunto(VISTA_INICIAL, 3, 120, 90);
    const despues = pantallaANormalizado(120, 90, vista, RECT);
    expect(despues.x).toBeCloseTo(antes.x, 10);
    expect(despues.y).toBeCloseTo(antes.y, 10);
  });
});

describe('proyección de marcadores a tamaño constante', () => {
  const marcas = [
    { numero: 1, posicion: { x: 0.2, y: 0.3 } },
    { numero: 2, posicion: { x: 0.8, y: 0.6 } },
  ];

  it('contenidoAPantalla coincide con normalizadoAPantalla a cualquier escala', () => {
    for (const escala of [1, 2, 4, ESCALA_MAX]) {
      const vista: VistaMapa = { escala, tx: -37, ty: -12 };
      for (const m of marcas) {
        const p = normalizadoAPantalla(m.posicion, vista, RECT);
        const c = contenidoAPantalla(RECT.x + m.posicion.x * RECT.ancho, RECT.y + m.posicion.y * RECT.alto, vista);
        expect(c.x).toBeCloseTo(p.x, 10);
        expect(c.y).toBeCloseTo(p.y, 10);
      }
    }
  });

  it('el hit-test usa un radio de pantalla constante (22 pt) con cualquier zoom', () => {
    for (const escala of [1, 2, 6]) {
      const vista: VistaMapa = { escala, tx: -50, ty: -20 };
      const p = normalizadoAPantalla(marcas[0].posicion, vista, RECT);
      expect(estacionTocada(p.x + RADIO_TOQUE_PT - 1, p.y, marcas, vista, RECT)).toBe(1);
      expect(estacionTocada(p.x, p.y - RADIO_TOQUE_PT + 1, marcas, vista, RECT)).toBe(1);
      expect(estacionTocada(p.x + RADIO_TOQUE_PT + 1, p.y, marcas, vista, RECT)).toBeNull();
    }
  });
});

describe('vista general: todas las estaciones enteras', () => {
  const MARGEN = 40;
  const enteras = (visorAncho: number, visorAlto: number, posiciones: { x: number; y: number }[]) => {
    const rect = ajustarImagen(visorAncho, visorAlto, 1000, 600);
    const vista = vistaGeneral(posiciones, rect, visorAncho, visorAlto, MARGEN);
    return {
      vista,
      ok: posiciones.map((p) => normalizadoAPantalla(p, vista, rect)).every(
        (p) => p.x >= MARGEN - 0.01 && p.x <= visorAncho - MARGEN + 0.01 && p.y >= MARGEN - 0.01 && p.y <= visorAlto - MARGEN + 0.01,
      ),
    };
  };
  const BORDES = [{ x: 0.01, y: 0.02 }, { x: 0.99, y: 0.05 }, { x: 0.5, y: 0.98 }];

  it.each([[380, 500], [760, 370], [1000, 1200]])('en un visor de %ix%i las de los bordes quedan con margen', (ancho, alto) => {
    const { vista, ok } = enteras(ancho, alto, BORDES);
    expect(ok).toBe(true);
    expect(vista.escala).toBeLessThan(1);
    // Alejada, la vista queda centrada y arrastrar no la mueve.
    expect(limitarVista({ ...vista, tx: 999, ty: -999 }, ancho, alto, vista.escala)).toEqual(vista);
  });

  it('si todas caben con margen (o no hay ninguna) es la vista de siempre', () => {
    expect(enteras(760, 370, [{ x: 0.5, y: 0.5 }]).vista).toEqual(VISTA_INICIAL);
    expect(enteras(760, 370, []).vista).toEqual(VISTA_INICIAL);
  });
});
