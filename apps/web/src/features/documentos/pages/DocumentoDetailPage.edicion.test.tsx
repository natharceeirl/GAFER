import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ContenidoInforme, EdicionContenidoInforme } from '@gafer/contracts';
import { useSesion } from '../../../shared/api/sesion';
import { useToasts } from '../../../shared/lib/toast';
import { detalleApi, ID_DOC, json } from '../pruebas/api-documentos-simulada';
import { DocumentoDetailPage } from './DocumentoDetailPage';
import { AvisoCambiosSinGuardar } from '../../../shared/ui/molecules/AvisoCambiosSinGuardar';
import { hayCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

const INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';
const inspeccionId = 'a1111111-1111-4111-8111-111111111111';

const contenido: ContenidoInforme = {
  servicio: { tipo: 'DSS', fecha: '2026-12-18', horaInicio: null, horaFin: null, areas: 'Almacén', areaTotalM2: null, areaTratadaM2: null, areaSegunContrato: false },
  personal: [{ nombre: 'María Paredes', cargo: 'Técnica' }],
  insumos: [{ nombre: 'Cipermetrina', principioActivo: null, registroDigesa: null, concentracion: '25 %', dosis: null, lote: 'L-1', vencimiento: '2027-01-31', cantidad: 1.5, unidad: 'L', zonas: 'Almacén' }],
  equipos: [],
  metodos: ['Aspersión'],
  detalleServicio: null,
  diagnostico: { estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo', hallazgos: [], detalle: null },
  accionesCorrectivas: [],
  observaciones: [],
  recomendaciones: [],
  condicionesAmbientales: { temperatura: '22', humedad: null, viento: null },
  conformidad: { contacto: null, cargo: null, responsableNoDisponible: null, motivo: null, observacionesCliente: null },
  drt: null,
  imagenes: [],
};

function edicion(parcial: Partial<EdicionContenidoInforme> = {}): EdicionContenidoInforme {
  return {
    version: 3,
    editable: true,
    motivoNoEditable: null,
    valores: {
      areas: 'Almacén',
      metodos: ['Aspersión'],
      condicionesAmbientales: { temperatura: '22', humedad: null, viento: null },
      diagnostico: { estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo', hallazgos: [], detalle: null },
      accionesCorrectivas: [],
      observaciones: [],
      recomendaciones: [],
      insumos: [{ insumoId: INSUMO, nombre: 'Cipermetrina', lote: 'L-1', vencimiento: '2027-01-31', cantidad: 1.5, unidad: 'L', concentracion: '25 %', dosis: null, zonas: 'Almacén' }],
      equipos: [],
      personal: [{ personalId: null, nombre: 'María Paredes', cargo: 'Técnica' }],
    },
    opciones: { insumos: [], equipos: [], personal: [] },
    correcciones: [],
    ...parcial,
  };
}

const fetchMock = vi.fn();

function simular(datos: EdicionContenidoInforme, guardar: (cuerpo: unknown) => Response = () => json(200, datos)) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const ruta = new URL(url).pathname;
    if (ruta.endsWith('/alertas')) return json(200, { hoy: '2026-12-18', anticipacionCertificadoPorDefecto: 30, alertas: [] });
    if (ruta.endsWith('/contenido/edicion')) return json(200, datos);
    if (ruta.endsWith('/contenido') && init?.method === 'PUT') return guardar(JSON.parse(String(init.body)));
    if (ruta.endsWith('/contenido')) return json(200, contenido);
    if (ruta.endsWith('/vista-previa') && init?.method === 'POST') return json(201, { solicitudId: 'b2222222-2222-4222-8222-222222222222' });
    if (ruta.includes('/vista-previa/')) return json(200, { estado: 'PENDIENTE', error: null });
    return json(200, detalleApi({ inspeccionId, estado: datos.editable ? 'ENVIADO_A_REVISION' : 'APROBADO' }));
  });
}

function montar(rol: 'SUPERVISOR' | 'ADMINISTRADOR' = 'SUPERVISOR', editarContenidoAlAbrir = false, onVolver: () => void = () => undefined) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DocumentoDetailPage id={ID_DOC} rol={rol} onVolver={onVolver} editarContenidoAlAbrir={editarContenidoAlAbrir} />
      <AvisoCambiosSinGuardar />
    </QueryClientProvider>,
  );
}

const llamadasPut = () => fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');

const aviso = () => screen.queryByRole('dialog', { name: 'Hay cambios sin guardar' });
const responder = (boton: 'Seguir editando' | 'Descartar cambios') => fireEvent.click(screen.getByRole('button', { name: boton }));

describe('Corrección del contenido del informe', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
    useToasts.setState({ toasts: [] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('H-012: muestra el cargo y la unidad con su nombre, no con su código', async () => {
    const base = edicion();
    const [insumo] = base.valores.insumos;
    simular(edicion({ valores: { ...base.valores, personal: [{ personalId: null, nombre: 'María Paredes', cargo: 'TECNICO_OPERADOR' }], insumos: [{ ...insumo, unidad: 'ML' }] } }));
    montar('SUPERVISOR', true);

    expect(await screen.findByText('María Paredes · Técnico Operador')).toBeVisible();
    expect(screen.getByLabelText(/^Cantidad \(ml\)/)).toBeVisible();
    expect(screen.queryByText(/TECNICO_OPERADOR/)).not.toBeInTheDocument();
  });

  it('al volver de la vista previa conserva el formulario y los cambios sin guardar', async () => {
    simular(edicion());
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar contenido' }));
    const formulario = screen.getByRole('form', { name: 'Corregir contenido del informe' });
    const areas = within(formulario).getByLabelText('Áreas atendidas');
    expect(screen.getByRole('tab', { name: 'Contenido y edición', selected: true })).toBeInTheDocument();
    fireEvent.change(areas, { target: { value: 'Cocina' } });

    fireEvent.click(screen.getByRole('tab', { name: 'Vista previa PDF (borrador)' }));
    expect(formulario).not.toBeVisible();
    expect(screen.getByRole('button', { name: 'Ver vista previa (borrador)' })).toBeVisible();

    fireEvent.click(screen.getByRole('tab', { name: 'Contenido y edición' }));
    expect(formulario).toBeVisible();
    expect(areas).toHaveValue('Cocina');
    expect(llamadasPut()).toHaveLength(0);
  });

  it('E1: al guardar una corrección, la vista previa ya abierta se pide de nuevo para mostrar el cambio', async () => {
    simular(edicion(), () => json(200, edicion({ version: 4 })));
    montar('ADMINISTRADOR');
    const pedidas = () => fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith('/vista-previa') && (init as RequestInit | undefined)?.method === 'POST');
    fireEvent.click(await screen.findByRole('tab', { name: 'Vista previa PDF (borrador)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ver vista previa (borrador)' }));
    await waitFor(() => expect(pedidas()).toHaveLength(1));

    fireEvent.click(screen.getByRole('tab', { name: 'Contenido y edición' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar contenido' }));
    const formulario = screen.getByRole('form', { name: 'Corregir contenido del informe' });
    fireEvent.change(within(formulario).getByLabelText('Lote'), { target: { value: 'L-2' } });
    fireEvent.click(within(formulario).getByRole('button', { name: 'Guardar correcciones' }));

    await waitFor(() => expect(pedidas()).toHaveLength(2));
  });

  it('guarda solo lo corregido con la versión leída y vuelve a la vista de lectura', async () => {
    const corregida = edicion({ version: 4 });
    simular(edicion(), () => json(200, corregida));
    montar('ADMINISTRADOR');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar contenido' }));
    const formulario = screen.getByRole('form', { name: 'Corregir contenido del informe' });
    expect(within(formulario).queryByLabelText('Confirme su contraseña de Supervisor')).not.toBeInTheDocument();
    fireEvent.change(within(formulario).getByLabelText('Lote'), { target: { value: 'L-2' } });
    fireEvent.change(within(formulario).getByLabelText('Observaciones'), { target: { value: 'Humedad elevada' } });
    fireEvent.click(within(formulario).getByRole('button', { name: 'Guardar correcciones' }));

    await waitFor(() => expect(llamadasPut()).toHaveLength(1));
    expect(JSON.parse(String((llamadasPut()[0][1] as RequestInit).body))).toEqual({
      version: 3,
      cambios: {
        observaciones: ['Humedad elevada'],
        insumos: [{ insumoId: INSUMO, lote: 'L-2', vencimiento: '2027-01-31', cantidad: 1.5, concentracion: '25 %', dosis: null, zonas: 'Almacén' }],
      },
    });
    const mensaje = 'Correcciones guardadas. El PDF las incluirá al aprobar el informe.';
    await waitFor(() => expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje })));
    // Un solo aviso: el toast; no se repite en la página.
    expect(screen.queryByText(mensaje)).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Corregir contenido del informe' })).not.toBeInTheDocument();
  });

  it('exige la contraseña al Supervisor y la envía con las correcciones', async () => {
    simular(edicion(), () => json(200, edicion({ version: 4 })));
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar contenido' }));
    const formulario = within(screen.getByRole('form', { name: 'Corregir contenido del informe' }));
    const clave = formulario.getByLabelText('Confirme su contraseña de Supervisor');
    const guardar = formulario.getByRole('button', { name: 'Guardar correcciones' });
    expect(clave).toHaveAttribute('type', 'password');
    expect(clave).toBeRequired();
    fireEvent.change(formulario.getByLabelText('Áreas atendidas'), { target: { value: 'Cocina' } });
    fireEvent.click(guardar);
    expect(clave).toHaveAccessibleDescription('Confirme su contraseña de Supervisor para guardar correcciones.');
    expect(llamadasPut()).toHaveLength(0);

    fireEvent.change(clave, { target: { value: ' clave de prueba ' } });
    fireEvent.click(guardar);
    await waitFor(() => expect(llamadasPut()).toHaveLength(1));
    expect(JSON.parse(String((llamadasPut()[0][1] as RequestInit).body))).toEqual({
      version: 3, cambios: { areas: 'Cocina' }, claveConfirmacion: ' clave de prueba ',
    });
  });

  it('spec §4: abierto desde el reporte de roedores de la visita, entra directo a editar el contenido', async () => {
    simular(edicion());
    montar('SUPERVISOR', true);
    expect(await screen.findByRole('form', { name: 'Corregir contenido del informe' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar contenido' })).toBeNull();
  });

  it('valida antes de enviar con las reglas del formulario de campo', async () => {
    simular(edicion());
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar contenido' }));
    const formulario = screen.getByRole('form', { name: 'Corregir contenido del informe' });
    fireEvent.change(within(formulario).getByLabelText('Temperatura (°C)'), { target: { value: '75' } });
    fireEvent.change(within(formulario).getByLabelText('Cantidad (L)'), { target: { value: '0' } });
    fireEvent.click(within(formulario).getByRole('button', { name: 'Guardar correcciones' }));
    expect(await within(formulario).findByText('La temperatura debe estar entre -20 y 60 °C')).toBeInTheDocument();
    expect(within(formulario).getByText('Ingrese una cantidad mayor a 0')).toBeInTheDocument();
    expect(llamadasPut()).toHaveLength(0);
  });

  it('si otra persona guardó antes, lo explica y conserva lo escrito', async () => {
    const mensaje = 'Otra persona guardó cambios en el contenido mientras usted editaba. Recargue el informe y vuelva a aplicar sus correcciones.';
    simular(edicion(), () => json(409, { statusCode: 409, message: mensaje }));
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar contenido' }));
    const formulario = screen.getByRole('form', { name: 'Corregir contenido del informe' });
    fireEvent.change(within(formulario).getByLabelText('Áreas atendidas'), { target: { value: 'Cocina' } });
    fireEvent.change(within(formulario).getByLabelText('Confirme su contraseña de Supervisor'), { target: { value: 'prueba' } });
    fireEvent.click(within(formulario).getByRole('button', { name: 'Guardar correcciones' }));
    expect(await within(formulario).findByRole('alert')).toHaveTextContent(mensaje);
    expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'error', mensaje }));
    expect(within(formulario).getByLabelText('Áreas atendidas')).toHaveValue('Cocina');
  });

  it('H-028: pregunta antes de volver a Documentos con correcciones sin guardar', async () => {
    simular(edicion());
    const onVolver = vi.fn();
    montar('ADMINISTRADOR', true, onVolver);
    const areas = await screen.findByLabelText('Áreas atendidas');
    fireEvent.change(areas, { target: { value: 'Cocina' } });
    expect(hayCambiosSinGuardar()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Volver a Documentos' }));
    expect(aviso()).toBeInTheDocument();
    responder('Seguir editando');
    expect(onVolver).not.toHaveBeenCalled();
    expect(areas).toHaveValue('Cocina');

    fireEvent.click(screen.getByRole('button', { name: 'Volver a Documentos' }));
    responder('Descartar cambios');
    expect(onVolver).toHaveBeenCalledOnce();
  });

  it('H-028: sin cambios, o después de guardar, vuelve sin preguntar', async () => {
    simular(edicion(), () => json(200, edicion({ version: 4 })));
    const onVolver = vi.fn();
    montar('ADMINISTRADOR', true, onVolver);
    const areas = await screen.findByLabelText('Áreas atendidas');
    fireEvent.click(screen.getByRole('button', { name: 'Volver a Documentos' }));
    expect(onVolver).toHaveBeenCalledTimes(1);

    fireEvent.change(areas, { target: { value: 'Cocina' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar correcciones' }));
    await waitFor(() => expect(areas).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Volver a Documentos' }));
    expect(aviso()).toBeNull();
    expect(onVolver).toHaveBeenCalledTimes(2);
  });

  it('H-028: aprobar con correcciones sin guardar también las perdería: pregunta antes', async () => {
    simular(edicion());
    montar('ADMINISTRADOR', true);
    const areas = await screen.findByLabelText('Áreas atendidas');
    fireEvent.change(areas, { target: { value: 'Cocina' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar documento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar aprobación' }));
    expect(aviso()).toHaveAccessibleDescription('Si aprueba el documento ahora se perderán las correcciones que no guardó.');
    responder('Seguir editando');
    expect(areas).toHaveValue('Cocina');
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH')).toBe(false);
  });

  it('H-028: el motivo de una observación a medio escribir cuenta como cambio sin guardar', async () => {
    simular(edicion());
    montar('ADMINISTRADOR');
    fireEvent.click(await screen.findByRole('button', { name: 'Observar documento' }));
    expect(hayCambiosSinGuardar()).toBe(false);
    fireEvent.change(screen.getByLabelText('Motivo de la observación'), { target: { value: 'Falta el lote' } });
    expect(hayCambiosSinGuardar()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(aviso()).toBeNull();
    expect(hayCambiosSinGuardar()).toBe(false);
  });

  it('cancelar descarta lo escrito sin guardar', async () => {
    simular(edicion());
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar contenido' }));
    fireEvent.change(screen.getByLabelText('Áreas atendidas'), { target: { value: 'Cocina' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('form', { name: 'Corregir contenido del informe' })).not.toBeInTheDocument();
    expect(llamadasPut()).toHaveLength(0);
  });

  it('sin permiso de edición no ofrece editar y muestra quién corrigió qué', async () => {
    simular(edicion({
      editable: false,
      motivoNoEditable: 'El informe está aprobado: para modificarlo, el Administrador debe reabrirlo',
      correcciones: [{
        campo: 'insumos[0].lote', anterior: 'L-1', nuevo: 'L-2', actorUsuario: 'SUP.UNO', actorRol: 'SUPERVISOR',
        fecha: '2026-12-18T15:00:00.000Z', autorizadoPor: { usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' },
      }],
    }));
    montar();
    const seccion = (await screen.findByRole('heading', { name: 'Correcciones del contenido' })).closest('section') as HTMLElement;
    expect(within(seccion).getByText('Insumo 1: lote')).toBeInTheDocument();
    expect(within(seccion).getByText('L-1 → L-2')).toBeInTheDocument();
    expect(within(seccion).getByText(/SUP\.UNO · SUPERVISOR/)).toBeInTheDocument();
    expect(within(seccion).getByText('Autorizado por ADM.UNO (ADMINISTRADOR)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar contenido' })).not.toBeInTheDocument();
  });
});
