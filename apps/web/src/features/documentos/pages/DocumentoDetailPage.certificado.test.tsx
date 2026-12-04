import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DocumentoDetailPage } from './DocumentoDetailPage';
import { useSesion } from '../../../shared/api/sesion';
import { detalleApi, ID_DOC, simularApiDocumentos } from '../pruebas/api-documentos-simulada';

const fetchMock = vi.fn();
const onAbrirDocumento = vi.fn();
const CERTIFICADO = 'e1111111-1111-4111-8111-111111111111';

function montar() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <DocumentoDetailPage id={ID_DOC} rol="SUPERVISOR" onVolver={vi.fn()} onAbrirDocumento={onAbrirDocumento} />
    </QueryClientProvider>,
  );
}

describe('DocumentoDetailPage: certificado de saneamiento', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    onAbrirDocumento.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('un informe aprobado certificable ofrece emitir el certificado', async () => {
    simularApiDocumentos(fetchMock, {
      detalle: detalleApi({ estado: 'APROBADO', certificado: { requerido: true, emitible: true, motivoNoEmitible: null, emitido: null } }),
    });
    montar();
    expect(await screen.findByRole('button', { name: 'Emitir certificado' })).toBeInTheDocument();
  });

  it('desde el informe se abre su certificado emitido', async () => {
    simularApiDocumentos(fetchMock, {
      detalle: detalleApi({
        estado: 'APROBADO',
        certificado: {
          requerido: true,
          emitible: false,
          motivoNoEmitible: 'ya tiene certificado',
          emitido: { id: CERTIFICADO, codigo: 'CERTIFICADO-007-2026', estado: 'APROBADO', fechaEmision: '2026-11-22', vigenteHasta: '2027-02-18' },
        },
      }),
    });
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver certificado' }));
    expect(onAbrirDocumento).toHaveBeenCalledWith(CERTIFICADO);
  });

  it('el tipo se muestra con su nombre legible', async () => {
    simularApiDocumentos(fetchMock, { detalle: detalleApi({ tipo: 'CERTIFICADO', codigo: 'CERTIFICADO-007-2026', estado: 'APROBADO' }) });
    montar();
    expect(await screen.findByText('Certificado · 2026-11-24')).toBeInTheDocument();
  });
});
