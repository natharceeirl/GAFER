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
          codigoCorto: 'SIGMA',
          razonSocial: 'Sigma S.A.',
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
    const [kappa, sigma] = filas.slice(1);
    expect(kappa).toHaveTextContent('KAPPA');
    expect(kappa).toHaveTextContent('Kappa Energía S.A.');
    expect(kappa).toHaveTextContent('10 nov 2026');
    expect(kappa).toHaveTextContent('hace 10 días');
    expect(kappa).toHaveTextContent('25 nov 2026');
    expect(kappa).toHaveTextContent('en 5 días');
    expect(kappa).toHaveTextContent('10 dic 2026');
    expect(kappa).not.toHaveTextContent('2026-');
    expect(kappa).toHaveTextContent('75 %');
    expect(kappa).toHaveTextContent('3 de 4 visitas');
    expect(sigma).toHaveTextContent('Sin servicios');
    expect(sigma).toHaveTextContent('Sin visitas programadas');
    expect(sigma).toHaveTextContent('vencido hace 5 días');
    expect(sigma).toHaveTextContent('Sin visitas en el período');

    const [consulta] = consultasA(fetchMock, '/estadisticas/clientes/resumen');
    expect(consulta.get('desde')).toBe('2026-11-01');
    expect(consulta.get('hasta')).toBe(HOY);
  });

  it('muestra los consumos recientes de cada cliente en la unidad del insumo (spec §11)', async () => {
    simularApiEstadisticas(fetchMock, {
      clientes: [
        filaCliente({
          consumosRecientes: [
            { insumoId: 'a1111111-1111-4111-8111-111111111111', nombre: 'Cipermetrina 25 EC', unidad: 'L', cantidad: 1.25, inspecciones: 2 },
            { insumoId: 'a2222222-2222-4222-8222-222222222222', nombre: 'Gel cucarachicida', unidad: 'G', cantidad: 300, inspecciones: 1 },
          ],
        }),
        filaCliente({ clienteId: '22222222-2222-4222-8222-222222222222', codigoCorto: 'SIGMA' }),
      ],
    });
    montar();

    expect(await screen.findByRole('columnheader', { name: 'Consumos recientes' })).toBeInTheDocument();
    const [kappa, sigma] = screen.getAllByRole('row').slice(1);
    expect(kappa).toHaveTextContent('Cipermetrina 25 EC: 1.25 L');
    expect(kappa).toHaveTextContent('Gel cucarachicida: 300 g');
    expect(sigma).toHaveTextContent('Sin consumos en el período');
  });

  it('filtra por tipo de servicio y lo limpia con los demás filtros', async () => {
    simularApiEstadisticas(fetchMock, { clientes: [filaCliente()] });
    montar();
    await screen.findByText('KAPPA');

    fireEvent.change(screen.getByLabelText('Tipo de servicio'), { target: { value: 'DRT' } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/clientes/resumen').at(-1)?.get('tipoServicio')).toBe('DRT'));

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(screen.getByLabelText('Tipo de servicio')).toHaveValue('');
  });

  it('vuelve a consultar al cambiar el período', async () => {
    simularApiEstadisticas(fetchMock, { clientes: [filaCliente()] });
    montar();
    await screen.findByText('KAPPA');

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-09-01' } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/clientes/resumen').at(-1)?.get('desde')).toBe('2026-09-01'));

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-11-01');
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/clientes/resumen').at(-1)?.get('desde')).toBe('2026-11-01'));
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
    expect(await screen.findByText('KAPPA')).toBeInTheDocument();
  });
});
