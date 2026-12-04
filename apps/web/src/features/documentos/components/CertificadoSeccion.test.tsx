import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CertificadoDeInforme, CertificadoSaneamiento } from '@gafer/contracts';
import { CertificadoSeccion } from './CertificadoSeccion';
import { useSesion } from '../../../shared/api/sesion';
import { json } from '../pruebas/api-documentos-simulada';

const fetchMock = vi.fn();
const onAbrirDocumento = vi.fn();
const INFORME = 'd1111111-1111-4111-8111-111111111111';
const CERTIFICADO = 'e1111111-1111-4111-8111-111111111111';

const emitible: CertificadoDeInforme = { requerido: true, emitible: true, motivoNoEmitible: null, emitido: null };
const emitido: CertificadoDeInforme = {
  requerido: true,
  emitible: false,
  motivoNoEmitible: 'El informe INFORME-KAPPA-014-2026 ya tiene el certificado CERTIFICADO-007-2026',
  emitido: { id: CERTIFICADO, codigo: 'CERTIFICADO-007-2026', estado: 'APROBADO', fechaEmision: '2026-11-22', vigenteHasta: '2027-02-18' },
};
const datos: CertificadoSaneamiento = {
  version: 1,
  informeId: INFORME,
  informeCodigo: 'INFORME-KAPPA-014-2026',
  inspeccionId: 'i1',
  inspeccionCodigo: 'INSP-0042',
  servicioId: 's1',
  tiposServicio: ['DRT'],
  fechaServicio: '2026-11-20',
  fechaEmision: '2026-11-22',
  vigenciaDias: 90,
  vigenteHasta: '2027-02-18',
  areaTratadaM2: 3500,
  productos: [{ nombre: 'Cebo demo', registroDigesa: 'RD-DEMO-0001' }],
};

function montar(props: Partial<Parameters<typeof CertificadoSeccion>[0]> = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <CertificadoSeccion
        documentoId={INFORME}
        tipo="INFORME"
        rol="SUPERVISOR"
        certificado={emitible}
        datosCertificado={null}
        onAbrirDocumento={onAbrirDocumento}
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe('CertificadoSeccion', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    onAbrirDocumento.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('en un informe emitible, A/S emiten el certificado tras confirmar', async () => {
    fetchMock.mockResolvedValue(
      json(201, { id: CERTIFICADO, codigo: 'CERTIFICADO-007-2026', numeroCorrelativo: 7, estado: 'APROBADO', informeId: INFORME, fechaServicio: '2026-11-20', vigenteHasta: '2027-02-18' }),
    );
    montar();

    fireEvent.click(screen.getByRole('button', { name: 'Emitir certificado' }));
    expect(screen.getByText(/Se emite ya aprobado/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar emisión' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Certificado CERTIFICADO-007-2026 emitido, vigente hasta el 18/02/2027.');
    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(String(url)).pathname).toBe(`/api/documentos/${INFORME}/certificado`);
    expect(init.method).toBe('POST');
  });

  it('cancelar la confirmación no llama al API', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Emitir certificado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: 'Emitir certificado' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('muestra el error del API (p. ej. 409) sin cerrar la sección', async () => {
    fetchMock.mockResolvedValue(json(409, { message: 'El informe INFORME-KAPPA-014-2026 ya tiene el certificado CERTIFICADO-007-2026' }));
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Emitir certificado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar emisión' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ya tiene el certificado CERTIFICADO-007-2026');
  });

  it('con el certificado emitido, lo enlaza con su vigencia', () => {
    montar({ certificado: emitido });
    expect(screen.getByText('CERTIFICADO-007-2026')).toBeInTheDocument();
    expect(screen.getByText(/vigente hasta el 18\/02\/2027/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Emitir certificado' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver certificado' }));
    expect(onAbrirDocumento).toHaveBeenCalledWith(CERTIFICADO);
  });

  it('si aún no se puede emitir, explica por qué y no ofrece la acción', () => {
    montar({ certificado: { requerido: true, emitible: false, motivoNoEmitible: 'El informe X aún no está aprobado (estado actual: ENVIADO_A_REVISION)', emitido: null } });
    expect(screen.getByText(/aún no está aprobado/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Emitir certificado' })).not.toBeInTheDocument();
  });

  it('un rol sin permiso ve la sección sin la acción', () => {
    montar({ rol: 'TECNICO_OPERADOR' });
    expect(screen.getByRole('heading', { name: 'Certificado de saneamiento' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Emitir certificado' })).not.toBeInTheDocument();
  });

  it('un informe cuyo servicio no requiere certificado no muestra la sección', () => {
    const { container } = montar({ certificado: { requerido: false, emitible: false, motivoNoEmitible: 'no requiere certificado', emitido: null } });
    expect(container).toBeEmptyDOMElement();
  });

  it('en un certificado muestra sus datos y enlaza al informe de origen', () => {
    montar({ tipo: 'CERTIFICADO', documentoId: CERTIFICADO, certificado: null, datosCertificado: datos });
    expect(screen.getByText('Desratización')).toBeInTheDocument();
    expect(screen.getByText('20/11/2026')).toBeInTheDocument();
    expect(screen.getByText('18/02/2027')).toBeInTheDocument();
    expect(screen.getByText('90 días')).toBeInTheDocument();
    expect(screen.getByText('Cebo demo (RD-DEMO-0001)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver informe INFORME-KAPPA-014-2026' }));
    expect(onAbrirDocumento).toHaveBeenCalledWith(INFORME);
  });
});
