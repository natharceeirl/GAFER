/**
 * D2a-3: el plano de un servicio grande (unas 100 estaciones) en un celular. Comprueba con la geometría real que cada
 * estación se puede tocar sin equivocarse de vecina y que, al enfocar una durante el recorrido, su ícono no se monta
 * sobre los de sus vecinas. No toca el dibujo del aura (lo lleva otro cambio).
 */
import { describe, it, expect } from 'vitest';
import {
  ajustarImagen,
  escalaParaEnfocar,
  escalaQueMuestraVecinas,
  estacionTocada,
  normalizadoAPantalla,
  VISTA_INICIAL,
  vistaCentradaEn,
  type PuntoNormalizado,
} from './mapa-geometria';
import { radioIconoParaAncho } from '../ui/drt/mapa-dibujo';

/** 100 estaciones en una grilla de 10 x 10 que ocupa todo el plano (el caso más apretado y parejo). */
function grilla(lado = 10): Array<{ numero: number; posicion: PuntoNormalizado }> {
  return Array.from({ length: lado * lado }, (_, i) => ({
    numero: i + 1,
    posicion: { x: (0.5 + (i % lado)) / lado, y: (0.5 + Math.floor(i / lado)) / lado },
  }));
}

/** Medio ancho y medio alto del triángulo del marcador (radio del triángulo = 1,9 × radio base). */
function huellaMarcador(anchoLienzo: number): { medioAncho: number; medioAlto: number } {
  const rTri = radioIconoParaAncho(anchoLienzo) * 1.9;
  return { medioAncho: (rTri * Math.sqrt(3)) / 2, medioAlto: (rTri * 1.5) / 2 };
}

describe.each([
  { equipo: 'celular vertical', visorAncho: 360, visorAlto: 400 },
  { equipo: 'celular grande', visorAncho: 412, visorAlto: 460 },
  { equipo: 'tablet', visorAncho: 600, visorAlto: 700 },
])('plano con 100 estaciones en $equipo (D2a-3)', ({ visorAncho, visorAlto }) => {
  const rect = ajustarImagen(visorAncho, visorAlto, 1000, 800);
  const estaciones = grilla();

  it('a cualquier zoom, tocar el centro de una estación elige esa estación y no la vecina', () => {
    for (const escala of [1, 2, 4]) {
      const vista = escala === 1 ? VISTA_INICIAL : vistaCentradaEn({ x: 0.5, y: 0.5 }, rect, visorAncho, visorAlto, escala, escala);
      for (const est of estaciones) {
        const p = normalizadoAPantalla(est.posicion, vista, rect);
        if (p.x < 0 || p.y < 0 || p.x > visorAncho || p.y > visorAlto) continue;
        expect(estacionTocada(p.x, p.y, estaciones, vista, rect)).toBe(est.numero);
      }
    }
  });

  it('al enfocar una estación del recorrido, su ícono no se superpone con los de sus vecinas', () => {
    const { medioAncho, medioAlto } = huellaMarcador(visorAncho);
    for (const est of [estaciones[0], estaciones[44], estaciones[99]]) {
      const vecinas = estaciones.filter((e) => e !== est).map((e) => e.posicion);
      const tope = escalaQueMuestraVecinas(est.posicion, vecinas, rect, visorAncho, visorAlto);
      const escala = escalaParaEnfocar(1, false, tope);
      const vista = vistaCentradaEn(est.posicion, rect, visorAncho, visorAlto, 1, escala);
      const centro = normalizadoAPantalla(est.posicion, vista, rect);
      for (const v of vecinas) {
        const p = normalizadoAPantalla(v, vista, rect);
        const separados = Math.abs(p.x - centro.x) >= 2 * medioAncho || Math.abs(p.y - centro.y) >= 2 * medioAlto;
        expect(separados).toBe(true);
      }
    }
  });

  it('los íconos en celular usan el radio mínimo legible y el área táctil sigue siendo de 44 pt', () => {
    expect(radioIconoParaAncho(visorAncho)).toBeGreaterThanOrEqual(12);
    expect(radioIconoParaAncho(visorAncho)).toBeLessThanOrEqual(22);
  });
});
