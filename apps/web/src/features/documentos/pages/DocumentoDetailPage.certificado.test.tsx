import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DocumentoDetailPage } from './DocumentoDetailPage';
import { useSesion } from '../../../shared/api/sesion';
import { detalleApi, ID_DOC, json, llamadasApi, simularApiDocumentos } from '../pruebas/api-documentos-simulada';
import { esperarToast, limpiarToasts } from '../../../shared/lib/toast-pruebas';

beforeEach(() => limpiarToasts());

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

  it('E4 y E6: un informe aprobado sin certificado explica dónde se configura y cómo se modifica', async () => {
    simularApiDocumentos(fetchMock, {
      detalle: detalleApi({ estado: 'APROBADO', certificado: { requerido: false, emitible: false, motivoNoEmitible: null, emitido: null, sugerencia: null } }),
    });
    montar();
    expect(await screen.findByText('Este servicio no requiere certificado (se configura en el servicio del cliente).')).toBeInTheDocument();
    expect(screen.getByText('Para modificarlo, el Administrador debe reabrirlo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Emitir certificado' })).toBeNull();
  });

  it('E6: si el servicio requiere certificado no muestra la nota de «no requiere»', async () => {
    simularApiDocumentos(fetchMock, {
      detalle: detalleApi({
        estado: 'APROBADO',
        certificado: { requerido: true, emitible: true, motivoNoEmitible: null, emitido: null, sugerencia: { fechaEmision: '2026-11-22', vigenteHasta: '2027-02-18' } },
      }),
    });
    montar();
    await screen.findAllByRole('button', { name: 'Emitir certificado' });
    expect(screen.queryByText(/no requiere certificado/)).toBeNull();
  });

  it.each([
    { estado: 'APROBADO', entrada: 'Acciones del documento' },
    { estado: 'ENVIADO', entrada: 'Certificado de saneamiento' },
  ] as const)('en $estado ofrece emitir en ambos lugares y confirma desde $entrada', async ({ estado, entrada }) => {
    simularApiDocumentos(fetchMock, {
      detalle: detalleApi({
        estado,
        certificado: { requerido: true, emitible: true, motivoNoEmitible: null, emitido: null, sugerencia: { fechaEmision: '2026-11-22', vigenteHasta: '2027-02-18' } },
      }),
    });
    const simulado = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      (init?.method ?? 'GET') === 'POST' && String(url).endsWith('/certificado')
        ? json(201, { id: CERTIFICADO, codigo: 'CERTIFICADO-007-2026', numeroCorrelativo: 7, estado: 'APROBADO', informeId: ID_DOC, fechaServicio: '2026-11-20', fechaEmision: '2026-11-22', vigenteHasta: '2027-02-18' })
        : simulado(url, init),
    );
    montar();
    const barra = await screen.findByRole('region', { name: 'Acciones del documento' });
    const seccion = screen.getByRole('region', { name: 'Certificado de saneamiento' });
    expect(within(barra).getByRole('button', { name: 'Emitir certificado' })).toBeEnabled();
    expect(within(seccion).getByRole('button', { name: 'Emitir certificado' })).toBeEnabled();
    const region = screen.getByRole('region', { name: entrada });
    fireEvent.click(within(region).getByRole('button', { name: 'Emitir certificado' }));
    const dialogo = screen.getByRole('dialog', { name: 'Emitir el certificado de saneamiento' });
    expect(barra.closest('.ticket-header-wrap')).not.toContainElement(dialogo);
    expect(dialogo.closest('.documento-page__body')).toContainElement(dialogo);
    if (entrada === 'Certificado de saneamiento') expect(seccion).toContainElement(dialogo);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar emisión' }));
    await esperarToast('Certificado CERTIFICADO-007-2026 emitido, vigente hasta el 18 feb 2027.');
    expect(llamadasApi(fetchMock, 'POST', '/certificado')).toHaveLength(1);
  });

  it('si falta la vigencia del servicio, el cuerpo y la sección explican el requisito', async () => {
    const motivo = 'El servicio requiere certificado pero no tiene configurada la vigencia en días';
    simularApiDocumentos(fetchMock, {
      detalle: detalleApi({ estado: 'APROBADO', certificado: { requerido: true, emitible: false, motivoNoEmitible: motivo, emitido: null } }),
    });
    montar();
    const barra = await screen.findByRole('region', { name: 'Acciones del documento' });
    const seccion = screen.getByRole('region', { name: 'Certificado de saneamiento' });
    const aviso = screen.getByText(/Para emitir el certificado, revise los requisitos/);
    expect(aviso).toHaveTextContent(motivo);
    expect(barra.closest('.ticket-header-wrap')).not.toContainElement(aviso);
    expect(within(seccion).getByText(motivo)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Emitir certificado' })).not.toBeInTheDocument();
  });

  it('el Supervisor no ve "Emitir certificado" en un informe que aún no se puede certificar', async () => {
    simularApiDocumentos(fetchMock, {
      detalle: detalleApi({ certificado: { requerido: true, emitible: false, motivoNoEmitible: 'El informe aún no está aprobado', emitido: null } }),
    });
    montar();
    expect(await screen.findByText('El informe aún no está aprobado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Emitir certificado' })).not.toBeInTheDocument();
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
    expect(screen.queryByRole('button', { name: 'Emitir certificado' })).not.toBeInTheDocument();
  });

  it('el tipo se muestra con su nombre legible', async () => {
    simularApiDocumentos(fetchMock, { detalle: detalleApi({ tipo: 'CERTIFICADO', codigo: 'CERTIFICADO-007-2026', estado: 'APROBADO' }) });
    montar();
    expect(await screen.findByText(/^Certificado · /)).toBeInTheDocument();
  });

  it('emite el reemplazo de un certificado anulado desde el informe original', async () => {
    const informeId = 'informe-original';
    simularApiDocumentos(fetchMock, { detalle: detalleApi({
      tipo: 'CERTIFICADO', estado: 'ANULADO',
      datosCertificado: {
        version: 1, informeId, informeCodigo: 'INFORME-KAPPA-010-2026', inspeccionId: 'insp-1', inspeccionCodigo: 'INSP-010',
        servicioId: 'serv-1', tiposServicio: ['DRT'], fechaServicio: '2026-11-20', fechaEmision: '2026-11-22',
        vigenciaDias: 90, vigenteHasta: '2027-02-18', areaTratadaM2: 10, productos: [],
      },
    }) });
    montar();
    const crear = await screen.findByRole('button', { name: 'Crear uno nuevo' });
    const cabecera = crear.closest('.ticket-header-wrap');
    expect(cabecera).toContainElement(crear);
    fireEvent.click(crear);
    expect(cabecera).not.toContainElement(screen.getByRole('dialog', { name: 'Emitir el certificado de saneamiento' }));
    // Spec §4, §7.3: el reemplazo también pide las fechas; se sugieren hoy y hoy + la vigencia del servicio.
    const emision = screen.getByLabelText('Fecha de emisión') as HTMLInputElement;
    expect(emision.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    fireEvent.change(emision, { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Fecha de vencimiento'), { target: { value: '2027-03-01' } });
    fetchMock.mockResolvedValueOnce(json(201, { id: CERTIFICADO, codigo: 'CERTIFICADO-008-2026', numeroCorrelativo: 8, estado: 'APROBADO', informeId, fechaServicio: '2026-11-20', vigenteHasta: '2027-03-01' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar emisión' }));
    await waitFor(() => expect(onAbrirDocumento).toHaveBeenCalledWith(CERTIFICADO));
    const [[, init]] = llamadasApi(fetchMock, 'POST', `/${informeId}/certificado`);
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ fechaEmision: '2026-12-01', vigenteHasta: '2027-03-01' });
  });
});
