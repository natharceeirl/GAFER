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
      <ResumenClientes hoy={HOY} onAbrirCliente={vi.fn()} />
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
    const tabla = within(await screen.findByRole('table', { name: 'Resumen de clientes' }));
    const filas = tabla.getAllByRole('row');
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
    expect(within(kappa).getByText('75 %').closest('.dash-cumpl')).toHaveClass('dash-cumpl--amarillo');
    expect(sigma).toHaveTextContent('Sin servicios');
    expect(sigma).toHaveTextContent('Sin visitas programadas');
    expect(sigma).toHaveTextContent('vencido hace 5 días');
    expect(within(sigma).getByText('vencido hace 5 días').parentElement).toHaveClass('dash-tabla__venc--rojo');
    expect(sigma).toHaveTextContent('Sin visitas en el período');

    fireEvent.click(tabla.getByRole('button', { name: 'Próximo vencimiento' }));
    expect(tabla.getAllByRole('row')[1]).toHaveTextContent('SIGMA');
    expect(tabla.getByRole('columnheader', { name: 'Próximo vencimiento' })).toHaveAttribute('aria-sort', 'ascending');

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

  it('busca por código corto o razón social sin distinguir tildes ni mayúsculas', async () => {
    simularApiEstadisticas(fetchMock, {
      clientes: [
        filaCliente(),
        filaCliente({ clienteId: '22222222-2222-4222-8222-222222222222', codigoCorto: 'SIGMA', razonSocial: 'Industrias del Sur S.A.' }),
      ],
    });
    montar();
    const busqueda = await screen.findByRole('searchbox', { name: 'Buscar en la tabla' });

    fireEvent.change(busqueda, { target: { value: 'sigma' } });
    expect(screen.getByText('Industrias del Sur S.A.')).toBeInTheDocument();
    expect(screen.queryByText('KAPPA')).not.toBeInTheDocument();

    fireEvent.change(busqueda, { target: { value: 'energia' } });
    expect(screen.getByText('KAPPA')).toBeInTheDocument();
    expect(screen.queryByText('SIGMA')).not.toBeInTheDocument();

    fireEvent.change(busqueda, { target: { value: 'sin coincidencias' } });
    expect(screen.getByText('Ningún cliente coincide con la búsqueda.')).toBeInTheDocument();
  });

  it('pagina los resultados del resumen', async () => {
    const clientes = Array.from({ length: 16 }, (_, indice) => filaCliente({
      clienteId: `22222222-2222-4222-8222-${String(indice).padStart(12, '0')}`,
      codigoCorto: `CLIENTE-${indice + 1}`,
    }));
    simularApiEstadisticas(fetchMock, { clientes });
    montar();

    const paginacion = within(await screen.findByRole('navigation', { name: 'Paginación de Resumen de clientes' }));
    expect(paginacion.getByRole('status')).toHaveTextContent('Mostrando 1–15 de 16');
    expect(screen.queryByText('CLIENTE-16')).not.toBeInTheDocument();

    fireEvent.click(paginacion.getByRole('button', { name: 'Siguiente' }));
    expect(paginacion.getByRole('status')).toHaveTextContent('Mostrando 16–16 de 16');
    expect(screen.getByText('CLIENTE-16')).toBeInTheDocument();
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
