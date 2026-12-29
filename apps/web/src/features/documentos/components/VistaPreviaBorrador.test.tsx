import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MENSAJE_VISTA_PREVIA_SIN_RESPUESTA } from '@gafer/contracts';
import { VistaPreviaBorrador } from './VistaPreviaBorrador';
import { useSesion } from '../../../shared/api/sesion';
import { ID_DOC, json, llamadasApi, simularApiDocumentos, SOLICITUD_VISTA_PREVIA } from '../pruebas/api-documentos-simulada';

const fetchMock = vi.fn();
const CODIGO = 'Sin número (se asigna al aprobar)';

function montar(tiempoMaximoMs?: number) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <VistaPreviaBorrador id={ID_DOC} codigo={CODIGO} intervaloMs={10} tiempoMaximoMs={tiempoMaximoMs} />
    </QueryClientProvider>,
  );
}

const consultasDeEstado = () => llamadasApi(fetchMock, 'GET', `/vista-previa/${SOLICITUD_VISTA_PREVIA}`).filter(([url]) => !String(url).endsWith('/pdf'));

describe('VistaPreviaBorrador', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:borrador/1'), revokeObjectURL: vi.fn() });
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('a pedido: la prepara, espera al worker y la muestra con la pestaña nueva disponible', async () => {
    simularApiDocumentos(fetchMock, { vistaPrevia: { estados: ['PENDIENTE', 'PENDIENTE', 'LISTA'] } });
    montar();
    expect(screen.getByText(/marca de agua «BORRADOR»/)).toBeInTheDocument();
    expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    expect(await screen.findByText('Preparando la vista previa…')).toBeInTheDocument();
    const visor = await screen.findByTitle(`Vista previa (borrador) de ${CODIGO}`);
    expect(visor.getAttribute('src')).toMatch(/^blob:borrador\/1/);
    expect(screen.getByRole('link', { name: 'Abrir en pestaña nueva' })).toHaveAttribute('href', 'blob:borrador/1');
    expect(consultasDeEstado().length).toBeGreaterThanOrEqual(3);
    const [, init] = llamadasApi(fetchMock, 'GET', `/vista-previa/${SOLICITUD_VISTA_PREVIA}/pdf`)[0];
    expect(init.headers.Authorization).toBe('Bearer jwt');

    // "Actualizar" pide una nueva.
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar vista previa' }));
    await screen.findByTitle(`Vista previa (borrador) de ${CODIGO}`);
    await waitFor(() => expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(2));
  });

  it('E1: tras guardar una corrección se actualiza sola si la vista previa estaba abierta', async () => {
    simularApiDocumentos(fetchMock, { vistaPrevia: { estados: ['LISTA'] } });
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const vista = (refrescar: number) => (
      <QueryClientProvider client={cliente}>
        <VistaPreviaBorrador id={ID_DOC} codigo={CODIGO} intervaloMs={10} refrescarSiAbierta={refrescar} />
      </QueryClientProvider>
    );
    const { rerender } = render(vista(0));
    rerender(vista(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    await screen.findByTitle(`Vista previa (borrador) de ${CODIGO}`);
    rerender(vista(2));
    await waitFor(() => expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(2));
  });

  it('si el worker falla lo dice, deja de consultar y permite intentarlo de nuevo', async () => {
    simularApiDocumentos(fetchMock, { vistaPrevia: { estados: ['ERROR'] } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    expect(await screen.findByText('No se pudo generar la vista previa. Intente de nuevo.')).toBeInTheDocument();
    expect(screen.queryByTitle(/Vista previa \(borrador\)/)).toBeNull();
    const consultas = consultasDeEstado().length;
    await new Promise((r) => setTimeout(r, 60));
    expect(consultasDeEstado()).toHaveLength(consultas);
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    await waitFor(() => expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(2));
  });

  it('si el servicio de PDF no respondió (el API lo informa a los 2 minutos) lo dice y ofrece reintentar', async () => {
    simularApiDocumentos(fetchMock, { vistaPrevia: { estados: ['PENDIENTE', 'ERROR'], error: MENSAJE_VISTA_PREVIA_SIN_RESPUESTA } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    expect(await screen.findByText(MENSAJE_VISTA_PREVIA_SIN_RESPUESTA)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Intentar de nuevo' })).toBeEnabled();
  });

  it('si la respuesta no llega en el tiempo máximo deja de consultar por su cuenta y ofrece reintentar', async () => {
    simularApiDocumentos(fetchMock, { vistaPrevia: { estados: ['PENDIENTE'] } });
    montar(80);
    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    expect(await screen.findByText(MENSAJE_VISTA_PREVIA_SIN_RESPUESTA)).toBeInTheDocument();
    expect(screen.queryByText('Preparando la vista previa…')).toBeNull();
    const consultas = consultasDeEstado().length;
    await new Promise((r) => setTimeout(r, 60));
    expect(consultasDeEstado()).toHaveLength(consultas);
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    await waitFor(() => expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(2));
    expect(await screen.findByText('Preparando la vista previa…')).toBeInTheDocument();
  });

  it('muestra el motivo del API si no se puede pedir (p. ej. ya se aprobó)', async () => {
    const motivo = 'La vista previa solo está disponible mientras el documento está en revisión u observado. Estado actual del documento: Aprobado.';
    simularApiDocumentos(fetchMock, { vistaPrevia: { pedido: json(409, { statusCode: 409, message: motivo }) } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    expect(await screen.findByText(motivo)).toBeInTheDocument();
  });

  it('si el archivo ya no se entrega (el documento cambió) lo dice', async () => {
    const motivo = 'El documento cambió desde que pidió la vista previa. Pida una nueva para ver su contenido actual.';
    simularApiDocumentos(fetchMock, { vistaPrevia: { archivo: json(409, { statusCode: 409, message: motivo }) } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    expect(await screen.findByText(motivo)).toBeInTheDocument();
  });
});
