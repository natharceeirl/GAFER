import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VistaPreviaBorrador } from './VistaPreviaBorrador';
import { useSesion } from '../../../shared/api/sesion';
import { ID_DOC, json, llamadasApi, simularApiDocumentos, SOLICITUD_VISTA_PREVIA } from '../pruebas/api-documentos-simulada';

const fetchMock = vi.fn();

function montar() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <VistaPreviaBorrador id={ID_DOC} codigo="INFORME-KAPPA-014-2026" intervaloMs={10} />
    </QueryClientProvider>,
  );
}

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
    const visor = await screen.findByTitle('Vista previa (borrador) de INFORME-KAPPA-014-2026');
    expect(visor.getAttribute('src')).toMatch(/^blob:borrador\/1/);
    expect(screen.getByRole('link', { name: 'Abrir en pestaña nueva' })).toHaveAttribute('href', 'blob:borrador/1');
    expect(llamadasApi(fetchMock, 'GET', `/vista-previa/${SOLICITUD_VISTA_PREVIA}`).length).toBeGreaterThanOrEqual(3);
    const [, init] = llamadasApi(fetchMock, 'GET', `/vista-previa/${SOLICITUD_VISTA_PREVIA}/pdf`)[0];
    expect(init.headers.Authorization).toBe('Bearer jwt');

    // "Actualizar" pide una nueva: refleja lo que llegó después (fotos, firmas).
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar vista previa' }));
    await screen.findByTitle('Vista previa (borrador) de INFORME-KAPPA-014-2026');
    expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(2);
  });

  it('si el worker falla lo dice y permite intentarlo de nuevo', async () => {
    simularApiDocumentos(fetchMock, { vistaPrevia: { estados: ['ERROR'] } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    expect(await screen.findByText('No se pudo generar la vista previa. Inténtelo de nuevo.')).toBeInTheDocument();
    expect(screen.queryByTitle(/Vista previa \(borrador\)/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    await waitFor(() => expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(2));
  });

  it('muestra el motivo del API si no se puede pedir (p. ej. ya se aprobó)', async () => {
    const motivo = 'La vista previa solo está disponible mientras el documento está en revisión u observado. Estado actual del documento INFORME-KAPPA-014-2026: Aprobado.';
    simularApiDocumentos(fetchMock, { vistaPrevia: { pedido: json(409, { statusCode: 409, message: motivo }) } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    expect(await screen.findByText(motivo)).toBeInTheDocument();
  });

  it('si el archivo no se puede cargar lo dice', async () => {
    simularApiDocumentos(fetchMock, { vistaPrevia: { archivo: json(404, { statusCode: 404, message: 'La vista previa no existe o ya venció. Pida una nueva.' }) } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    expect(await screen.findByText('La vista previa no existe o ya venció. Pida una nueva.')).toBeInTheDocument();
  });
});
