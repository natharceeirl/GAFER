import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Alerta } from '@gafer/contracts';
import { EstadisticasPanel } from './EstadisticasPanel';
import { useSesion } from '../../../shared/api/sesion';
import { ALERTAS, CLIENTE_ID, PROYECTO_ID, consultasA, filaCliente, filaTecnico, simularApiEstadisticas } from '../pruebas/api-estadisticas-simulada';

const fetchMock = vi.fn();
const HOY = '2026-11-20';
const OTRO_CLIENTE = '99999999-9999-4999-8999-999999999999';
const OTRA_SEDE = '78787878-7878-4878-8878-787878787878';
const cartera = [
  { id: CLIENTE_ID, codigoCorto: 'KAPPA', razonSocial: 'Kappa Energía S.A.' },
  { id: OTRO_CLIENTE, codigoCorto: 'SIGMA', razonSocial: 'Sigma Alimentos S.A.' },
];

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <EstadisticasPanel hoy={HOY} />
    </QueryClientProvider>,
  );
}

function tarjeta(titulo: string): HTMLElement {
  return screen.getByRole('heading', { name: titulo }).closest('section') as HTMLElement;
}

/** Estación en rojo en otra sede del mismo cliente. */
const otraEstacion = {
  ...ALERTAS.estacion,
  id: 'ESTACION_AURA_ROJA:e2',
  entidad: { ...ALERTAS.estacion.entidad, estacionId: '89898989-8989-4989-8989-898989898989', numero: 12, proyectoId: OTRA_SEDE, proyectoNombre: 'ALMACEN_SUR' },
} satisfies Alerta;

describe('EstadisticasPanel: filtros de la spec §10.1', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ejecutados vs. programados se filtra por técnico, cliente, tipo de servicio y período', async () => {
    simularApiEstadisticas(fetchMock, { cartera, tecnicos: [filaTecnico()] });
    montar();
    const card = tarjeta('Servicios ejecutados vs. programados');
    await within(card).findByText(/Cumplimiento del calendario/);

    await within(card).findByRole('option', { name: 'KAPPA · Kappa Energía S.A.' });
    fireEvent.change(within(card).getByLabelText('Cliente'), { target: { value: CLIENTE_ID } });
    fireEvent.change(within(card).getByLabelText('Tipo de servicio'), { target: { value: 'DRT' } });
    fireEvent.change(within(card).getByLabelText('Período'), { target: { value: '3' } });

    await waitFor(() => {
      const mensuales = consultasA(fetchMock, '/estadisticas/actividades').filter((c) => c.get('clienteId') === CLIENTE_ID && c.get('tipoServicio') === 'DRT');
      expect(mensuales.map((c) => c.get('desde'))).toEqual(expect.arrayContaining(['2026-09-01', '2026-10-01', '2026-11-01']));
    });
    expect(within(card).getByLabelText('Técnico')).toBeInTheDocument();
  });

  it('vencimientos de certificados se filtra por tipo de servicio', async () => {
    simularApiEstadisticas(fetchMock, { clientes: [filaCliente({ proximoVencimiento: '2026-11-25' })] });
    montar();
    const card = tarjeta('Vencimientos de certificados');
    expect(await within(card).findByText('KAPPA')).toBeInTheDocument();

    fireEvent.change(within(card).getByLabelText('Tipo de servicio'), { target: { value: 'LTG' } });

    await waitFor(() => expect(consultasA(fetchMock, '/estadisticas/clientes/resumen').some((c) => c.get('tipoServicio') === 'LTG')).toBe(true));
  });

  it('estaciones con aura roja se filtran por cliente y por proyecto de ese cliente', async () => {
    simularApiEstadisticas(fetchMock, { alertas: [ALERTAS.estacion, otraEstacion] });
    montar();
    const card = tarjeta('Estaciones con aura roja');
    expect(await within(card).findByText(/estación 7/)).toBeInTheDocument();
    expect(within(card).getByText(/estación 12/)).toBeInTheDocument();

    const proyecto = within(card).getByLabelText('Proyecto');
    expect(within(proyecto).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todos', 'KAPPA · ALMACEN_SUR', 'KAPPA · PLANTA_NORTE']);
    fireEvent.change(proyecto, { target: { value: PROYECTO_ID } });

    expect(within(card).getByText(/estación 7/)).toBeInTheDocument();
    expect(within(card).queryByText(/estación 12/)).not.toBeInTheDocument();
    expect(within(card).getByText('estación crítica')).toBeInTheDocument();

    // Al cambiar de cliente se limpia el proyecto elegido.
    fireEvent.change(within(card).getByLabelText('Cliente'), { target: { value: 'KAPPA' } });
    expect(within(card).getByLabelText('Proyecto')).toHaveValue('');
  });

  it('clientes sin servicio en 90+ días se consultan al API y se filtran por tipo de servicio', async () => {
    simularApiEstadisticas(fetchMock, {
      sinServicio: {
        '': [{ clienteId: OTRO_CLIENTE, codigoCorto: 'SIGMA', razonSocial: 'Sigma', ultimoServicio: '2026-08-01', desde: '2026-08-01', dias: 111 }],
        DSF: [{ clienteId: CLIENTE_ID, codigoCorto: 'KAPPA', razonSocial: 'Kappa', ultimoServicio: null, desde: '2026-05-01', dias: 203 }],
      },
    });
    montar();
    const card = tarjeta('Clientes sin servicio en 90+ días');
    expect(await within(card).findByText('SIGMA')).toBeInTheDocument();
    expect(within(card).getByText('111 días')).toBeInTheDocument();

    fireEvent.change(within(card).getByLabelText('Tipo de servicio'), { target: { value: 'DSF' } });

    expect(await within(card).findByText('KAPPA')).toBeInTheDocument();
    expect(within(card).getByText(/nunca tuvo servicio de este tipo/)).toBeInTheDocument();
    expect(consultasA(fetchMock, '/estadisticas/clientes/sin-servicio').at(-1)?.get('tipoServicio')).toBe('DSF');
  });
});
