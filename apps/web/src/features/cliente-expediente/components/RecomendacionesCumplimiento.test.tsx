import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToasts } from '../../../shared/lib/toast';
import type { RecomendacionCliente } from '../api/recomendaciones-api';
import { clientesKeys } from '../api/use-clientes';
import { useRecomendacionesCliente } from '../api/use-recomendaciones';
import { RecomendacionesCumplimiento } from './RecomendacionesCumplimiento';

const fetchMock = vi.fn();
const CLIENTE_ID = '11111111-1111-4111-8111-111111111111';
const RUTA = `/api/estadisticas/clientes/${CLIENTE_ID}/recomendaciones`;
const TITULO = 'Recomendaciones y cumplimiento';

const pendiente: RecomendacionCliente = {
  texto: 'Sellar la puerta del almacén',
  veces: 3,
  ultimaFecha: '2026-12-03',
  cumplida: false,
  fechaCumplimiento: null,
  marcadoPor: null,
};

const cumplida: RecomendacionCliente = {
  texto: 'Limpiar el área de recepción',
  veces: 1,
  ultimaFecha: '2026-12-01',
  cumplida: true,
  fechaCumplimiento: '2026-12-05T02:30:00Z',
  marcadoPor: 'Ana Torres',
};

function respuesta(items: RecomendacionCliente[]) {
  return new Response(JSON.stringify({ items }), { status: 200 });
}

function RecomendacionesConConsulta() {
  const { data } = useRecomendacionesCliente(CLIENTE_ID);
  return <RecomendacionesCumplimiento clienteId={CLIENTE_ID} hoy="2026-12-08" items={data?.items ?? []} />;
}

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <RecomendacionesConConsulta />
    </QueryClientProvider>,
  );
  return queryClient;
}

function solicitudes() {
  return fetchMock.mock.calls.map(([url, init]) => ({
    ruta: new URL(url).pathname,
    metodo: init.method,
    cuerpo: init.body ? JSON.parse(init.body) : undefined,
  }));
}

describe('Recomendaciones y cumplimiento del expediente', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useToasts.setState({ toasts: [] });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('muestra los totales, las menciones y los datos de cumplimiento', async () => {
    fetchMock.mockResolvedValueOnce(respuesta([pendiente, cumplida]));
    montar();

    const seccion = within(await screen.findByRole('region', { name: TITULO }));
    expect(seccion.getByText('Pendientes')).toHaveTextContent('Pendientes 1');
    expect(seccion.getByText('Cumplidas')).toHaveTextContent('Cumplidas 1');
    const [primera, segunda] = seccion.getAllByRole('listitem').map((fila) => within(fila));
    expect(primera.getByText('Pendiente')).toBeVisible();
    expect(primera.getByText(/3 menciones/)).toHaveTextContent('Última mención 3 dic 2026');
    expect(primera.getByRole('button', { name: 'Marcar como cumplida' })).toHaveAccessibleDescription(pendiente.texto);
    expect(segunda.getByText('Cumplida')).toBeVisible();
    expect(segunda.getByText(/1 mención/)).toHaveTextContent('Última mención 1 dic 2026');
    expect(segunda.getByText(/Fecha de cumplimiento/)).toHaveTextContent('Fecha de cumplimiento 4 dic 2026 · Marcada por Ana Torres');
    expect(segunda.getByRole('button', { name: 'Reabrir' })).toHaveAccessibleDescription(cumplida.texto);
    expect(solicitudes()).toEqual([{ ruta: RUTA, metodo: 'GET', cuerpo: undefined }]);
  });

  it('marca y reabre por PATCH y vuelve a leer la lista después de cada cambio', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta([pendiente]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(respuesta([{ ...pendiente, cumplida: true, fechaCumplimiento: '2026-12-05', marcadoPor: 'Ana Torres' }]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(respuesta([pendiente]));
    montar();

    const marcar = await screen.findByRole('button', { name: 'Marcar como cumplida' });
    fireEvent.click(marcar);
    const reabrir = await screen.findByRole('button', { name: 'Reabrir' });
    await waitFor(() => expect(reabrir).toBeEnabled());
    expect(screen.getByText('Cumplidas')).toHaveTextContent('Cumplidas 1');
    expect(screen.getByText(/Fecha de cumplimiento/)).toHaveTextContent('Marcada por Ana Torres');

    fireEvent.click(reabrir);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Marcar como cumplida' })).toBeEnabled());
    expect(screen.getByText('Pendientes')).toHaveTextContent('Pendientes 1');
    expect(screen.queryByText(/Fecha de cumplimiento/)).not.toBeInTheDocument();
    expect(solicitudes()).toEqual([
      { ruta: RUTA, metodo: 'GET', cuerpo: undefined },
      { ruta: `${RUTA}/cumplimiento`, metodo: 'PATCH', cuerpo: { texto: pendiente.texto, cumplida: true } },
      { ruta: RUTA, metodo: 'GET', cuerpo: undefined },
      { ruta: `${RUTA}/cumplimiento`, metodo: 'PATCH', cuerpo: { texto: pendiente.texto, cumplida: false } },
      { ruta: RUTA, metodo: 'GET', cuerpo: undefined },
    ]);
    expect(useToasts.getState().toasts).toMatchObject([
      { tipo: 'exito', mensaje: 'Recomendación marcada como cumplida.' },
      { tipo: 'exito', mensaje: 'Recomendación reabierta.' },
    ]);
  });

  it('al marcar invalida la ficha del cliente: su edición no debe partir de datos anteriores a la marca', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta([pendiente]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(respuesta([{ ...pendiente, cumplida: true }]));
    const queryClient = montar();
    queryClient.setQueryData(clientesKeys.detalle(CLIENTE_ID), { id: CLIENTE_ID });

    fireEvent.click(await screen.findByRole('button', { name: 'Marcar como cumplida' }));
    await screen.findByRole('button', { name: 'Reabrir' });
    await waitFor(() => expect(queryClient.getQueryState(clientesKeys.detalle(CLIENTE_ID))?.isInvalidated).toBe(true));
  });

  it('conserva el estado y muestra un aviso de error si el PATCH falla', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta([pendiente]))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'No tiene permiso para marcar recomendaciones.' }), { status: 403 }));
    montar();

    const marcar = await screen.findByRole('button', { name: 'Marcar como cumplida' });
    fireEvent.click(marcar);

    await waitFor(() => {
      expect(useToasts.getState().toasts).toMatchObject([
        { tipo: 'error', mensaje: 'No tiene permiso para marcar recomendaciones.' },
      ]);
      expect(marcar).toBeEnabled();
    });
    expect(screen.getByText('Pendiente')).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    { caso: 'lista vacía', cargar: () => Promise.resolve(respuesta([])) },
    { caso: 'ruta no disponible', cargar: () => Promise.resolve(new Response(null, { status: 404 })) },
    { caso: 'ruta sin simular', cargar: () => Promise.reject(new Error('Petición sin simular')) },
  ])('oculta la sección cuando hay $caso', async ({ cargar }) => {
    fetchMock.mockImplementation(cargar);
    const queryClient = montar();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(queryClient.isFetching()).toBe(0);
    });
    expect(screen.queryByRole('region', { name: TITULO })).not.toBeInTheDocument();
  });
});
