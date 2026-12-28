import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Alerta, DocumentoCarpeta, ServicioHistorial, VisitaProgramacion } from '@gafer/contracts';
import { ClientesModule } from './ClientesModule';
import { useSesion } from '../../../shared/api/sesion';
import type { CambioCumplimiento, RecomendacionCliente } from '../api/recomendaciones-api';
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
  origen: 'PROGRAMADA',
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

const carpetaApi: DocumentoCarpeta[] = [
  {
    documentoId: 'd1',
    codigo: 'INFORME-DEMO-004-2026',
    tipo: 'INFORME',
    estado: 'APROBADO',
    fecha: '2026-11-02',
    proyectoNombre: 'PLANTA_NORTE',
    tipoServicio: 'DRT',
    ruta: 'DEMO / PLANTA_NORTE / DRT / 2026',
  },
  {
    documentoId: 'd3',
    codigo: 'CERTIFICADO-009-2025',
    tipo: 'CERTIFICADO',
    estado: 'ENVIADO',
    fecha: '2025-06-01',
    proyectoNombre: 'PLANTA_NORTE',
    tipoServicio: 'DSF',
    ruta: 'DEMO / PLANTA_NORTE / DSF / 2025',
  },
];

const servicioHistorial = (n: number, cambios: Partial<ServicioHistorial> = {}): ServicioHistorial => ({
  inspeccionId: `a${String(n).padStart(7, '0')}-1111-4111-8111-111111111111`,
  codigoInspeccion: `INS-${String(n).padStart(4, '0')}`,
  fecha: '2026-11-02',
  tipoServicio: 'DRT',
  proyectoId: SEDE_ID,
  proyectoNombre: 'PLANTA_NORTE',
  tecnicos: ['Técnico Demo'],
  estado: 'APROBADO',
  documentoId: null,
  documentoCodigo: null,
  ...cambios,
});

/** Expediente simulado más documentos, visitas, alertas y recomendaciones. */
function simularApi(documentos = documentosApi, estado = estadoConServicios(), recomendaciones: RecomendacionCliente[] = []) {
  simularApiExpediente(fetchMock, estado);
  const expediente = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/api/documentos') return json(200, searchParams.get('clienteId') === CLIENTE_ID ? documentos : []);
    if (pathname === '/api/documentos/d1/pdf') return new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf' } });
    if (pathname === '/api/operaciones/visitas/tecnicos') return json(200, { tecnicos: [] });
    if (pathname === '/api/operaciones/visitas') {
      const items = searchParams.get('clienteId') === CLIENTE_ID ? [visitaAtendida] : [];
      return json(200, { total: items.length, items });
    }
    if (pathname === '/api/estadisticas/alertas') return json(200, { hoy: '2026-12-03', anticipacionCertificadoPorDefecto: 30, alertas: [estacionRoja] });
    if (pathname === '/api/estadisticas/clientes/resumen') return json(200, { desde: '2025-12-03', hasta: '2026-12-03', clientes: [] });
    if (pathname === `/api/estadisticas/clientes/${CLIENTE_ID}/recomendaciones`) return json(200, { items: recomendaciones });
    if (pathname === `/api/estadisticas/clientes/${CLIENTE_ID}/recomendaciones/cumplimiento` && init?.method === 'PATCH') {
      const cambio = JSON.parse(String(init.body)) as CambioCumplimiento;
      recomendaciones = recomendaciones.map((item) => item.texto === cambio.texto ? { ...item, cumplida: cambio.cumplida } : item);
      return new Response(null, { status: 204 });
    }
    if (pathname === `/api/estadisticas/clientes/${CLIENTE_ID}/carpeta`) return json(200, { clienteId: CLIENTE_ID, codigoCorto: 'DEMO', documentos: carpetaApi });
    if (pathname === `/api/estadisticas/clientes/${CLIENTE_ID}/historial`) {
      const orden = searchParams.get('orden') ?? 'fecha';
      const offset = Number(searchParams.get('offset') ?? 0);
      const limit = Number(searchParams.get('limit') ?? 20);
      const items =
        offset === 0
          ? [servicioHistorial(1, { documentoCodigo: 'INFORME-DEMO-004-2026', documentoId: 'd1' }), servicioHistorial(2, { fecha: '2019-04-10', tipoServicio: 'DSF' })]
          : [servicioHistorial(3, { fecha: '2018-01-05' })];
      return json(200, { total: 21, limit, offset, orden, items });
    }
    return expediente(url, init);
  });
}

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <main className="app-shell__stage">
        <ClientesModule rol="SUPERVISOR" onAbrirMapaMurino={() => {}} clienteInicial={CLIENTE_ID} />
      </main>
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

  it('navega las pestañas con el teclado y reinicia el desplazamiento con teclado o clic', async () => {
    simularApi();
    montar();

    const stage = screen.getByRole('main');
    const barra = within(await screen.findByRole('tablist', { name: 'Expediente del cliente' }));
    const resumen = barra.getByRole('tab', { name: 'Resumen y sedes' });
    const historial = barra.getByRole('tab', { name: 'Historial y documentos' });
    const recomendaciones = barra.getByRole('tab', { name: 'Recomendaciones' });
    expect(resumen).toHaveAttribute('aria-selected', 'true');
    expect(historial).toHaveAttribute('tabindex', '-1');
    expect(recomendaciones).toHaveAttribute('tabindex', '-1');
    expect(screen.getAllByRole('tabpanel')).toEqual([screen.getByRole('tabpanel', { name: 'Resumen y sedes' })]);

    resumen.focus();
    stage.scrollTop = 250;
    fireEvent.keyDown(resumen, { key: 'ArrowRight' });
    expect(historial).toHaveFocus();
    expect(historial).toHaveAttribute('aria-selected', 'true');
    expect(historial).toHaveAttribute('tabindex', '0');
    expect(resumen).toHaveAttribute('tabindex', '-1');
    expect(stage.scrollTop).toBe(0);
    expect(screen.getAllByRole('tabpanel')).toEqual([screen.getByRole('tabpanel', { name: 'Historial y documentos' })]);
    expect(screen.queryByRole('heading', { name: 'Ficha del cliente' })).not.toBeInTheDocument();

    fireEvent.keyDown(historial, { key: 'End' });
    expect(recomendaciones).toHaveFocus();
    fireEvent.keyDown(recomendaciones, { key: 'Home' });
    expect(resumen).toHaveFocus();
    fireEvent.keyDown(resumen, { key: 'ArrowLeft' });
    expect(recomendaciones).toHaveFocus();
    stage.scrollTop = 150;
    fireEvent.click(resumen);
    expect(stage.scrollTop).toBe(0);
    expect(resumen).toHaveAttribute('aria-selected', 'true');
  });

  it('muestra las recomendaciones en su pestaña y actualiza el distintivo de pendientes', async () => {
    const texto = 'Sellar la puerta del almacén';
    simularApi(documentosApi, estadoConServicios(), [
      { texto, veces: 1, ultimaFecha: '2026-11-02', cumplida: false, fechaCumplimiento: null, marcadoPor: null },
    ]);
    montar();

    const pestana = await screen.findByRole('tab', { name: 'Recomendaciones' });
    await waitFor(() => expect(pestana).toHaveAccessibleDescription('1 pendiente'));
    expect(within(pestana).getByText('1')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Recomendaciones y cumplimiento' })).not.toBeInTheDocument();

    fireEvent.click(pestana);
    const panel = within(screen.getByRole('tabpanel', { name: 'Recomendaciones' }));
    expect(panel.getByRole('heading', { name: 'Recomendaciones y cumplimiento' })).toBeVisible();
    const marcar = panel.getByRole('button', { name: 'Marcar como cumplida' });
    expect(marcar).toHaveAccessibleDescription(texto);
    fireEvent.click(marcar);
    expect(await panel.findByRole('button', { name: 'Reabrir' })).toBeVisible();
    expect(pestana).not.toHaveAttribute('aria-describedby');
    expect(within(pestana).queryByText('1')).not.toBeInTheDocument();
  });

  it('la numeración correlativa sale de los documentos del cliente', async () => {
    simularApi();
    montar();

    const numeracion = await screen.findByLabelText('Numeración correlativa');
    await waitFor(() => expect(numeracion).toHaveTextContent('INFORME-DEMO-004-2026'));
    expect(numeracion).toHaveTextContent('REPORTE-DEMO-007-2026');
    expect(urls().find((u) => u.pathname === '/api/documentos')?.searchParams.get('clienteId')).toBe(CLIENTE_ID);
  });

  it('muestra los teléfonos y correos adicionales junto a los principales en la ficha', async () => {
    const estado = estadoConServicios();
    estado.clientes[0].camposExtra = {
      anticipacionAlertaDias: 45,
      telefonosAdicionales: [' 987 654 321 ', '', '954 227 118'],
      correosAdicionales: ['servicio@kappa.pe', ' ', 'ventas@kappa.pe'],
    };
    simularApi(documentosApi, estado);
    montar();

    const contacto = (await screen.findByText('Contacto principal')).parentElement!;
    expect(within(contacto).getAllByRole('link').map((enlace) => enlace.getAttribute('href'))).toEqual([
      'tel:959214380',
      'mailto:rquiroz@kappa.pe',
      'tel:987654321',
      'tel:954227118',
      'mailto:servicio@kappa.pe',
      'mailto:ventas@kappa.pe',
    ]);
  });

  it.each([
    { hayReporteAnterior: true, esperado: 'REPORTE-DEMO-007-2026' },
    { hayReporteAnterior: false, esperado: 'Sin emitir' },
  ])('excluye el último reporte anulado y muestra $esperado', async ({ hayReporteAnterior, esperado }) => {
    const [informe, reporte] = documentosApi;
    const reporteAnulado = {
      ...reporte,
      id: 'd4',
      codigo: 'REPORTE-DEMO-008-2026',
      numeroCorrelativo: 8,
      estado: 'ANULADO',
      fecha: '2026-11-21',
    };
    simularApi([informe, reporteAnulado, ...(hayReporteAnterior ? [{ ...reporte, estado: 'APROBADO' }] : [])]);
    montar();

    const numeracion = await screen.findByLabelText('Numeración correlativa');
    await within(numeracion).findByText(informe.codigo);
    expect(within(numeracion).getByText('Último reporte').parentElement).toHaveTextContent(esperado);
    expect(numeracion).not.toHaveTextContent(reporteAnulado.codigo);
  });

  it('la carpeta de PDF ordena los documentos como CLIENTE / PROYECTO / SERVICIO / AÑO y permite descargarlos', async () => {
    simularApi();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:demo'), revokeObjectURL: vi.fn() }));
    montar();

    fireEvent.click(await screen.findByRole('tab', { name: 'Historial y documentos' }));
    await screen.findByRole('button', { name: 'Carpeta de PDF (2)' });
    const tabla = screen.getByRole('table', { name: 'Carpeta de PDF' });
    const rutas = within(tabla).getAllByRole('row').slice(1).map((fila) => within(fila).getAllByRole('cell')[0].textContent);
    expect(rutas).toEqual(['DEMO / PLANTA_NORTE / DRT / 2026', 'DEMO / PLANTA_NORTE / DSF / 2025']);
    // 0.4: la carpeta usa la tabla común, con buscador.
    fireEvent.change(within(tabla.closest('.dt') as HTMLElement).getByRole('searchbox', { name: 'Buscar en la tabla' }), { target: { value: 'DSF' } });
    expect(within(tabla).queryByText('INFORME-DEMO-004-2026.pdf')).toBeNull();
    fireEvent.change(within(tabla.closest('.dt') as HTMLElement).getByRole('searchbox', { name: 'Buscar en la tabla' }), { target: { value: '' } });
    expect(screen.getByText('INFORME-DEMO-004-2026.pdf')).toBeInTheDocument();
    expect(screen.getByText('CERTIFICADO-009-2025.pdf')).toBeInTheDocument();
    expect(screen.queryByText('REPORTE-DEMO-007-2026.pdf')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Descargar INFORME-DEMO-004-2026.pdf' }));
    await waitFor(() => expect(urls().some((u) => u.pathname === '/api/documentos/d1/pdf')).toBe(true));
  });

  it('el historial es acumulativo: muestra servicios de años anteriores, se ordena por fecha o servicio y se pagina', async () => {
    simularApi();
    montar();

    fireEvent.click(await screen.findByRole('tab', { name: 'Historial y documentos' }));
    await screen.findByRole('button', { name: 'Historial de servicios (21)' });
    const historial = (await screen.findByRole('list', { name: 'Historial de servicios' })) as HTMLElement;
    const filas = within(historial).getAllByRole('listitem');
    expect(filas).toHaveLength(2);
    expect(filas[0]).toHaveTextContent('PLANTA_NORTE');
    expect(filas[0]).toHaveTextContent('DRT');
    expect(filas[0]).toHaveTextContent('Técnico Demo');
    expect(filas[0]).toHaveTextContent('INFORME-DEMO-004-2026');
    expect(filas[1]).toHaveTextContent('2019');
    expect(screen.getByText('Servicios 1 a 20 de 21')).toBeInTheDocument();

    const historialUrls = () => urls().filter((u) => u.pathname === `/api/estadisticas/clientes/${CLIENTE_ID}/historial`);
    expect(historialUrls()[0].searchParams.get('orden')).toBe('fecha');

    fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'servicio' } });
    await waitFor(() => expect(historialUrls().at(-1)?.searchParams.get('orden')).toBe('servicio'));

    // Mientras llega la página reordenada no se puede avanzar.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await waitFor(() => expect(historialUrls().at(-1)?.searchParams.get('offset')).toBe('20'));
    expect(await screen.findByText('Servicios 21 a 21 de 21')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Tipo de servicio'), { target: { value: 'DSF' } });
    await waitFor(() => {
      const ultima = historialUrls().at(-1)!;
      expect(ultima.searchParams.get('tipoServicio')).toBe('DSF');
      // Al cambiar el filtro vuelve a la primera página.
      expect(ultima.searchParams.get('offset')).toBe('0');
    });
  });

  it('el programa de control de roedores muestra las estaciones en rojo de las alertas del panel', async () => {
    simularApi();
    montar();

    const programa = await screen.findByRole('button', { name: 'Programa de control de roedores' });
    const panel = programa.closest('.fold-panel') as HTMLElement;
    await waitFor(() => expect(within(panel).getByText('PLANTA_NORTE · Plano general · E-03')).toBeInTheDocument());
  });
});
