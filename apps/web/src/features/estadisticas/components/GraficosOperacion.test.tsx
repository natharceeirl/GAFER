import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConsumoInsumos, ServiciosPorTipo } from './GraficosOperacion';
import { useSesion } from '../../../shared/api/sesion';
import {
  CLIENTE_ID,
  INSUMO_GEL,
  TECNICO_ID,
  consultasA,
  json,
  respuestaConsumoInsumos,
  respuestaServiciosPorTipo,
  simularApiEstadisticas,
} from '../pruebas/api-estadisticas-simulada';

const fetchMock = vi.fn();
const HOY = '2026-11-20';
const cartera = [{ id: CLIENTE_ID, codigoCorto: 'QA1', razonSocial: 'Cliente de Prueba S.A.' }];

function montar(contenido: JSX.Element) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{contenido}</QueryClientProvider>);
}

function tarjeta(titulo: string): HTMLElement {
  return screen.getByRole('heading', { name: titulo }).closest('section') as HTMLElement;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  useSesion.setState({ token: 'jwt', usuario: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ServiciosPorTipo: inspecciones ejecutadas por tipo de servicio y mes', () => {
  it('apila los tipos por mes con su leyenda y total, consultando los últimos 6 meses', async () => {
    simularApiEstadisticas(fetchMock, { serviciosPorTipo: respuestaServiciosPorTipo(), cartera });
    montar(<ServiciosPorTipo hoy={HOY} />);

    expect(screen.getByRole('status')).toHaveTextContent('Cargando los servicios por tipo…');
    const grafico = await screen.findByRole('img', { name: /Barras apiladas por mes/ });
    const [consulta] = consultasA(fetchMock, '/estadisticas/servicios-por-tipo');
    expect(consulta.get('desde')).toBe('2026-06-01');
    expect(consulta.get('hasta')).toBe(HOY);

    const card = tarjeta('Servicios por tipo');
    expect(card).toHaveTextContent('Total del período: 5');
    const leyenda = within(card).getByRole('list', { name: 'Tipos de servicio' });
    expect(within(leyenda).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Desratización3', 'Desinfección2']);
    // Valores al pasar el puntero y total sobre cada barra.
    expect(within(grafico).getByText('nov · Desratización: 2')).toBeInTheDocument();
    expect(within(grafico).getByText('3')).toBeInTheDocument();
  });

  it('filtra por cliente y por técnico', async () => {
    simularApiEstadisticas(fetchMock, { serviciosPorTipo: respuestaServiciosPorTipo(), cartera });
    montar(<ServiciosPorTipo hoy={HOY} />);
    await screen.findByRole('img', { name: /Barras apiladas por mes/ });

    fireEvent.change(await screen.findByLabelText('Cliente'), { target: { value: CLIENTE_ID } });
    fireEvent.change(screen.getByLabelText('Técnico'), { target: { value: TECNICO_ID } });

    await waitFor(() => {
      const ultima = consultasA(fetchMock, '/estadisticas/servicios-por-tipo').at(-1)!;
      expect(ultima.get('clienteId')).toBe(CLIENTE_ID);
      expect(ultima.get('tecnicoId')).toBe(TECNICO_ID);
    });
  });

  it('filtra por mes, trimestre o año en curso (spec §10.1)', async () => {
    simularApiEstadisticas(fetchMock, { serviciosPorTipo: respuestaServiciosPorTipo(), cartera });
    montar(<ServiciosPorTipo hoy={HOY} />);
    await screen.findByRole('img', { name: /Barras apiladas por mes/ });
    const periodo = screen.getByLabelText('Período');
    expect(within(periodo).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Mes actual',
      'Trimestre actual',
      'Año actual',
      'Últimos 3 meses',
      'Últimos 6 meses',
      'Últimos 12 meses',
    ]);

    for (const [alcance, desde] of [
      ['mes', '2026-11-01'],
      ['trimestre', '2026-10-01'],
      ['anio', '2026-01-01'],
    ]) {
      fireEvent.change(periodo, { target: { value: alcance } });
      await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/servicios-por-tipo').at(-1)?.get('desde')).toBe(desde));
    }
  });

  it('sin servicios lo dice y si el API falla permite reintentar', async () => {
    simularApiEstadisticas(fetchMock);
    montar(<ServiciosPorTipo hoy={HOY} />);
    expect(await screen.findByText('Sin servicios ejecutados en el período con estos filtros.')).toBeInTheDocument();

    cleanup();
    simularApiEstadisticas(fetchMock, { respuestas: { serviciosPorTipo: json(500, { message: 'Error' }) } });
    montar(<ServiciosPorTipo hoy={HOY} />);
    expect(await screen.findByText('No se pudieron cargar los servicios por tipo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});

describe('ConsumoInsumos: consumo mensual de los insumos más usados', () => {
  it('muestra el más usado por defecto con su unidad y permite elegir otro insumo', async () => {
    simularApiEstadisticas(fetchMock, { consumoInsumos: respuestaConsumoInsumos(), cartera });
    montar(<ConsumoInsumos hoy={HOY} />);

    expect(screen.getByRole('status')).toHaveTextContent('Cargando el consumo de insumos…');
    const grafico = await screen.findByRole('img', { name: 'Barras por mes: consumo de Cipermetrina 25 EC en L' });
    const card = tarjeta('Consumo mensual de insumos');
    expect(card).toHaveTextContent('Total del período: 2.75 L en 4 inspecciones');
    expect(within(grafico).getByText('nov · Cipermetrina 25 EC: 1.5 L')).toBeInTheDocument();
    expect(card).toHaveTextContent('1 consumo registrado no se pudo convertir a la unidad del insumo y no se suma.');

    const selector = screen.getByLabelText('Insumo');
    expect(within(selector).getAllByRole('option').map((o) => o.textContent)).toEqual(['Cipermetrina 25 EC (L)', 'Gel cucarachicida (g)']);
    fireEvent.change(selector, { target: { value: INSUMO_GEL } });

    expect(await screen.findByRole('img', { name: 'Barras por mes: consumo de Gel cucarachicida en g' })).toBeInTheDocument();
    expect(card).toHaveTextContent('Total del período: 300 g en 2 inspecciones');
  });

  it('filtra por tipo de servicio, además de producto, cliente, técnico y período (spec §10.1)', async () => {
    simularApiEstadisticas(fetchMock, { consumoInsumos: respuestaConsumoInsumos(), cartera });
    montar(<ConsumoInsumos hoy={HOY} />);
    await screen.findByRole('img', { name: /consumo de Cipermetrina 25 EC/ });

    fireEvent.change(screen.getByLabelText('Tipo de servicio'), { target: { value: 'DSS' } });

    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/consumo-insumos').at(-1)?.get('tipoServicio')).toBe('DSS'));
  });

  it('sin consumos lo dice y si el API falla permite reintentar', async () => {
    simularApiEstadisticas(fetchMock);
    montar(<ConsumoInsumos hoy={HOY} />);
    expect(await screen.findByText('Sin consumos de insumos registrados en el período con estos filtros.')).toBeInTheDocument();

    cleanup();
    simularApiEstadisticas(fetchMock, { respuestas: { consumoInsumos: json(500, { message: 'Error' }) } });
    montar(<ConsumoInsumos hoy={HOY} />);
    expect(await screen.findByText('No se pudo cargar el consumo de insumos.')).toBeInTheDocument();
  });
});
