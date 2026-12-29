import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { PlanoConImagen } from './PlanoConImagen';
import type { ImagenPlanoVista } from '../model/mapa-mapper';
import { estacionApi } from '../pruebas/api-mapa-simulada';
import { alfaEn, simularLienzo2D } from '../pruebas/lienzo-simulado';

const E1 = 'e1111111-1111-4111-8111-111111111111';
const E2 = 'e2222222-2222-4222-8222-222222222222';
const E3 = 'e3333333-3333-4333-8333-333333333333';

const imagen: ImagenPlanoVista = {
  version: 1,
  url: 'https://almacen.test/planos/v1.png',
  vigenteDesde: '2026-10-01',
  ubicaciones: { [E1]: { x: 0.25, y: 0.5 }, [E2]: { x: 0.5, y: 0.5 } },
  heredadas: [],
};
const estaciones = [estacionApi({ colorAura: 'ROJO' }), estacionApi({ id: E2, numero: 2 }), estacionApi({ id: E3, numero: 3 })].map((e) => ({ estacion: e.estacion }));

describe('capa de calor de PlanoConImagen', () => {
  let lienzo: ReturnType<typeof simularLienzo2D>;
  beforeEach(() => {
    lienzo = simularLienzo2D();
    // El área mide lo que la imagen dibujada: 400 × 200 px.
    vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 200 } as DOMRect);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const capa = () => screen.getByTestId('plano-imagen-area').querySelector<HTMLCanvasElement>('canvas[data-capa="aura"]');

  it('pinta un mapa de calor debajo de las estaciones, sin capturar el puntero', () => {
    render(<PlanoConImagen nombre="Almacen" imagen={imagen} estaciones={estaciones} seleccionadaId={null} onSeleccionar={vi.fn()} aura />);
    const canvas = capa();
    expect(canvas).toHaveClass('plano-imagen__aura');
    expect(canvas).toHaveAttribute('aria-hidden', 'true');
    expect(canvas?.nextElementSibling).toBe(screen.getByRole('button', { name: /^Estación 1 ·/ }));
    expect(canvas).toBeVisible();
    // La grilla sigue la proporción del área: unas 4 px por celda.
    expect(canvas?.width).toBe(100);
    expect(canvas?.height).toBe(50);
  });

  it('la estación con aura roja tiñe su zona y la intensidad baja con la distancia; la que no tiene aura no tiñe', () => {
    render(<PlanoConImagen nombre="Almacen" imagen={imagen} estaciones={estaciones} seleccionadaId={null} onSeleccionar={vi.fn()} aura />);
    const registro = lienzo.registros.get(capa()!);
    // E1 (roja) en (0.25, 0.5); E2 (sin aura) en (0.5, 0.5).
    const centro = alfaEn(registro, 0.25, 0.5);
    expect(centro).toBeGreaterThan(180);
    const cerca = alfaEn(registro, 0.36, 0.5);
    const lejos = alfaEn(registro, 0.42, 0.5);
    expect(cerca).toBeLessThan(centro);
    expect(lejos).toBeLessThan(cerca);
    expect(lejos).toBeGreaterThan(0);
    expect(alfaEn(registro, 0.5, 0.5)).toBeLessThan(lejos);
    expect(alfaEn(registro, 0.9, 0.5)).toBe(0);
  });

  it('dos estaciones próximas con aura colorean también el área entre ellas', () => {
    const dos = [estacionApi({ colorAura: 'NARANJA' }), estacionApi({ id: E2, numero: 2, colorAura: 'NARANJA' })].map((e) => ({ estacion: e.estacion }));
    const juntas = { ...imagen, ubicaciones: { [E1]: { x: 0.3, y: 0.5 }, [E2]: { x: 0.5, y: 0.5 } } };
    render(<PlanoConImagen nombre="Almacen" imagen={juntas} estaciones={dos} seleccionadaId={null} onSeleccionar={vi.fn()} aura />);
    const conDos = alfaEn(lienzo.registros.get(capa()!), 0.4, 0.5);
    cleanup();
    render(<PlanoConImagen nombre="Almacen" imagen={juntas} estaciones={[dos[0]]} seleccionadaId={null} onSeleccionar={vi.fn()} aura />);
    expect(conDos).toBeGreaterThan(alfaEn(lienzo.registros.get(capa()!), 0.4, 0.5));
  });

  it('sin estaciones con aura la capa queda oculta; con el aura apagada no se monta', () => {
    const sinAura = estaciones.map(({ estacion }) => ({ estacion: { ...estacion, colorAura: 'SIN_COLOR' as const } }));
    const { rerender } = render(<PlanoConImagen nombre="Almacen" imagen={imagen} estaciones={sinAura} seleccionadaId={null} onSeleccionar={vi.fn()} aura />);
    expect(capa()).not.toBeVisible();
    rerender(<PlanoConImagen nombre="Almacen" imagen={imagen} estaciones={estaciones} seleccionadaId={null} onSeleccionar={vi.fn()} aura={false} />);
    expect(capa()).toBeNull();
  });
});

/** La página controla la estación elegida, como hace MapaDelPlano. */
function Editable({ onUbicar, inicial = null }: { onUbicar: (id: string, p: { x: number; y: number }) => void; inicial?: string | null }) {
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(inicial);
  return (
    <>
      <PlanoConImagen
        nombre="Almacen"
        imagen={imagen}
        estaciones={estaciones}
        seleccionadaId={seleccionadaId}
        onSeleccionar={setSeleccionadaId}
        editable
        onUbicar={onUbicar}
      />
      <button type="button" onClick={() => setSeleccionadaId(E2)}>
        Tarjeta de la estación 2
      </button>
      <span data-testid="seleccionada">{seleccionadaId ?? ''}</span>
    </>
  );
}

/** jsdom no mide: el área de la imagen mide 400 x 200 desde el origen de la pantalla. */
function medirImagen() {
  const area = screen.getByTestId('plano-imagen-area');
  vi.spyOn(area, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 200 } as DOMRect);
  return area;
}

describe('PlanoConImagen en modo ubicar', () => {
  beforeEach(() => {
    // jsdom 24 no tiene PointerEvent: sin él los eventos de puntero pierden clientX y clientY.
    class PointerEventDePrueba extends MouseEvent {
      readonly pointerId: number;
      constructor(tipo: string, init: PointerEventInit = {}) {
        super(tipo, init);
        this.pointerId = init.pointerId ?? 1;
      }
    }
    vi.stubGlobal('PointerEvent', PointerEventDePrueba);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('la mancha sigue a la estación mientras se arrastra', () => {
    const lienzo = simularLienzo2D();
    vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 200 } as DOMRect);
    render(<Editable onUbicar={vi.fn()} />);
    const area = screen.getByTestId('plano-imagen-area');
    const capa = () => area.querySelector<HTMLCanvasElement>('canvas[data-capa="aura"]');
    expect(alfaEn(lienzo.registros.get(capa()!), 0.25, 0.5)).toBeGreaterThan(150);
    fireEvent.pointerDown(screen.getByRole('button', { name: /^Estación 1 ·/ }), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(area, { clientX: 300, clientY: 150, pointerId: 1 });
    const registro = lienzo.registros.get(capa()!);
    expect(alfaEn(registro, 0.75, 0.75)).toBeGreaterThan(150);
    expect(alfaEn(registro, 0.25, 0.5)).toBe(0);
  });

  it('un clic en una estación sin moverla la elige y no guarda nada', () => {
    const onUbicar = vi.fn();
    render(<Editable onUbicar={onUbicar} />);
    const area = medirImagen();
    const estacion = screen.getByRole('button', { name: /^Estación 1 ·/ });

    fireEvent.pointerDown(estacion, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(area, { clientX: 101, clientY: 101, pointerId: 1 });
    fireEvent.pointerUp(area, { clientX: 101, clientY: 101, pointerId: 1 });
    fireEvent.click(area, { clientX: 101, clientY: 101 });

    expect(onUbicar).not.toHaveBeenCalled();
    expect(screen.getByTestId('seleccionada')).toHaveTextContent(E1);
    expect(screen.getByRole('status')).toHaveTextContent('Moviendo estación N.° 1 — haga clic en el nuevo lugar · Esc para cancelar');
  });

  it('arrastrar más allá del umbral guarda la nueva posición relativa y la estación queda allí', () => {
    const onUbicar = vi.fn();
    render(<Editable onUbicar={onUbicar} />);
    const area = medirImagen();

    fireEvent.pointerDown(screen.getByRole('button', { name: /^Estación 1 ·/ }), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(area, { clientX: 200, clientY: 120, pointerId: 1 });
    fireEvent.pointerUp(area, { clientX: 300, clientY: 150, pointerId: 1 });
    fireEvent.click(area, { clientX: 300, clientY: 150 });

    expect(onUbicar).toHaveBeenCalledTimes(1);
    expect(onUbicar).toHaveBeenCalledWith(E1, { x: 0.75, y: 0.75 });
    // Mientras se guarda, la estación no vuelve a su lugar anterior.
    expect(screen.getByRole('button', { name: /^Estación 1 ·/ })).toHaveStyle({ left: '75%', top: '75%' });
  });

  it('soltar fuera del área termina el arrastre en el borde en lugar de descartarlo', () => {
    const onUbicar = vi.fn();
    render(<Editable onUbicar={onUbicar} />);
    const area = medirImagen();

    fireEvent.pointerDown(screen.getByRole('button', { name: /^Estación 1 ·/ }), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(area, { clientX: 380, clientY: 100, pointerId: 1 });
    fireEvent.pointerLeave(area, { clientX: 450, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(area, { clientX: 450, clientY: 100, pointerId: 1 });

    expect(onUbicar).toHaveBeenCalledWith(E1, { x: 1, y: 0.5 });
  });

  it('elegir una estación ya ubicada y hacer clic en la imagen la mueve allí', () => {
    const onUbicar = vi.fn();
    render(<Editable onUbicar={onUbicar} />);
    const area = medirImagen();

    fireEvent.click(screen.getByRole('button', { name: /^Estación 2 ·/ }));
    fireEvent.click(area, { clientX: 40, clientY: 20 });

    expect(onUbicar).toHaveBeenCalledWith(E2, { x: 0.1, y: 0.1 });
    expect(screen.getByRole('button', { name: /^Estación 2 ·/ })).toHaveStyle({ left: '10%', top: '10%' });
    expect(screen.queryByText(/Moviendo estación/)).toBeNull();
  });

  it('una estación elegida desde las tarjetas debajo del mapa también se mueve con un clic en la imagen', () => {
    const onUbicar = vi.fn();
    render(<Editable onUbicar={onUbicar} />);
    const area = medirImagen();

    fireEvent.click(screen.getByRole('button', { name: 'Tarjeta de la estación 2' }));
    expect(screen.getByRole('status')).toHaveTextContent('Moviendo estación N.° 2');
    fireEvent.click(area, { clientX: 200, clientY: 50 });

    expect(onUbicar).toHaveBeenCalledWith(E2, { x: 0.5, y: 0.25 });
  });

  it('una estación sin ubicar se elige en la lista y se ubica con un clic', () => {
    const onUbicar = vi.fn();
    render(<Editable onUbicar={onUbicar} />);
    const area = medirImagen();

    fireEvent.click(screen.getByRole('button', { name: 'Ubicar la estación N.° 3' }));
    expect(screen.getByRole('status')).toHaveTextContent('Ubicando estación N.° 3');
    fireEvent.click(area, { clientX: 40, clientY: 20 });

    expect(onUbicar).toHaveBeenCalledWith(E3, { x: 0.1, y: 0.1 });
  });

  it('Esc cancela la estación elegida para mover: el clic siguiente en la imagen no guarda nada', () => {
    const onUbicar = vi.fn();
    render(<Editable onUbicar={onUbicar} />);
    const area = medirImagen();

    fireEvent.click(screen.getByRole('button', { name: /^Estación 2 ·/ }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText(/Moviendo estación/)).toBeNull();
    fireEvent.click(area, { clientX: 40, clientY: 20 });

    expect(onUbicar).not.toHaveBeenCalled();
  });

  it('Esc durante un arrastre lo cancela y la estación vuelve a su lugar', () => {
    const onUbicar = vi.fn();
    render(<Editable onUbicar={onUbicar} />);
    const area = medirImagen();

    fireEvent.pointerDown(screen.getByRole('button', { name: /^Estación 1 ·/ }), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(area, { clientX: 200, clientY: 120, pointerId: 1 });
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.pointerUp(area, { clientX: 300, clientY: 150, pointerId: 1 });

    expect(onUbicar).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Estación 1 ·/ })).toHaveStyle({ left: '25%', top: '50%' });
  });

  it('muestra cómo mover las estaciones', () => {
    render(<Editable onUbicar={vi.fn()} />);
    expect(screen.getByText(/Arrastre una estación o selecciónela y haga clic en la imagen para moverla\./)).toBeInTheDocument();
  });

  it('la imagen de fondo no se puede arrastrar como imagen del navegador', () => {
    render(<Editable onUbicar={vi.fn()} />);
    const fondo = screen.getByRole('img', { name: 'Imagen de fondo de Almacen' });
    expect(fondo).toHaveAttribute('draggable', 'false');
    const evento = new Event('dragstart', { bubbles: true, cancelable: true });
    fondo.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
  });
});
