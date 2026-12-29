import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DocumentoDetailPage } from './DocumentoDetailPage';
import { useSesion } from '../../../shared/api/sesion';
import { detalleApi, ID_DOC, json, llamadasApi, simularApiDocumentos } from '../pruebas/api-documentos-simulada';
import { esperarToast, limpiarToasts } from '../../../shared/lib/toast-pruebas';

beforeEach(() => limpiarToasts());

const fetchMock = vi.fn();
const onVolver = vi.fn();
const guardar = vi.fn();

function montar(rol: 'ADMINISTRADOR' | 'SUPERVISOR' = 'SUPERVISOR') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <DocumentoDetailPage id={ID_DOC} rol={rol} onVolver={onVolver} guardarArchivo={guardar} />
    </QueryClientProvider>,
  );
}

const aprobado = (pdf = {}) => detalleApi({ estado: 'APROBADO' }, pdf);

describe('DocumentoDetailPage', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    onVolver.mockReset();
    guardar.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('muestra el detalle y el historial de transiciones', async () => {
    simularApiDocumentos(fetchMock);
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando documento…');
    expect((await screen.findAllByText('INFORME-KAPPA-014-2026'))[0]).toBeInTheDocument();
    expect(screen.getByText(/Kappa Renovación S\.A\. · Planta Chilca/)).toBeInTheDocument();
    const historial = screen.getByRole('list', { name: 'Historial de estados' });
    const items = within(historial).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Borrador');
    expect(items[0]).toHaveTextContent('TEC.UNO');
    expect(items[0]).toHaveTextContent('Técnico Operador');
    expect(items[1]).toHaveTextContent('Cerrado → En revisión');
    expect(items[1]).toHaveTextContent('Listo para revisión');
    // Fecha y hora de Lima.
    expect(items[1]).toHaveTextContent('24 nov 2026, 13:30');
  });

  it('un documento en revisión aún no tiene número: el encabezado lo dice (spec §2)', async () => {
    simularApiDocumentos(fetchMock, { detalle: detalleApi({ codigo: null, numeroCorrelativo: null }) });
    montar();

    expect((await screen.findAllByText('Sin número (se asigna al aprobar)'))[0]).toBeInTheDocument();
    expect(screen.queryByText(/null/)).not.toBeInTheDocument();
  });

  it('deja un lugar en la barra de acciones para acciones adicionales', async () => {
    simularApiDocumentos(fetchMock);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DocumentoDetailPage id={ID_DOC} rol="SUPERVISOR" onVolver={onVolver} guardarArchivo={guardar} accionesExtra={<button type="button">Acción extra</button>} />
      </QueryClientProvider>,
    );
    const barra = await screen.findByRole('region', { name: 'Acciones del documento' });
    const cabecera = barra.closest('.ticket-header-wrap');
    // Las pestañas van con el panel que controlan, no entre las acciones.
    expect(cabecera).not.toContainElement(screen.getByRole('tablist', { name: 'Vistas del informe' }));
    expect(within(barra).getByRole('button', { name: 'Acción extra' })).toBeInTheDocument();
    expect(within(barra).getByText('En revisión')).toBeInTheDocument();
    expect(within(barra).getByRole('button', { name: 'Aprobar documento' })).toBeEnabled();
    fireEvent.click(within(barra).getByRole('button', { name: 'Observar documento' }));
    const dialogo = screen.getByRole('dialog', { name: 'Observar y devolver al técnico' });
    expect(cabecera).not.toContainElement(dialogo);
    expect(dialogo.closest('.documento-page__body')).toContainElement(screen.getByRole('heading', { name: 'Datos del documento' }));
  });

  it('anula un reporte observado y crea otro para la sede y la visita del reporte anulado', async () => {
    const origenReporte = { proyectoId: 'proyecto', visitaId: 'visita', incluirAura: false };
    simularApiDocumentos(fetchMock, { detalle: detalleApi({ tipo: 'REPORTE', estado: 'OBSERVADO', origenReporte }) });
    montar();
    const barra = await screen.findByRole('region', { name: 'Acciones del documento' });
    fireEvent.click(within(barra).getByRole('button', { name: 'Anular documento' }));
    const dialogo = screen.getByRole('dialog');
    expect(barra.closest('.ticket-header-wrap')).not.toContainElement(dialogo);
    const confirmar = within(dialogo).getByRole('button', { name: 'Confirmar anulación' });
    fireEvent.click(confirmar);
    expect(within(dialogo).getByText('Indique el motivo.')).toBeInTheDocument();
    fireEvent.change(within(dialogo).getByRole('textbox', { name: 'Motivo de la anulación' }), { target: { value: 'Datos incorrectos' } });
    fireEvent.click(confirmar);

    const crear = await screen.findByRole('button', { name: 'Crear uno nuevo' });
    expect(screen.queryByRole('button', { name: 'Anular documento' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Historial de estados' })).getByText('Datos incorrectos')).toBeInTheDocument();
    fetchMock.mockResolvedValueOnce(json(201, { id: 'nuevo', codigo: 'REPORTE-KAPPA-015-2026' }));
    fireEvent.click(crear);
    await esperarToast('Documento REPORTE-KAPPA-015-2026 creado.');
    const [, init] = llamadasApi(fetchMock, 'POST', '/reportes-roedores')[0];
    expect(JSON.parse(String(init.body))).toEqual(origenReporte);
  });

  it('un error de lectura ofrece reintentar', async () => {
    fetchMock.mockResolvedValueOnce(json(404, { message: 'Documento no encontrado' }));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('Documento no encontrado');

    simularApiDocumentos(fetchMock);
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect((await screen.findAllByText('INFORME-KAPPA-014-2026'))[0]).toBeInTheDocument();
  });

  describe('visor del PDF', () => {
    const crearUrl = vi.fn(() => 'blob:visor/1');
    const revocarUrl = vi.fn();
    const matchMediaOriginal = window.matchMedia;

    beforeEach(() => {
      crearUrl.mockClear();
      revocarUrl.mockClear();
      Object.assign(URL, { createObjectURL: crearUrl, revokeObjectURL: revocarUrl });
    });
    afterEach(() => {
      window.matchMedia = matchMediaOriginal;
    });

    it('en el teléfono queda plegado: «Ver PDF» lo descarga con el token y lo muestra', async () => {
      simularApiDocumentos(fetchMock, { detalle: aprobado({ estado: 'GENERADO', generadoAt: '2026-11-25T10:00:00.000Z' }) });
      montar();

      const ver = await screen.findByRole('button', { name: 'Ver PDF' });
      expect(ver).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTitle(/Vista previa/)).toBeNull();
      expect(llamadasApi(fetchMock, 'GET', '/pdf')).toHaveLength(0);

      fireEvent.click(ver);
      const visor = await screen.findByTitle('Vista previa de INFORME-KAPPA-014-2026');
      expect(visor.getAttribute('src')).toMatch(/^blob:visor\/1/);
      const [, init] = llamadasApi(fetchMock, 'GET', '/pdf')[0];
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer jwt');
      const pestana = screen.getByRole('link', { name: 'Abrir en pestaña nueva' });
      expect(pestana).toHaveAttribute('href', 'blob:visor/1');
      expect(pestana).toHaveAttribute('target', '_blank');
      expect(screen.getByRole('button', { name: 'Ocultar PDF' })).toHaveAttribute('aria-expanded', 'true');
    });

    it('en pantalla ancha se muestra sin pedirlo y al salir de la página se libera', async () => {
      window.matchMedia = ((consulta: string) => ({ ...matchMediaOriginal(consulta), matches: true })) as typeof window.matchMedia;
      simularApiDocumentos(fetchMock, { detalle: aprobado({ estado: 'GENERADO', generadoAt: '2026-11-25T10:00:00.000Z' }) });
      const { unmount } = montar();

      expect(await screen.findByTitle('Vista previa de INFORME-KAPPA-014-2026')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Ver PDF' })).toBeNull();
      unmount();
      expect(revocarUrl).toHaveBeenCalledWith('blob:visor/1');
    });

    it('si no se puede cargar la vista previa lo dice sin bloquear la descarga', async () => {
      window.matchMedia = ((consulta: string) => ({ ...matchMediaOriginal(consulta), matches: true })) as typeof window.matchMedia;
      simularApiDocumentos(fetchMock, {
        detalle: aprobado({ estado: 'GENERADO' }),
        descarga: json(500, { message: 'boom' }),
      });
      montar();
      expect(await screen.findByText(/No se pudo cargar la vista previa/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
    });

    it('sin PDF generado no hay visor', async () => {
      simularApiDocumentos(fetchMock, { detalle: aprobado() });
      montar();
      await screen.findByText('Sin generar');
      expect(screen.queryByRole('button', { name: 'Ver PDF' })).toBeNull();
    });
  });

  it('volver a Documentos', async () => {
    simularApiDocumentos(fetchMock);
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Volver a Documentos' }));
    expect(onVolver).toHaveBeenCalled();
  });

  describe('aprobación', () => {
    it('aprobar llama a la transición con el motivo y refleja el nuevo estado', async () => {
      simularApiDocumentos(fetchMock);
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Aprobar documento' }));
      fireEvent.change(screen.getByLabelText('Motivo (opcional)'), { target: { value: 'Todo conforme' } });
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar aprobación' }));

      await esperarToast('Documento aprobado.');
      const [post] = llamadasApi(fetchMock, 'POST', '/transicion');
      expect(JSON.parse(post[1].body)).toEqual({ nuevoEstado: 'APROBADO', motivo: 'Todo conforme' });
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Aprobar documento' })).toBeNull());
      expect(screen.getByRole('button', { name: 'Generar PDF' })).toBeInTheDocument();
    });

    it('GAF-39: con fotos pendientes las muestra como pendientes y no ofrece aprobar', async () => {
      const evidencias = [
        { id: 'f1', tipo: 'PHOTO' as const, storageKey: 'k1', capturadaEn: '2026-11-30T14:05:00.000Z', estado: 'RECIBIDA' as const, recibidaEn: '2026-11-30T15:00:00.000Z' },
        { id: 'f2', tipo: 'PHOTO' as const, storageKey: 'k2', capturadaEn: '2026-11-30T14:06:00.000Z', estado: 'PENDIENTE' as const, recibidaEn: null },
      ];
      simularApiDocumentos(fetchMock, { detalle: detalleApi({ evidencias }) });
      montar();

      const lista = await screen.findByRole('list', { name: 'Fotos y firmas de la inspección' });
      const items = within(lista).getAllByRole('listitem');
      expect(items[0]).toHaveTextContent('Recibida');
      expect(items[1]).toHaveTextContent('Pendiente');
      expect(screen.getByText(/1 evidencia aún no llega al servidor/)).toBeInTheDocument();
      const aprobar = screen.getByRole('button', { name: 'Aprobar documento' });
      expect(aprobar).toBeDisabled();
      expect(aprobar).toHaveAccessibleDescription(/Falta 1 foto por llegar/);
      expect(screen.getByRole('button', { name: 'Observar documento' })).toBeEnabled();
    });

    it('GAF-39: con todas las evidencias recibidas se aprueba normalmente', async () => {
      const evidencias = [
        { id: 'f1', tipo: 'PHOTO' as const, storageKey: 'k1', capturadaEn: '2026-11-30T14:05:00.000Z', estado: 'RECIBIDA' as const, recibidaEn: '2026-11-30T15:00:00.000Z' },
      ];
      simularApiDocumentos(fetchMock, { detalle: detalleApi({ evidencias }) });
      montar();
      expect(await screen.findByRole('button', { name: 'Aprobar documento' })).toBeEnabled();
      expect(screen.queryByText(/aún no llega/)).toBeNull();
    });

    it('cancelar vuelve sin llamar al API', async () => {
      simularApiDocumentos(fetchMock);
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Aprobar documento' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(screen.getByRole('button', { name: 'Aprobar documento' })).toBeInTheDocument();
      expect(llamadasApi(fetchMock, 'POST', '/transicion')).toHaveLength(0);
    });

    it('si el API rechaza la transición muestra su mensaje', async () => {
      simularApiDocumentos(fetchMock, { transicion: json(400, { message: 'Transición no permitida: de CERRADO a APROBADO' }) });
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Aprobar documento' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar aprobación' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Transición no permitida: de CERRADO a APROBADO');
    });

    it('solo un documento en revisión se puede aprobar', async () => {
      simularApiDocumentos(fetchMock, { detalle: aprobado() });
      montar();
      (await screen.findAllByText('INFORME-KAPPA-014-2026'))[0];
      expect(screen.queryByRole('button', { name: 'Aprobar documento' })).toBeNull();
    });

    it('un borrador explica que el técnico aún no lo envía a revisión', async () => {
      simularApiDocumentos(fetchMock, { detalle: detalleApi({ estado: 'BORRADOR' }) });
      montar();
      expect(await screen.findByText(/todavía no lo ha enviado a revisión/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Aprobar documento' })).toBeNull();
    });
  });

  describe('estado del PDF', () => {
    it('antes de la aprobación explica que aún no se genera', async () => {
      simularApiDocumentos(fetchMock, { detalle: detalleApi({ estado: 'BORRADOR' }) });
      montar();
      const pdf = (await screen.findByRole('heading', { name: 'PDF del documento' })).closest('section') as HTMLElement;
      expect(within(pdf).getByText('Se genera cuando el documento está aprobado.')).toBeInTheDocument();
      expect(within(pdf).queryByRole('button')).toBeNull();
      expect(screen.queryByRole('tablist', { name: 'Vistas del informe' })).not.toBeInTheDocument();
    });

    // Spec §8.3: el Supervisor revisa el reporte de roedores (mapa, tabla de calor, gráficos) en su vista previa.
    describe.each([
      ['sin inspección vinculada', null],
      ['con la inspección de su visita (se muestra también el contenido)', 'f3333333-3333-4333-8333-333333333333'],
    ])('reporte de roedores %s', (_caso, inspeccionId) => {
      it.each(['ENVIADO_A_REVISION', 'OBSERVADO'] as const)('en %s ofrece la vista previa (borrador) y la muestra en el visor', async (estado) => {
        Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:borrador'), revokeObjectURL: vi.fn() });
        simularApiDocumentos(fetchMock, { detalle: detalleApi({ tipo: 'REPORTE', codigo: null, numeroCorrelativo: null, estado, inspeccionId }) });
        montar();
        const pdf = (await screen.findByRole('heading', { name: 'PDF del documento' })).closest('section') as HTMLElement;
        expect(within(pdf).queryByText('Se genera cuando el documento está aprobado.')).toBeNull();
        expect(screen.queryByRole('tablist', { name: 'Vistas del informe' })).not.toBeInTheDocument();
        fireEvent.click(within(pdf).getByRole('button', { name: 'Ver vista previa (borrador)' }));
        expect(await within(pdf).findByTitle('Vista previa (borrador) de Sin número (se asigna al aprobar)')).toBeInTheDocument();
        expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(1);
        // Nunca pasa por las rutas del PDF final.
        expect(llamadasApi(fetchMock, 'POST', `/${ID_DOC}/pdf`)).toHaveLength(0);
        expect(llamadasApi(fetchMock, 'GET', `/${ID_DOC}/pdf`)).toHaveLength(0);
      });
    });

    it.each([
      ['ENVIADO_A_REVISION', 'SUPERVISOR'],
      ['OBSERVADO', 'ADMINISTRADOR'],
    ] as const)('un informe en %s permite a %s pedir y ver el borrador PDF', async (estado, rol) => {
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:borrador'), revokeObjectURL: vi.fn() });
      simularApiDocumentos(fetchMock, { detalle: detalleApi({ estado }) });
      montar(rol);

      const vistaPdf = await screen.findByRole('tab', { name: 'Vista previa PDF (borrador)', selected: true });
      // Una sola pestaña recibe el tabulador; las flechas pasan a la otra y muestran su panel.
      fireEvent.keyDown(vistaPdf, { key: 'ArrowLeft' });
      const contenido = screen.getByRole('tab', { name: 'Contenido y edición', selected: true });
      expect(contenido).toHaveFocus();
      expect(vistaPdf).toHaveAttribute('tabindex', '-1');
      expect(screen.getByRole('tabpanel', { name: 'Contenido y edición' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Ver vista previa (borrador)' })).not.toBeInTheDocument();
      fireEvent.click(vistaPdf);
      expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(0);
      fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));

      expect(await screen.findByTitle('Vista previa (borrador) de INFORME-KAPPA-014-2026')).toBeVisible();
      expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(1);
      expect(llamadasApi(fetchMock, 'GET', `/${ID_DOC}/pdf`)).toHaveLength(0);
    });

    it('un reporte aprobado o anulado no ofrece la vista previa', async () => {
      simularApiDocumentos(fetchMock, { detalle: detalleApi({ tipo: 'REPORTE', estado: 'APROBADO' }) });
      montar();
      await screen.findByRole('heading', { name: 'PDF del documento' });
      expect(screen.queryByRole('button', { name: 'Ver vista previa (borrador)' })).toBeNull();
    });

    it('aprobado y sin PDF permite generarlo', async () => {
      simularApiDocumentos(fetchMock, { detalle: aprobado() });
      montar();
      const pdf = (await screen.findByRole('heading', { name: 'PDF del documento' })).closest('section') as HTMLElement;
      expect(within(pdf).getByText('Sin generar')).toBeInTheDocument();
      fireEvent.click(within(screen.getByRole('region', { name: 'Acciones del documento' })).getByRole('button', { name: 'Generar PDF' }));
      expect(await within(pdf).findByText('Pendiente')).toBeInTheDocument();
      expect(llamadasApi(fetchMock, 'POST', '/pdf')).toHaveLength(1);
    });

    it.each([
      ['PENDIENTE', 'Pendiente'],
      ['GENERANDO', 'Generando'],
    ] as const)('%s no ofrece acciones y avisa que se está preparando', async (estado, etiqueta) => {
      simularApiDocumentos(fetchMock, { detalle: aprobado({ estado }) });
      montar();
      const pdf = (await screen.findByRole('heading', { name: 'PDF del documento' })).closest('section') as HTMLElement;
      expect(within(pdf).getByText(etiqueta)).toBeInTheDocument();
      expect(within(pdf).getByText(/se está preparando/)).toBeInTheDocument();
      expect(within(screen.getByRole('region', { name: 'Acciones del documento' })).queryByRole('button', { name: 'Generar PDF' })).toBeNull();
    });

    it('GENERADO permite descargar el PDF', async () => {
      simularApiDocumentos(fetchMock, { detalle: aprobado({ estado: 'GENERADO', generadoAt: '2026-11-24T20:00:00.000Z' }) });
      montar();
      const pdf = (await screen.findByRole('heading', { name: 'PDF del documento' })).closest('section') as HTMLElement;
      expect(within(pdf).getByText('Generado')).toBeInTheDocument();
      const barra = screen.getByRole('region', { name: 'Acciones del documento' });
      const descargar = within(barra).getByRole('button', { name: 'Descargar PDF' });
      expect(barra.closest('.ticket-header-wrap')).toContainElement(descargar);
      expect(within(pdf).queryByRole('button', { name: 'Descargar PDF' })).toBeNull();
      fireEvent.click(descargar);
      await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
      // Por forma y no con instanceof: jsdom y Node tienen su propio Blob según la versión.
      expect(Object.prototype.toString.call(guardar.mock.calls[0][0])).toBe('[object Blob]');
      expect(guardar.mock.calls[0][1]).toBe('INFORME-KAPPA-014-2026.pdf');
    });

    it('si la descarga responde 409 muestra el motivo', async () => {
      simularApiDocumentos(fetchMock, {
        detalle: aprobado({ estado: 'GENERADO', generadoAt: '2026-11-24T20:00:00.000Z' }),
        descarga: json(409, { message: 'El PDF todavía no está generado' }),
      });
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Descargar PDF' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('El PDF todavía no está generado');
      expect(guardar).not.toHaveBeenCalled();
    });

    it('ERROR muestra el motivo y permite reintentar con Generar PDF', async () => {
      simularApiDocumentos(fetchMock, { detalle: aprobado({ estado: 'ERROR', error: 'No se pudo guardar en el almacén' }) });
      montar();
      const pdf = (await screen.findByRole('heading', { name: 'PDF del documento' })).closest('section') as HTMLElement;
      expect(within(pdf).getByText('Con error')).toBeInTheDocument();
      expect(within(pdf).getByText('No se pudo guardar en el almacén')).toBeInTheDocument();
      fireEvent.click(within(screen.getByRole('region', { name: 'Acciones del documento' })).getByRole('button', { name: 'Generar PDF' }));
      await waitFor(() => expect(llamadasApi(fetchMock, 'POST', '/pdf')).toHaveLength(1));
    });

    it('un rechazo al pedir el PDF muestra el mensaje del API', async () => {
      simularApiDocumentos(fetchMock, { detalle: aprobado(), pdf: json(503, {}) });
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Generar PDF' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('El servidor no pudo completar la operación.');
    });

    it('sin permiso de gestión no ofrece generar ni descargar', async () => {
      simularApiDocumentos(fetchMock, { detalle: aprobado({ estado: 'GENERADO' }) });
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <DocumentoDetailPage id={ID_DOC} rol={'TECNICO_OPERADOR' as never} onVolver={onVolver} guardarArchivo={guardar} />
        </QueryClientProvider>,
      );
      await screen.findByText('Generado');
      expect(screen.queryByRole('button', { name: 'Descargar PDF' })).toBeNull();
    });
  });

  describe('observar (GAF-48)', () => {
    const MOTIVO = 'Falta la foto de la estación 12';

    async function abrirDialogo() {
      fireEvent.click(await screen.findByRole('button', { name: 'Observar documento' }));
      return screen.getByRole('dialog', { name: 'Observar y devolver al técnico' });
    }

    it('exige un motivo: con uno muy corto avisa y no llama al API', async () => {
      simularApiDocumentos(fetchMock);
      montar();
      const dialogo = await abrirDialogo();
      fireEvent.change(within(dialogo).getByLabelText('Motivo de la observación'), { target: { value: ' corto ' } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar observación' }));

      expect(within(dialogo).getByText('Indique un motivo de al menos 10 caracteres.')).toBeInTheDocument();
      expect(llamadasApi(fetchMock, 'POST', '/transicion')).toHaveLength(0);
    });

    it('con motivo observa, avisa que vuelve al técnico y muestra la observación', async () => {
      simularApiDocumentos(fetchMock);
      montar();
      const dialogo = await abrirDialogo();
      fireEvent.change(within(dialogo).getByLabelText('Motivo de la observación'), { target: { value: `  ${MOTIVO}  ` } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar observación' }));

      await esperarToast('Documento observado: se devolvió al técnico para que lo corrija.');
      const [post] = llamadasApi(fetchMock, 'POST', '/transicion');
      expect(JSON.parse(post[1].body)).toEqual({ nuevoEstado: 'OBSERVADO', motivo: MOTIVO });
      const observacion = (await screen.findByRole('heading', { name: 'Última observación' })).closest('section') as HTMLElement;
      expect(within(observacion).getByText(MOTIVO)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Aprobar documento' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Observar documento' })).toBeNull();
    });

    it('el error del servidor sobre el motivo se muestra en el campo', async () => {
      simularApiDocumentos(fetchMock, {
        transicion: json(400, {
          message: 'Validation failed',
          errors: [{ path: 'motivo', message: 'El motivo es obligatorio para observar el documento (mínimo 10 caracteres)' }],
        }),
      });
      montar();
      const dialogo = await abrirDialogo();
      fireEvent.change(within(dialogo).getByLabelText('Motivo de la observación'), { target: { value: MOTIVO } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar observación' }));

      expect(await within(dialogo).findByText(/El motivo es obligatorio para observar el documento/)).toBeInTheDocument();
    });

    it('otro error del servidor (409) se muestra como alerta', async () => {
      simularApiDocumentos(fetchMock, { transicion: json(409, { message: 'La inspección no está cerrada: no se puede devolver al técnico' }) });
      montar();
      const dialogo = await abrirDialogo();
      fireEvent.change(within(dialogo).getByLabelText('Motivo de la observación'), { target: { value: MOTIVO } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar observación' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('La inspección no está cerrada: no se puede devolver al técnico');
    });

    it('cancelar cierra el diálogo sin llamar al API', async () => {
      simularApiDocumentos(fetchMock);
      montar();
      const dialogo = await abrirDialogo();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Volver' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(llamadasApi(fetchMock, 'POST', '/transicion')).toHaveLength(0);
    });

    it('un documento observado muestra la última observación con autor y explica que espera al técnico o al Supervisor', async () => {
      const base = detalleApi();
      simularApiDocumentos(fetchMock, {
        detalle: {
          ...base,
          estado: 'OBSERVADO',
          codigo: null,
          numeroCorrelativo: null,
          transiciones: [
            ...base.transiciones,
            { estadoAnterior: 'ENVIADO_A_REVISION', estadoNuevo: 'OBSERVADO', actorId: null, actorUsuario: 'SUP.UNO', actorRol: 'SUPERVISOR', motivo: 'Primera observación', fecha: '2026-11-25T10:00:00.000Z' },
            { estadoAnterior: 'OBSERVADO', estadoNuevo: 'ENVIADO_A_REVISION', actorId: null, actorUsuario: 'TEC.UNO', actorRol: 'TECNICO_OPERADOR', motivo: null, fecha: '2026-11-25T12:00:00.000Z' },
            { estadoAnterior: 'ENVIADO_A_REVISION', estadoNuevo: 'OBSERVADO', actorId: null, actorUsuario: 'SUP.DOS', actorRol: 'SUPERVISOR', motivo: MOTIVO, fecha: '2026-11-26T10:00:00.000Z' },
          ],
        },
      });
      montar();
      const observacion = (await screen.findByRole('heading', { name: 'Última observación' })).closest('section') as HTMLElement;
      expect(within(observacion).getByText(MOTIVO)).toBeInTheDocument();
      expect(within(observacion).getByText(/SUP\.DOS · Supervisor/)).toBeInTheDocument();
      expect(within(observacion).queryByText('Primera observación')).toBeNull();
      expect(screen.getByText(/Se devolvió al técnico/)).toBeInTheDocument();
      // Sin número todavía: es la primera aprobación, no una reaprobación.
      expect(screen.queryByRole('button', { name: 'Volver a aprobar' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Aprobar documento' })).toBeEnabled();
      expect(screen.getByText(/recibirá su número/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Aprobar documento' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar aprobación' }));
      await esperarToast('Documento aprobado.');
      const [aprobacion] = llamadasApi(fetchMock, 'POST', '/transicion');
      expect(JSON.parse(aprobacion[1].body)).toEqual({ nuevoEstado: 'APROBADO' });
    });

    it('un reporte observado no ofrece aprobar', async () => {
      simularApiDocumentos(fetchMock, { detalle: detalleApi({ tipo: 'REPORTE', estado: 'OBSERVADO', codigo: null, numeroCorrelativo: null }) });
      montar();
      expect(await screen.findByRole('button', { name: 'Anular documento' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /aprobar/i })).toBeNull();
    });

    it('sin permiso de gestión no ofrece observar', async () => {
      simularApiDocumentos(fetchMock);
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <DocumentoDetailPage id={ID_DOC} rol={'TECNICO_OPERADOR' as never} onVolver={onVolver} guardarArchivo={guardar} />
        </QueryClientProvider>,
      );
      (await screen.findAllByText('INFORME-KAPPA-014-2026'))[0];
      expect(screen.queryByRole('button', { name: 'Observar documento' })).toBeNull();
    });
  });

  describe('marcar como enviado al cliente (GAF-52)', () => {
    const conPdf = () => aprobado({ estado: 'GENERADO', generadoAt: '2026-11-24T20:00:00.000Z' });

    it('un aprobado con PDF generado se marca como enviado tras confirmar', async () => {
      simularApiDocumentos(fetchMock, { detalle: conPdf() });
      montar('ADMINISTRADOR');
      fireEvent.click(await screen.findByRole('button', { name: 'Marcar como enviado' }));
      const dialogo = screen.getByRole('dialog', { name: 'Marcar como enviado al cliente' });
      expect(within(dialogo).getByText(/INFORME-KAPPA-014-2026/)).toBeInTheDocument();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar envío' }));

      await esperarToast('Documento marcado como enviado al cliente.');
      const [post] = llamadasApi(fetchMock, 'POST', '/transicion');
      expect(JSON.parse(post[1].body)).toEqual({ nuevoEstado: 'ENVIADO' });
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Marcar como enviado' })).toBeNull());
      // El PDF sigue disponible después del envío.
      expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument();
    });

    it('volver cierra la confirmación sin llamar al API', async () => {
      simularApiDocumentos(fetchMock, { detalle: conPdf() });
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Marcar como enviado' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Volver' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(llamadasApi(fetchMock, 'POST', '/transicion')).toHaveLength(0);
    });

    it('si el API rechaza el envío muestra su mensaje', async () => {
      simularApiDocumentos(fetchMock, { detalle: conPdf(), transicion: json(400, { message: 'No se puede pasar de ENVIADO a ENVIADO' }) });
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Marcar como enviado' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar envío' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('No se puede pasar de ENVIADO a ENVIADO');
    });

    it.each([
      ['sin PDF generado', aprobado()],
      ['con el PDF en error', aprobado({ estado: 'ERROR', error: 'falla' })],
      ['en revisión', detalleApi()],
    ])('no se ofrece %s', async (_caso, detalle) => {
      simularApiDocumentos(fetchMock, { detalle });
      montar();
      (await screen.findAllByText('INFORME-KAPPA-014-2026'))[0];
      expect(screen.queryByRole('button', { name: 'Marcar como enviado' })).toBeNull();
    });

    it('sin permiso de gestión no se ofrece', async () => {
      simularApiDocumentos(fetchMock, { detalle: conPdf() });
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <DocumentoDetailPage id={ID_DOC} rol={'TECNICO_OPERADOR' as never} onVolver={onVolver} guardarArchivo={guardar} />
        </QueryClientProvider>,
      );
      await screen.findByText('Generado');
      expect(screen.queryByRole('button', { name: 'Marcar como enviado' })).toBeNull();
    });
  });

  describe('reabrir para modificar (GAF-51)', () => {
    const MOTIVO = 'El cliente reporta un error en el lote del cebo';
    const conPdf = () => aprobado({ estado: 'GENERADO', generadoAt: '2026-11-24T20:00:00.000Z', version: 1 });

    async function abrirDialogo() {
      fireEvent.click(await screen.findByRole('button', { name: 'Reabrir para modificar' }));
      return screen.getByRole('dialog', { name: 'Reabrir el documento aprobado' });
    }

    it('solo el Administrador ve la acción; el Supervisor no', async () => {
      simularApiDocumentos(fetchMock, { detalle: conPdf() });
      montar('SUPERVISOR');
      expect(await screen.findByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reabrir para modificar' })).toBeNull();
      cleanup();

      simularApiDocumentos(fetchMock, { detalle: conPdf() });
      montar('ADMINISTRADOR');
      expect(await screen.findByRole('button', { name: 'Reabrir para modificar' })).toBeInTheDocument();
    });

    it('no se ofrece en un documento en revisión ni mientras el PDF se genera', async () => {
      simularApiDocumentos(fetchMock, { detalle: aprobado({ estado: 'GENERANDO' }) });
      montar('ADMINISTRADOR');
      expect(await screen.findByText(/El PDF se está preparando/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reabrir para modificar' })).toBeNull();
      cleanup();

      simularApiDocumentos(fetchMock);
      montar('ADMINISTRADOR');
      expect(await screen.findByRole('button', { name: 'Aprobar documento' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reabrir para modificar' })).toBeNull();
    });

    async function elegirMotivo(dialogo: HTMLElement, motivo = 'Solicitud del cliente') {
      const lista = within(dialogo).getByLabelText('Motivo de la modificación');
      await within(lista).findByRole('option', { name: motivo });
      fireEvent.change(lista, { target: { value: motivo } });
    }

    it('spec §7.7: exige elegir un motivo del catálogo de motivos de modificación; sin elegirlo avisa y no llama al API', async () => {
      simularApiDocumentos(fetchMock, { detalle: conPdf() });
      montar('ADMINISTRADOR');
      const dialogo = await abrirDialogo();
      await within(within(dialogo).getByLabelText('Motivo de la modificación')).findByRole('option', { name: 'Solicitud del cliente' });
      fireEvent.change(within(dialogo).getByLabelText('Detalle (opcional)'), { target: { value: MOTIVO } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar reapertura' }));

      expect(within(dialogo).getByText('Elija un motivo del catálogo.')).toBeInTheDocument();
      expect(llamadasApi(fetchMock, 'POST', '/reabrir')).toHaveLength(0);
    });

    it('si el catálogo de motivos está vacío lo dice y no deja confirmar', async () => {
      simularApiDocumentos(fetchMock, { detalle: conPdf(), motivosModificacion: [] });
      montar('ADMINISTRADOR');
      const dialogo = await abrirDialogo();
      expect(await within(dialogo).findByText(/No hay motivos de modificación en el catálogo/)).toBeInTheDocument();
      expect(within(dialogo).getByRole('button', { name: 'Confirmar reapertura' })).toBeDisabled();
    });

    it('con motivo del catálogo y detalle reabre: avisa, queda Observado y lista el PDF anterior', async () => {
      simularApiDocumentos(fetchMock, { detalle: conPdf() });
      montar('ADMINISTRADOR');
      const dialogo = await abrirDialogo();
      await elegirMotivo(dialogo);
      fireEvent.change(within(dialogo).getByLabelText('Detalle (opcional)'), { target: { value: `  ${MOTIVO}  ` } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar reapertura' }));

      await esperarToast(/Documento reabierto para modificar/);
      const [post] = llamadasApi(fetchMock, 'POST', '/reabrir');
      expect(JSON.parse(post[1].body)).toEqual({ motivoCatalogo: 'Solicitud del cliente', detalle: MOTIVO });
      const versiones = (await screen.findByRole('heading', { name: 'Versiones anteriores del PDF' })).closest('section') as HTMLElement;
      const items = within(versiones).getAllByRole('listitem');
      expect(items).toHaveLength(1);
      expect(items[0]).toHaveTextContent('Versión 1');
      expect(items[0]).toHaveTextContent(`Solicitud del cliente — ${MOTIVO}`);
      expect(items[0]).toHaveTextContent('ADM.UNO · Administrador');
      expect(items[0]).toHaveTextContent('aaaaaaaaaaaa');
      expect(screen.queryByRole('button', { name: 'Reabrir para modificar' })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Volver a aprobar' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar aprobación' }));
      await esperarToast('Documento aprobado.');
      const [aprobacion] = llamadasApi(fetchMock, 'POST', '/transicion');
      expect(JSON.parse(aprobacion[1].body)).toEqual({ nuevoEstado: 'APROBADO' });
      expect(screen.getByText('INFORME-KAPPA-014-2026')).toBeInTheDocument();
    });

    it('el Supervisor puede volver a aprobar un informe observado con correlativo aunque aún no tenga un PDF anterior', async () => {
      simularApiDocumentos(fetchMock, { detalle: detalleApi({ estado: 'OBSERVADO' }) });
      montar('SUPERVISOR');
      expect(await screen.findByRole('button', { name: 'Volver a aprobar' })).toBeEnabled();
      expect(screen.queryByText(/Volverá a Documentos en revisión/)).not.toBeInTheDocument();
    });

    it('el error del servidor sobre el motivo se muestra en el campo; otro error, como alerta', async () => {
      const rechazo = 'Elija un motivo del catálogo de motivos de modificación';
      simularApiDocumentos(fetchMock, { detalle: conPdf(), reabrir: json(400, { message: rechazo, errors: [{ path: 'motivoCatalogo', message: rechazo }] }) });
      montar('ADMINISTRADOR');
      let dialogo = await abrirDialogo();
      await elegirMotivo(dialogo);
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar reapertura' }));
      expect(await within(dialogo).findByText(rechazo)).toBeInTheDocument();
      cleanup();

      simularApiDocumentos(fetchMock, { detalle: conPdf(), reabrir: json(409, { message: 'El PDF del documento se está generando: espere a que termine para reabrirlo' }) });
      montar('ADMINISTRADOR');
      dialogo = await abrirDialogo();
      await elegirMotivo(dialogo);
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar reapertura' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('se está generando');
    });

    it('descarga una versión anterior del PDF con su número de versión en el nombre', async () => {
      const detalle = {
        ...detalleApi({ estado: 'OBSERVADO' }, { version: 2 }),
        versionesPdf: [
          {
            version: 1,
            sha256: 'b'.repeat(64),
            generadoAt: '2026-11-24T20:00:00.000Z',
            aprobadoPor: { usuario: 'SUP.UNO', rol: 'SUPERVISOR' },
            reemplazadoPor: { usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' },
            motivo: MOTIVO,
            reemplazadoAt: '2026-11-25T09:00:00.000Z',
          },
        ],
      };
      simularApiDocumentos(fetchMock, { detalle });
      montar('SUPERVISOR');
      fireEvent.click(await screen.findByRole('button', { name: 'Descargar versión 1' }));

      await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
      expect(guardar.mock.calls[0][1]).toBe('INFORME-KAPPA-014-2026-v1.pdf');
      expect(llamadasApi(fetchMock, 'GET', '/pdf/versiones/1')).toHaveLength(1);
    });
  });
});
