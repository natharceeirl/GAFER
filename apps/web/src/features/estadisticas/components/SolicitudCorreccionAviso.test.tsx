import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSesion } from '../../../shared/api/sesion';
import { estadisticasKeys } from '../api/use-estadisticas';
import { ALERTA_CORRECCION, ALERTAS, json, simularApiEstadisticas } from '../pruebas/api-estadisticas-simulada';
import { SolicitudCorreccionAviso } from './SolicitudCorreccionAviso';

const fetchMock = vi.fn();
const DOCUMENTO_ID = ALERTA_CORRECCION.entidad.documentoId;

function montar(documentoId = DOCUMENTO_ID, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  render(
    <QueryClientProvider client={client}>
      <SolicitudCorreccionAviso documentoId={documentoId} />
    </QueryClientProvider>,
  );
  return client;
}

describe('SolicitudCorreccionAviso', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('reutiliza la caché de alertas y muestra el mensaje completo y su fecha', () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(estadisticasKeys.alertas, { hoy: '2026-12-04', anticipacionCertificadoPorDefecto: 30, alertas: [ALERTA_CORRECCION] });
    montar(DOCUMENTO_ID, client);

    const aviso = screen.getByRole('status');
    expect(aviso).toHaveTextContent(ALERTA_CORRECCION.mensaje);
    expect(screen.getByText('1 dic 2026')).toHaveAttribute('datetime', ALERTA_CORRECCION.fecha);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [DOCUMENTO_ID, [ALERTAS.documento]],
    ['otro-documento', [ALERTA_CORRECCION]],
  ] as const)('oculta el aviso sin una solicitud para el documento %s', async (documentoId, alertas) => {
    simularApiEstadisticas(fetchMock, { alertas: [...alertas] });
    const client = montar(documentoId);
    await waitFor(() => expect(client.getQueryState(estadisticasKeys.alertas)?.status).toBe('success'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('oculta el aviso si falla una actualización de las alertas guardadas en caché', async () => {
    simularApiEstadisticas(fetchMock, { respuestas: { alertas: json(500, { statusCode: 500, message: 'Error' }) } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(estadisticasKeys.alertas, { hoy: '2026-12-04', anticipacionCertificadoPorDefecto: 30, alertas: [ALERTA_CORRECCION] });
    montar(DOCUMENTO_ID, client);
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(client.getQueryState(estadisticasKeys.alertas)?.status).toBe('error');
  });
});
