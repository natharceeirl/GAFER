import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { PlanoConImagen } from './PlanoConImagen';
import type { ImagenPlanoVista } from '../model/mapa-mapper';
import { estacionApi } from '../pruebas/api-mapa-simulada';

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
  afterEach(cleanup);

  it('dibuja focos con gradientes y radios crecientes según el nivel del aura', () => {
    const niveles = ['VERDE', 'AMARILLO', 'NARANJA', 'ROJO', 'SIN_COLOR', 'ROJO'] as const;
    const estacionesConAura = niveles.map((colorAura, indice) => estacionApi({ id: String(indice), numero: indice + 1, colorAura }));
    const ubicaciones = Object.fromEntries(estacionesConAura.slice(0, 5).map(({ estacion }) => [estacion.id, { x: 0.25, y: 0.5 }]));
    render(
      <PlanoConImagen
        nombre="Almacen"
        imagen={{ ...imagen, ubicaciones }}
        estaciones={estacionesConAura}
        seleccionadaId={null}
        onSeleccionar={vi.fn()}
        aura
      />,
    );

    const area = screen.getByTestId('plano-imagen-area');
    const capa = area.querySelector('svg.plano-imagen__aura');
    expect(capa).toHaveAttribute('pointer-events', 'none');
    expect(capa?.nextElementSibling).toBe(screen.getByRole('button', { name: /^Estación 1 ·/ }));

    const gradientes = Array.from(area.querySelectorAll('radialGradient'));
    const focos = Array.from(area.querySelectorAll('[data-capa="aura"]'));
    expect(gradientes).toHaveLength(4);
    expect(focos.map((foco) => foco.getAttribute('data-aura'))).toEqual(niveles.slice(0, 4));

    let radioAnterior = 34;
    focos.forEach((foco, indice) => {
      const gradiente = gradientes[indice];
      expect(foco).toHaveAttribute('fill', `url(#${gradiente.id})`);
      const paradas = Array.from(gradiente.querySelectorAll('stop'));
      expect(paradas.length).toBeGreaterThan(2);
      expect(Number(paradas[0].getAttribute('stop-opacity'))).toBeGreaterThan(0.5);
      expect(paradas.at(-1)).toHaveAttribute('stop-opacity', '0');

      const radio = Number(foco.getAttribute('r'));
      expect(radio).toBeGreaterThan(radioAnterior);
      radioAnterior = radio;
    });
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
    const foco = area.querySelector('[data-capa="aura"][data-aura="ROJO"]');
    expect(foco).toHaveAttribute('cx', '50%');
    expect(foco).toHaveAttribute('cy', '60%');
    fireEvent.pointerUp(area, { clientX: 300, clientY: 150, pointerId: 1 });
    fireEvent.click(area, { clientX: 300, clientY: 150 });

    expect(onUbicar).toHaveBeenCalledTimes(1);
    expect(onUbicar).toHaveBeenCalledWith(E1, { x: 0.75, y: 0.75 });
    // Mientras se guarda, la estación no vuelve a su lugar anterior.
    expect(screen.getByRole('button', { name: /^Estación 1 ·/ })).toHaveStyle({ left: '75%', top: '75%' });
    expect(foco).toHaveAttribute('cx', '75%');
    expect(foco).toHaveAttribute('cy', '75%');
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
