import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ControlActividades } from './ControlActividades';
import { useSesion } from '../../../shared/api/sesion';
import { CLIENTE_ID, OTRO_TECNICO_ID, PROYECTO_ID, consultasA, filaTecnico, json, simularApiEstadisticas } from '../pruebas/api-estadisticas-simulada';

const fetchMock = vi.fn();
const HOY = '2026-11-20';

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ControlActividades hoy={HOY} />
    </QueryClientProvider>,
  );
}

const tecnicos = [
  filaTecnico({ tecnicoId: OTRO_TECNICO_ID, tecnicoNombre: 'Ana Torres Ruiz', visitasProgramadas: 0, visitasEjecutadas: 0, cumplimiento: null, inspeccionesCerradas: 2, inspeccionesAbiertas: 0 }),
  filaTecnico(),
  filaTecnico({ tecnicoId: null, tecnicoNombre: null, visitasProgramadas: 2, visitasEjecutadas: 0, cumplimiento: 0, inspeccionesCerradas: 0, inspeccionesAbiertas: 0 }),
];

describe('ControlActividades: actividad por técnico desde el API (GAF-71)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('lista visitas, cumplimiento e inspecciones de cada técnico del mes en curso', async () => {
    simularApiEstadisticas(fetchMock, { tecnicos });
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando el control de actividades…');
    const filas = (await screen.findAllByRole('row')).slice(1);
    expect(filas).toHaveLength(3);
    expect(filas[0]).toHaveTextContent('Ana Torres Ruiz');
    expect(filas[0]).toHaveTextContent('—');
    expect(filas[1]).toHaveTextContent('Juan Perez Gomez');
    expect(within(filas[1]).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Juan Perez Gomez', '4', '3', '75 %', '5', '1']);
    expect(within(filas[1]).getByText('Juan Perez Gomez')).toHaveAttribute('title', 'Juan Perez Gomez');
    // 0.4: tabla común con buscador y columnas ordenables.
    expect(screen.getByRole('searchbox', { name: 'Buscar en la tabla' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Cumplimiento' })).toHaveAttribute('aria-sort', 'none');
    // El cumplimiento lleva el tono del semáforo: 75 % queda en amarillo.
    expect(within(filas[1]).getByText('75 %').closest('.dash-cumpl')).toHaveClass('dash-cumpl--amarillo');
    expect(filas[2]).toHaveTextContent('Sin titular');
    expect(filas[2]).toHaveTextContent('0 %');

    const [consulta] = consultasA(fetchMock, '/estadisticas/actividades');
    expect(consulta.get('desde')).toBe('2026-11-01');
    expect(consulta.get('hasta')).toBe(HOY);
    expect(consulta.get('tecnicoId')).toBeNull();
  });

  it('filtra por técnico y por período', async () => {
    simularApiEstadisticas(fetchMock, { tecnicos });
    montar();
    await screen.findByText('Juan Perez Gomez', { selector: 'td span' });

    fireEvent.change(await screen.findByLabelText('Técnico'), { target: { value: OTRO_TECNICO_ID } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/actividades').at(-1)?.get('tecnicoId')).toBe(OTRO_TECNICO_ID));
    await waitFor(() => expect(screen.getAllByRole('row').slice(1)).toHaveLength(1));
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Ana Torres Ruiz');

    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-11-15' } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/actividades').at(-1)?.get('hasta')).toBe('2026-11-15'));
  });

  it('filtra por cliente, sede y tipo de servicio (spec §11)', async () => {
    simularApiEstadisticas(fetchMock, {
      tecnicos,
      cartera: [{ id: CLIENTE_ID, codigoCorto: 'KAPPA', razonSocial: 'Kappa Energía S.A.' }],
      sedes: { [CLIENTE_ID]: [{ id: PROYECTO_ID, nombre: 'PLANTA_NORTE' }] },
    });
    montar();
    await screen.findByText('Juan Perez Gomez', { selector: 'td span' });

    expect(screen.getByLabelText('Sede')).toBeDisabled();
    await screen.findByRole('option', { name: 'KAPPA · Kappa Energía S.A.' });
    fireEvent.change(screen.getByLabelText('Cliente'), { target: { value: CLIENTE_ID } });
    await screen.findByRole('option', { name: 'PLANTA_NORTE' });
    fireEvent.change(screen.getByLabelText('Sede'), { target: { value: PROYECTO_ID } });
    fireEvent.change(screen.getByLabelText('Tipo de servicio'), { target: { value: 'LAM' } });

    await waitFor(() => {
      const ultima = consultasA(fetchMock, '/estadisticas/actividades').at(-1)!;
      expect(ultima.get('clienteId')).toBe(CLIENTE_ID);
      expect(ultima.get('proyectoId')).toBe(PROYECTO_ID);
      expect(ultima.get('tipoServicio')).toBe('LAM');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(screen.getByLabelText('Cliente')).toHaveValue('');
    expect(screen.getByLabelText('Sede')).toHaveValue('');
    expect(screen.getByLabelText('Tipo de servicio')).toHaveValue('');
  });

  it('avisa cuando no hay actividad y cuando el API falla', async () => {
    simularApiEstadisticas(fetchMock, { tecnicos: [] });
    const { unmount } = montar();
    expect(await screen.findByText('Sin actividad de técnicos en el período.')).toBeInTheDocument();
    unmount();

    simularApiEstadisticas(fetchMock, { respuestas: { actividades: json(500, { statusCode: 500, message: 'Error interno' }) } });
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar el control de actividades.');
  });
});
