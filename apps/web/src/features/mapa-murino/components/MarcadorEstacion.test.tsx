import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Estacion } from '@gafer/contracts';
import { CirculoEstado, MarcadorEstacion, TrianguloTipo } from './MarcadorEstacion';

const estacion = (parcial: Partial<Estacion> = {}): Estacion => ({
  id: 'e1111111-1111-4111-8111-111111111111',
  numero: 7,
  tipoEstacion: 'TRAMPA_MECANICA',
  tipoDispositivo: 'TRAMPA_CAPTURA',
  estadoVisita: 'CON_ACTIVIDAD',
  colorIcono: 'ROJO',
  colorAura: 'NARANJA',
  ...parcial,
});

describe('MarcadorEstacion (GAF-102)', () => {
  afterEach(cleanup);

  it('dibuja el triángulo del tipo, el círculo del estado y el número, y se describe con ambos', () => {
    render(<MarcadorEstacion estacion={estacion()} aura={false} />);
    const marcador = screen.getByRole('img', { name: 'Estación 7 · Trampa de captura · Con actividad' });
    expect(marcador.querySelector('polygon')).toHaveAttribute('fill', '#ef6c00');
    expect(marcador.querySelector('[data-capa="estado"]')).toHaveAttribute('fill', '#f06ba8');
    expect(marcador).toHaveTextContent('7');
  });

  it('el halo del aura solo se dibuja con el aura activada y si la estación tiene aura', () => {
    const { container, rerender } = render(<MarcadorEstacion estacion={estacion()} aura={false} />);
    expect(container.querySelector('[data-capa="aura"]')).toBeNull();
    rerender(<MarcadorEstacion estacion={estacion()} aura />);
    expect(container.querySelector('[data-capa="aura"]')).toHaveAttribute('data-aura', 'NARANJA');
    rerender(<MarcadorEstacion estacion={estacion({ colorAura: 'SIN_COLOR' })} aura />);
    expect(container.querySelector('[data-capa="aura"]')).toBeNull();
  });

  it('dentro de un botón con su propio nombre es decorativo', () => {
    render(
      <button type="button" aria-label="Estación 7">
        <MarcadorEstacion estacion={estacion()} aura decorativo />
      </button>,
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('button', { name: 'Estación 7' })).toBeInTheDocument();
  });

  it('las muestras de la leyenda usan los mismos colores', () => {
    const { container } = render(
      <>
        <TrianguloTipo tipo="TRAMPA_GOLPE" />
        <CirculoEstado estado="SIN_INSPECCION" />
      </>,
    );
    expect(container.querySelector('polygon')).toHaveAttribute('fill', '#1c1c1c');
    expect(container.querySelector('circle')).toHaveAttribute('fill', '#f3e3b5');
  });
});
