import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Alerta, VisitaProgramacion } from '@gafer/contracts';
import { ClientesModule } from './ClientesModule';
import { AuditoriaProvider } from '../../auditoria/model/auditoria-context';
import { useSesion } from '../../../shared/api/sesion';
import { CLIENTE_ID, SEDE_ID, SERVICIO_ID, estadoConServicios, simularApiExpediente } from '../pruebas/api-expediente-simulada';
import { json } from '../../programacion/pruebas/api-programacion-simulada';

const fetchMock = vi.fn();
const ESTACION_ID = '55555555-5555-4555-8555-555555555555';
const PLANO_ID = '66666666-6666-4666-8666-666666666666';

const documentosApi = [
  {
    id: 'd1',
    codigo: 'INFORME-DEMO-004-2026',
    clienteId: CLIENTE_ID,
    cliente: 'Empresa Demo S.A.C.',
    proyecto: 'PLANTA_NORTE',
    tipo: 'INFORME',
    numeroCorrelativo: 4,
    estado: 'APROBADO',
    fecha: '2026-11-02',
  },
  {
    id: 'd2',
    codigo: 'REPORTE-DEMO-007-2026',
    clienteId: CLIENTE_ID,
    cliente: 'Empresa Demo S.A.C.',
    proyecto: 'PLANTA_NORTE',
    tipo: 'REPORTE',
    numeroCorrelativo: 7,
    estado: 'ENVIADO_A_REVISION',
    fecha: '2026-11-20',
  },
];

const visitaAtendida: VisitaProgramacion = {
  id: '77777777-7777-4777-8777-777777777777',
  fecha: '2026-11-02',
  hora: '09:00',
  clienteId: CLIENTE_ID,
  proyectoId: SEDE_ID,
  servicioId: SERVICIO_ID,
  tecnicoTitularId: null,
  observaciones: '',
  estadoCampo: 'EN_REVISION',
  clienteRazonSocial: 'Empresa Demo S.A.C.',
  clienteCodigoCorto: 'DEMO',
  sedeNombre: 'PLANTA_NORTE',
  servicioTipo: 'DRT',
  tecnicoTitularNombre: 'Técnico Demo',
  editable: false,
};

const estacionRoja: Alerta = {
  id: `ESTACION_AURA_ROJA:${ESTACION_ID}`,
  categoria: 'ESTACION_AURA_ROJA',
  severidad: 'ALTA',
  entidad: {
    tipo: 'ESTACION',
    estacionId: ESTACION_ID,
    numero: 3,
    planoId: PLANO_ID,
    planoNombre: 'Plano general',
    proyectoId: SEDE_ID,
    proyectoNombre: 'PLANTA_NORTE',
    clienteId: CLIENTE_ID,
    codigoCorto: 'DEMO',
  },
  mensaje: 'Estación E-03 en rojo',
  fecha: '2026-11-28',
};

/** Expediente simulado más documentos, visitas del cliente, alertas y el PDF de un documento. */
function simularApi() {
  simularApiExpediente(fetchMock, estadoConServicios());
  const expediente = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/api/documentos') return json(200, searchParams.get('clienteId') === CLIENTE_ID ? documentosApi : []);
    if (pathname === '/api/documentos/d1/pdf') return new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf' } });
    if (pathname === '/api/operaciones/visitas/tecnicos') return json(200, { tecnicos: [] });
    if (pathname === '/api/operaciones/visitas') {
      const items = searchParams.get('clienteId') === CLIENTE_ID ? [visitaAtendida] : [];
      return json(200, { total: items.length, items });
    }
    if (pathname === '/api/estadisticas/alertas') return json(200, { hoy: '2026-12-03', anticipacionCertificadoPorDefecto: 30, alertas: [estacionRoja] });
    if (pathname === '/api/estadisticas/clientes/resumen') return json(200, { desde: '2025-12-03', hasta: '2026-12-03', clientes: [] });
    return expediente(url, init);
  });
}

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuditoriaProvider>
        <ClientesModule usuario="usuario.demo" rol="SUPERVISOR" onAbrirMapaMurino={() => {}} clienteInicial={CLIENTE_ID} />
      </AuditoriaProvider>
    </QueryClientProvider>,
  );
}

const urls = () => fetchMock.mock.calls.map(([url]) => new URL(String(url)));

describe('expediente del cliente con datos reales del API', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('la numeración correlativa sale de los documentos del cliente', async () => {
    simularApi();
    montar();

    const numeracion = await screen.findByLabelText('Numeración correlativa');
    await waitFor(() => expect(numeracion).toHaveTextContent('INFORME-DEMO-004-2026'));
    expect(numeracion).toHaveTextContent('REPORTE-DEMO-007-2026');
    expect(urls().find((u) => u.pathname === '/api/documentos')?.searchParams.get('clienteId')).toBe(CLIENTE_ID);
  });

  it('la carpeta de PDF lista solo los documentos aprobados o enviados y permite descargarlos', async () => {
    simularApi();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:demo'), revokeObjectURL: vi.fn() }));
    montar();

    const carpeta = await screen.findByRole('button', { name: 'Carpeta de PDF (1)' });
    fireEvent.click(carpeta);
    expect(screen.getByText('INFORME-DEMO-004-2026.pdf')).toBeInTheDocument();
    expect(screen.queryByText('REPORTE-DEMO-007-2026.pdf')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Descargar INFORME-DEMO-004-2026.pdf' }));
    await waitFor(() => expect(urls().some((u) => u.pathname === '/api/documentos/d1/pdf')).toBe(true));
  });

  it('el historial por sede sale de las visitas del cliente ya atendidas en campo', async () => {
    simularApi();
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Historial de servicios por proyecto' }));
    await waitFor(() => expect(screen.getByText('Técnico Demo')).toBeInTheDocument());
    const visitas = urls().find((u) => u.pathname === '/api/operaciones/visitas' && u.searchParams.get('clienteId'));
    expect(visitas?.searchParams.get('clienteId')).toBe(CLIENTE_ID);
  });

  it('el programa de control de roedores muestra las estaciones en rojo de las alertas del panel', async () => {
    simularApi();
    montar();

    const programa = await screen.findByRole('button', { name: 'Programa de control de roedores' });
    const panel = programa.closest('.fold-panel') as HTMLElement;
    await waitFor(() => expect(within(panel).getByText('PLANTA_NORTE · Plano general · E-03')).toBeInTheDocument());
  });
});
