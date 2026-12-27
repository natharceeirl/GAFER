import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LeyendaMapa } from './LeyendaMapa';

const grupo = (titulo: RegExp) => screen.getByText(titulo).closest('.mapa-leyenda__grupo') as HTMLElement;

describe('LeyendaMapa (GAF-102)', () => {
  afterEach(cleanup);

  it('muestra por separado los 4 tipos de dispositivo y los 4 estados de la visita', () => {
    render(<LeyendaMapa aura={false} onCerrar={() => {}} />);
    const tipos = grupo(/Tipo de dispositivo/);
    for (const t of ['Cebo raticida', 'Trampa de goma', 'Trampa de golpe', 'Trampa de captura']) expect(within(tipos).getByText(t)).toBeInTheDocument();
    expect(within(tipos).queryByText('Trampa sin especificar')).toBeNull();
    const estados = grupo(/Estado en la visita/);
    for (const e of ['Sin actividad', 'Con actividad', 'Sin inspección', 'Cambio de cebo por mal estado']) {
      expect(within(estados).getByText(e)).toBeInTheDocument();
    }
    expect(screen.getByText('Reubicada')).toBeInTheDocument();
    expect(screen.getByText('Nueva')).toBeInTheDocument();
  });

  it('nombra la trampa sin especificar solo si el plano la tiene', () => {
    render(<LeyendaMapa aura={false} conSinEspecificar onCerrar={() => {}} />);
    expect(within(grupo(/Tipo de dispositivo/)).getByText('Trampa sin especificar')).toBeInTheDocument();
  });

  it('los niveles del aura se muestran solo con el aura activada', () => {
    const { rerender } = render(<LeyendaMapa aura={false} onCerrar={() => {}} />);
    expect(screen.queryByText(/Aura · tendencia/)).toBeNull();
    rerender(<LeyendaMapa aura onCerrar={() => {}} />);
    const aura = grupo(/Aura · tendencia/);
    for (const nivel of ['Sin aura', 'Verde', 'Amarillo', 'Naranja', 'Rojo']) expect(within(aura).getByText(nivel)).toBeInTheDocument();
  });

  it('presenta las referencias en un panel identificado, con el interruptor fuera de la leyenda', () => {
    const onCerrar = vi.fn();
    render(<LeyendaMapa aura onCerrar={onCerrar} />);
    const leyenda = screen.getByRole('complementary', { name: 'Leyenda del mapa' });
    expect(leyenda).toHaveClass('mapa-inspector');
    expect(within(leyenda).getByRole('heading', { name: 'Leyenda' })).toBeInTheDocument();
    expect(within(leyenda).queryByRole('checkbox')).toBeNull();
    fireEvent.click(within(leyenda).getByRole('button', { name: 'Cerrar leyenda' }));
    expect(onCerrar).toHaveBeenCalledOnce();
  });
});
