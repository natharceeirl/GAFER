import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EstadisticasDrt } from './EstadisticasDrt';
import { useSesion } from '../../../shared/api/sesion';
import { CLIENTE_ID, PROYECTO_ID, consultasA, json, respuestaDrt, simularApiEstadisticas } from '../pruebas/api-estadisticas-simulada';

const fetchMock = vi.fn();
const HOY = '2026-11-20';

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <EstadisticasDrt hoy={HOY} />
    </QueryClientProvider>,
  );
}

const cartera = [{ id: CLIENTE_ID, codigoCorto: 'QA1', razonSocial: 'Cliente de Prueba S.A.' }];
const sedes = { [CLIENTE_ID]: [{ id: PROYECTO_ID, nombre: 'SEDE_NORTE' }] };

function tarjeta(titulo: string): HTMLElement {
  return screen.getByRole('heading', { name: titulo }).closest('section') as HTMLElement;
}

describe('EstadisticasDrt: gráficos de las planillas DRT desde el API (GAF-106)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('muestra los cuatro gráficos y el desglose por área con los datos del período (últimos 6 meses por defecto)', async () => {
    simularApiEstadisticas(fetchMock, { drt: respuestaDrt(), cartera, sedes });
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando las estadísticas DRT…');
    expect(await screen.findByRole('heading', { name: 'Situación actual' })).toBeInTheDocument();
    const [consulta] = consultasA(fetchMock, '/estadisticas/drt');
    expect(consulta.get('desde')).toBe('2026-06-01');
    expect(consulta.get('hasta')).toBe(HOY);
    expect(consulta.has('clienteId')).toBe(false);

    const situacion = tarjeta('Situación actual');
    expect(within(situacion).getByRole('img', { name: /Torta/ })).toBeInTheDocument();
    expect(situacion).toHaveTextContent('Sin movimiento6 (60 %)');
    expect(situacion).toHaveTextContent('Con consumo2 (20 %)');
    expect(situacion).toHaveTextContent('Sin acceso1 (10 %)');
    expect(situacion).toHaveTextContent('Extraviadas1 (10 %)');
    expect(situacion).toHaveTextContent('Trampas activadas: 1');

    expect(within(tarjeta('Últimas 5 inspecciones')).getByRole('img', { name: /Barras por inspección/ })).toBeInTheDocument();
    expect(tarjeta('Últimas 5 inspecciones')).toHaveTextContent('12 nov');
    expect(within(tarjeta('Resumen mensual')).getByRole('img', { name: /Barras por mes/ })).toBeInTheDocument();
    expect(tarjeta('Consumo mensual de cebo')).toHaveTextContent('Consumido');
    expect(tarjeta('Consumo mensual de cebo')).toHaveTextContent('Total consumido en el período: 100 g');

    const areas = within(tarjeta('Estaciones por área')).getAllByRole('listitem');
    expect(areas[0]).toHaveTextContent('Almacén');
    expect(areas[0]).toHaveTextContent('3');
    expect(areas[1]).toHaveTextContent('Sin área');
  });

  it('filtra por cliente, sede, área y período', async () => {
    simularApiEstadisticas(fetchMock, { drt: respuestaDrt(), cartera, sedes });
    montar();
    await screen.findByRole('heading', { name: 'Situación actual' });

    await screen.findByRole('option', { name: 'QA1 · Cliente de Prueba S.A.' });
    fireEvent.change(screen.getByLabelText('Cliente'), { target: { value: CLIENTE_ID } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/drt').at(-1)?.get('clienteId')).toBe(CLIENTE_ID));

    await screen.findByRole('option', { name: 'SEDE_NORTE' });
    fireEvent.change(screen.getByLabelText('Sede'), { target: { value: PROYECTO_ID } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/drt').at(-1)?.get('proyectoId')).toBe(PROYECTO_ID));

    fireEvent.change(screen.getByLabelText('Área'), { target: { value: 'Almacén' } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/drt').at(-1)?.get('area')).toBe('Almacén'));

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-01' } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/drt').at(-1)?.get('desde')).toBe('2026-11-01'));

    // Cambiar de cliente descarta la sede elegida.
    fireEvent.change(screen.getByLabelText('Cliente'), { target: { value: '' } });
    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/drt').at(-1)?.has('proyectoId')).toBe(false));
    expect(screen.getByLabelText('Sede')).toBeDisabled();
  });

  it('sin inspecciones en el período avisa en lugar de dibujar gráficos vacíos', async () => {
    simularApiEstadisticas(fetchMock, { cartera, sedes });
    montar();
    expect(await screen.findByText('Sin inspecciones DRT ejecutadas en el período con estos filtros.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Situación actual' })).not.toBeInTheDocument();
  });

  it('informa un período inválido sin consultar y ofrece reintentar ante un error del API', async () => {
    simularApiEstadisticas(fetchMock, { cartera, sedes, respuestas: { drt: json(500, { statusCode: 500, message: 'Error interno' }) } });
    montar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('No se pudieron cargar las estadísticas DRT.');

    simularApiEstadisticas(fetchMock, { drt: respuestaDrt(), cartera, sedes });
    fireEvent.click(within(alerta).getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'Situación actual' })).toBeInTheDocument();

    const consultas = consultasA(fetchMock, '/estadisticas/drt').length;
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-01-01' } });
    expect(await screen.findByText(/Indique un período válido/)).toBeInTheDocument();
    expect(consultasA(fetchMock, '/estadisticas/drt')).toHaveLength(consultas);
  });
});
