import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import type { ColorAura } from '@gafer/contracts';
import { TerrenoCanvas } from './TerrenoCanvas';
import type { EstacionConEstado } from '../model/aura';
import { estacionApi } from '../pruebas/api-mapa-simulada';
import { alfaEn, simularLienzo2D } from '../pruebas/lienzo-simulado';

const CONTORNO = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }];

function estacion(numero: number, colorAura: ColorAura, x: number, y: number): EstacionConEstado {
  const { estacion: e } = estacionApi({ id: `e${numero}`, numero, colorAura });
  return { estacion: e, historial: [], posicion: { x, y } };
}

const nada = () => undefined;
function montar(estaciones: EstacionConEstado[], aura = true) {
  return render(
    <TerrenoCanvas
      puntos={CONTORNO}
      cerrado
      estaciones={estaciones}
      seleccionadaId={null}
      onAgregarPunto={nada}
      onCerrarTerreno={nada}
      onDeshacerPunto={nada}
      onReabrirTerreno={nada}
      onLimpiarPlano={nada}
      onColocar={nada}
      onSeleccionar={nada}
      aura={aura}
    />,
  );
}

describe('mapa de calor de TerrenoCanvas', () => {
  let lienzo: ReturnType<typeof simularLienzo2D>;
  beforeEach(() => {
    lienzo = simularLienzo2D();
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 600, height: 400 } as DOMRect);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const principal = (container: HTMLElement) => lienzo.registros.get(container.querySelector('canvas.terreno-canvas__lienzo') as HTMLCanvasElement);

  it('dibuja el campo sobre todo el lienzo, recortado al terreno, con la estación roja teñida', () => {
    const { container } = montar([estacion(1, 'ROJO', 300, 500), estacion(2, 'SIN_COLOR', 700, 500)]);
    const registro = principal(container);
    expect(registro?.dibujadas).toHaveLength(1);
    const [calor] = registro!.dibujadas;
    expect(calor).toMatchObject({ x: 0, y: 0, ancho: 600, alto: 400 });
    expect(registro!.recortes).toBeGreaterThan(0);
    const campo = lienzo.registros.get(calor.fuente);
    expect(alfaEn(campo, 0.3, 0.5)).toBeGreaterThan(150);
    // La estación sin aura no irradia.
    expect(alfaEn(campo, 0.7, 0.5)).toBe(0);
  });

  it('el área entre dos estaciones próximas con aura se colorea más que con una sola', () => {
    const { container, unmount } = montar([estacion(1, 'NARANJA', 400, 500), estacion(2, 'NARANJA', 500, 500), estacion(3, 'SIN_COLOR', 900, 100)]);
    const conDos = alfaEn(lienzo.registros.get(principal(container)!.dibujadas[0].fuente), 0.45, 0.5);
    unmount();
    const otro = montar([estacion(1, 'NARANJA', 400, 500), estacion(2, 'SIN_COLOR', 500, 500), estacion(3, 'SIN_COLOR', 900, 100)]);
    const conUna = alfaEn(lienzo.registros.get(principal(otro.container)!.dibujadas[0].fuente), 0.45, 0.5);
    expect(conDos).toBeGreaterThan(conUna);
  });

  it('sin estaciones con aura, o con el aura apagada, no dibuja el campo', () => {
    const sinAura = montar([estacion(1, 'SIN_COLOR', 300, 500)]);
    expect(principal(sinAura.container)?.dibujadas).toHaveLength(0);
    sinAura.unmount();
    const apagada = montar([estacion(1, 'ROJO', 300, 500)], false);
    expect(principal(apagada.container)?.dibujadas).toHaveLength(0);
  });

  it('mover el cursor redibuja el lienzo sin recalcular el campo', () => {
    const { container } = montar([estacion(1, 'ROJO', 300, 500)]);
    const canvas = container.querySelector('canvas.terreno-canvas__lienzo') as HTMLCanvasElement;
    fireEvent.pointerMove(canvas, { clientX: 50, clientY: 60 });
    fireEvent.pointerMove(canvas, { clientX: 70, clientY: 80 });
    const dibujadas = principal(container)!.dibujadas;
    expect(dibujadas.length).toBeGreaterThan(1);
    expect(new Set(dibujadas.map((d) => d.fuente)).size).toBe(1);
  });
});
