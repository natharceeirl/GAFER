import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ResumenClientes } from './ResumenClientes';
import { useSesion } from '../../../shared/api/sesion';
import { consultasA, filaCliente, json, simularApiEstadisticas } from '../pruebas/api-estadisticas-simulada';

const fetchMock = vi.fn();
const HOY = '2026-11-20';

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ResumenClientes hoy={HOY} />
    </QueryClientProvider>,
  );
}

describe('ResumenClientes: datos reales del API (GAF-71)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('pide el mes en curso hasta hoy y muestra último servicio, próxima visita, vencimiento y cumplimiento', async () => {
    simularApiEstadisticas(fetchMock, {
      clientes: [
        filaCliente(),
        filaCliente({
          clienteId: '22222222-2222-4222-8222-222222222222',
          codigoCorto: 'SAMAY',
          razonSocial: 'Samay S.A.',
          ultimoServicio: null,
          proximaVisita: null,
          proximoVencimiento: '2026-11-15',
          visitasProgramadas: 0,
          visitasEjecutadas: 0,
          cumplimiento: null,
        }),
      ],
    });
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando el resumen de clientes…');
    const filas = await screen.findAllByRole('row');
    const [kallpa, samay] = filas.slice(1);
    expect(kallpa).toHaveTextContent('KALLPA');
    expect(kallpa).toHaveTextContent('Kallpa Energía S.A.');
    expect(kallpa).toHaveTextContent('2026-11-10');
    expect(kallpa).toHaveTextContent('hace 10 días');
    expect(kallpa).toHaveTextContent('2026-11-25');
    expect(kallpa).toHaveTextContent('en 5 días');
    expect(kallpa).toHaveTextContent('2026-12-10');
    expect(kallpa).toHaveTextContent('75 %');
    expect(kallpa).toHaveTextContent('3 de 4 visitas');
    expect(samay).toHaveTextContent('Sin servicios');
    expect(samay).toHaveTextContent('Sin visitas programadas');
    expect(samay).toHaveTextContent('vencido hace 5 días');
    expect(samay).toHaveTextContent('Sin visitas en el período');

    const [consulta] = consultasA(fetchMock, '/estadisticas/clientes/resumen');
    expect(consulta.get('desde')).toBe('2026-11-01');
    expect(consulta.get('hasta')).toBe(HOY);
  });

  it('vuelve a consultar al cambiar el período', async () => {
    simularApiEstadisticas(fetchMock, { clientes: [filaCliente()] });
    montar();
    await screen.findByText('KALLPA');

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-09-01' } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/clientes/resumen').at(-1)?.get('desde')).toBe('2026-09-01'));
  });

  it('avisa cuando no hay clientes activos', async () => {
    simularApiEstadisticas(fetchMock, { clientes: [] });
    montar();
    expect(await screen.findByText('No hay clientes activos.')).toBeInTheDocument();
  });

  it('muestra el error del API y permite reintentar', async () => {
    simularApiEstadisticas(fetchMock, { respuestas: { clientes: json(500, { statusCode: 500, message: 'Error interno' }) } });
    montar();

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('No se pudo cargar el resumen de clientes.');

    simularApiEstadisticas(fetchMock, { clientes: [filaCliente()] });
    fireEvent.click(within(alerta).getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('KALLPA')).toBeInTheDocument();
  });
});
