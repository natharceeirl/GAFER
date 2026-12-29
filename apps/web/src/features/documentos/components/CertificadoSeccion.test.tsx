import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { CertificadoDeInforme, CertificadoSaneamiento } from '@gafer/contracts';
import { CertificadoSeccion, EmitirCertificadoAccion } from './CertificadoSeccion';
import { useSesion } from '../../../shared/api/sesion';
import { json } from '../pruebas/api-documentos-simulada';

const fetchMock = vi.fn();
const onAbrirDocumento = vi.fn();
const INFORME = 'd1111111-1111-4111-8111-111111111111';
const CERTIFICADO = 'e1111111-1111-4111-8111-111111111111';

const pendiente: CertificadoDeInforme = { requerido: true, emitible: true, motivoNoEmitible: null, emitido: null };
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

const conCliente = (hijo: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{hijo}</QueryClientProvider>);

function seccion(props: Partial<Parameters<typeof CertificadoSeccion>[0]> = {}) {
  return render(<CertificadoSeccion tipo="INFORME" certificado={pendiente} datosCertificado={null} onAbrirDocumento={onAbrirDocumento} {...props} />);
}

describe('CertificadoSeccion (columna de información)', () => {
  beforeEach(() => onAbrirDocumento.mockReset());
  afterEach(() => cleanup());

  it('con el certificado emitido, lo enlaza con su vigencia', () => {
    seccion({ certificado: emitido });
    expect(screen.getByText('CERTIFICADO-007-2026')).toBeInTheDocument();
    expect(screen.getByText(/vigente hasta el 18 feb 2027/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver certificado' }));
    expect(onAbrirDocumento).toHaveBeenCalledWith(CERTIFICADO);
  });

  it('requerido y emitible: dice que falta emitirlo (la acción va en la barra)', () => {
    seccion();
    expect(screen.getByRole('heading', { name: 'Certificado de saneamiento' })).toBeInTheDocument();
    expect(screen.getByText(/requiere certificado y aún no se ha emitido/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('si aún no se puede emitir, explica por qué', () => {
    seccion({ certificado: { requerido: true, emitible: false, motivoNoEmitible: 'El informe X aún no está aprobado (estado actual: En revisión)', emitido: null } });
    expect(screen.getByText(/aún no está aprobado/)).toBeInTheDocument();
  });

  it('un informe cuyo servicio no requiere certificado no muestra la sección', () => {
    const { container } = seccion({ certificado: { requerido: false, emitible: false, motivoNoEmitible: 'no requiere certificado', emitido: null } });
    expect(container).toBeEmptyDOMElement();
  });

  it('en un certificado muestra sus datos y enlaza al informe de origen', () => {
    seccion({ tipo: 'CERTIFICADO', certificado: null, datosCertificado: datos });
    expect(screen.getByText('Desratización')).toBeInTheDocument();
    expect(screen.getByText('20 nov 2026')).toBeInTheDocument();
    expect(screen.getByText('18 feb 2027')).toBeInTheDocument();
    expect(screen.getByText('90 días')).toBeInTheDocument();
    expect(screen.getByText('Cebo demo (RD-DEMO-0001)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver informe INFORME-KAPPA-014-2026' }));
    expect(onAbrirDocumento).toHaveBeenCalledWith(INFORME);
  });
});

describe('EmitirCertificadoAccion (barra de acciones)', () => {
  const onEmitido = vi.fn();
  const onError = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    onEmitido.mockReset();
    onError.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const SUGERENCIA = { fechaEmision: '2026-11-22', vigenteHasta: '2027-02-20' };
  const montar = () => conCliente(<EmitirCertificadoAccion informeId={INFORME} sugerencia={SUGERENCIA} onEmitido={onEmitido} onError={onError} />);

  it('emite tras confirmar y avisa con el código y la vigencia', async () => {
    fetchMock.mockResolvedValue(
      json(201, { id: CERTIFICADO, codigo: 'CERTIFICADO-007-2026', numeroCorrelativo: 7, estado: 'APROBADO', informeId: INFORME, fechaServicio: '2026-11-20', vigenteHasta: '2027-02-18' }),
    );
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Emitir certificado' }));
    expect(screen.getByText(/Se emite ya aprobado/)).toBeInTheDocument();
    // Spec §4, §7.3: las fechas las ingresa quien emite; llegan sugeridas (hoy y hoy + la vigencia del servicio).
    expect(screen.getByLabelText('Fecha de emisión')).toHaveValue('2026-11-22');
    expect(screen.getByLabelText('Fecha de vencimiento')).toHaveValue('2027-02-20');
    fireEvent.change(screen.getByLabelText('Fecha de vencimiento'), { target: { value: '2027-02-18' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar emisión' }));

    await waitFor(() => expect(onEmitido).toHaveBeenCalledWith('Certificado CERTIFICADO-007-2026 emitido, vigente hasta el 18 feb 2027.', expect.objectContaining({ id: CERTIFICADO })));
    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(String(url)).pathname).toBe(`/api/documentos/${INFORME}/certificado`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ fechaEmision: '2026-11-22', vigenteHasta: '2027-02-18' });
  });

  it('no emite si el vencimiento no es posterior a la emisión o falta una fecha', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Emitir certificado' }));
    fireEvent.change(screen.getByLabelText('Fecha de vencimiento'), { target: { value: '2026-11-22' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar emisión' }));
    expect(screen.getByRole('alert')).toHaveTextContent('La fecha de vencimiento debe ser posterior a la fecha de emisión');
    fireEvent.change(screen.getByLabelText('Fecha de emisión'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar emisión' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Ingrese la fecha de emisión y la de vencimiento');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cancelar no llama al API', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Emitir certificado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: 'Emitir certificado' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('entrega el error del API (p. ej. 409)', async () => {
    fetchMock.mockResolvedValue(json(409, { message: 'El informe INFORME-KAPPA-014-2026 ya tiene el certificado CERTIFICADO-007-2026' }));
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Emitir certificado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar emisión' }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith(expect.stringContaining('ya tiene el certificado CERTIFICADO-007-2026')));
  });
});
