import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Estacion, InspeccionRegistrada } from '@gafer/contracts';
import { HistorialEstacionPanel } from './HistorialEstacionPanel';

const estacion: Estacion = {
  id: 'e1111111-1111-4111-8111-111111111111',
  numero: 4,
  tipoEstacion: 'TRAMPA_MECANICA',
  tipoDispositivo: 'TRAMPA_GOLPE',
  estadoVisita: 'SIN_INSPECCION',
  colorIcono: 'VERDE',
  colorAura: 'AMARILLO',
};

const inspeccion = (extra: Partial<InspeccionRegistrada>): InspeccionRegistrada => ({
  fecha: '2026-10-01',
  tipoCebo: 'Bloque',
  cantidadGramos: 20,
  lote: 'L-1',
  vencimiento: '2027-01-01',
  huboConsumo: false,
  ...extra,
});

describe('HistorialEstacionPanel (GAF-102)', () => {
  afterEach(cleanup);

  it('muestra el tipo de dispositivo y el estado de la estación en la visita', () => {
    render(<HistorialEstacionPanel estacion={estacion} historial={[]} aura onCerrar={() => {}} />);
    const panel = screen.getByRole('dialog', { name: 'Estación número 4' });
    expect(panel).toHaveAttribute('aria-modal', 'true');
    expect(panel).toHaveTextContent('ESTACIÓN N.° 4 · TRAMPA DE GOLPE');
    expect(within(panel).getByText('Sin inspección')).toBeInTheDocument();
    expect(within(panel).getByText('aura amarillo')).toBeInTheDocument();
  });

  it('enfoca el cierre al abrir y devuelve el foco a la tarjeta al cerrar con Escape', () => {
    function Ejemplo() {
      const [abierto, setAbierto] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setAbierto(true)}>Ver estación</button>
          {abierto ? <HistorialEstacionPanel estacion={estacion} historial={[]} onCerrar={() => setAbierto(false)} /> : null}
        </>
      );
    }

    render(<Ejemplo />);
    const tarjeta = screen.getByRole('button', { name: 'Ver estación' });
    tarjeta.focus();
    fireEvent.click(tarjeta);
    const cerrar = screen.getByRole('button', { name: 'Cerrar' });
    expect(cerrar).toHaveFocus();

    fireEvent.keyDown(cerrar, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(tarjeta).toHaveFocus();
  });

  it('cierra desde el fondo o la X y mantiene el panel abierto al hacer clic en su contenido', () => {
    const onCerrar = vi.fn();
    render(<HistorialEstacionPanel estacion={estacion} historial={[]} onCerrar={onCerrar} />);
    const dialogo = screen.getByRole('dialog');

    fireEvent.click(within(dialogo).getByText('Últimas inspecciones'));
    expect(onCerrar).not.toHaveBeenCalled();
    fireEvent.click(dialogo);
    expect(onCerrar).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar' }));
    expect(onCerrar).toHaveBeenCalledTimes(2);
  });

  it('sin la capa del aura no muestra el nivel de aura', () => {
    render(<HistorialEstacionPanel estacion={estacion} historial={[]} aura={false} onCerrar={() => {}} />);
    expect(screen.queryByText('aura amarillo')).toBeNull();
  });

  it('cada inspección dice el estado que tuvo la estación esa visita', () => {
    render(
      <HistorialEstacionPanel
        estacion={estacion}
        historial={[
          inspeccion({ fecha: '2026-09-01', huboConsumo: true, porcentajeConsumo: 50 }),
          inspeccion({ fecha: '2026-09-15', estadoFisico: 'MALAS_CONDICIONES' }),
          inspeccion({ fecha: '2026-10-01', estadoEstacion: 'EXTRAVIADA' }),
        ]}
        aura
        onCerrar={() => {}}
      />,
    );
    const filas = screen.getAllByRole('listitem');
    expect(filas[0]).toHaveTextContent('Estado: Sin inspección');
    expect(filas[1]).toHaveTextContent('Estado: Cambio de cebo por mal estado');
    expect(filas[2]).toHaveTextContent('Estado: Con actividad');
  });

  it('una estación en malas condiciones muestra la causa registrada (§5.1)', () => {
    render(
      <HistorialEstacionPanel
        estacion={estacion}
        historial={[inspeccion({ fecha: '2026-09-15', estadoFisico: 'MALAS_CONDICIONES', causaEstadoFisico: 'Agua' })]}
        aura
        onCerrar={() => {}}
      />,
    );
    expect(screen.getByRole('listitem')).toHaveTextContent('Estado físico: malas condiciones (Agua)');
  });

  it('una trampa sin cebo dice si hubo captura y no muestra gramos ni lote', () => {
    render(
      <HistorialEstacionPanel
        estacion={estacion}
        historial={[
          { fecha: '2026-09-01', huboConsumo: false, tipoCebo: 'PASTA' },
          { fecha: '2026-10-01', huboConsumo: true },
        ]}
        aura
        onCerrar={() => {}}
      />,
    );
    const filas = screen.getAllByRole('listitem');
    expect(filas[0]).toHaveTextContent('con captura');
    expect(filas[0]).toHaveTextContent('Sin cebo ni atrayente');
    expect(filas[1]).toHaveTextContent('sin captura');
    expect(filas[1]).toHaveTextContent('Atrayente: PASTA');
    for (const fila of filas) {
      expect(fila).not.toHaveTextContent('undefined');
      expect(fila).not.toHaveTextContent(' g ·');
    }
  });

  it('un cebo raticida muestra su cebo, gramos, lote y el porcentaje de consumo', () => {
    const cebo: Estacion = { ...estacion, tipoEstacion: 'CEBO_RATICIDA', tipoDispositivo: 'CEBO_RATICIDA' };
    render(
      <HistorialEstacionPanel
        estacion={cebo}
        historial={[inspeccion({ huboConsumo: true, porcentajeConsumo: 50, cantidadReposicion: 10 })]}
        aura
        onCerrar={() => {}}
      />,
    );
    const [fila] = screen.getAllByRole('listitem');
    expect(fila).toHaveTextContent('consumo 50%');
    expect(fila).toHaveTextContent('Bloque · 20 g · lote L-1 · repuso 10 g');
  });
});
