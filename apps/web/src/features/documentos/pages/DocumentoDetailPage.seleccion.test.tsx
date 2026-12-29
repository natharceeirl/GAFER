import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ContenidoInforme, EdicionSeleccionPdfInforme } from '@gafer/contracts';
import { useSesion } from '../../../shared/api/sesion';
import { detalleApi, ID_DOC, json } from '../pruebas/api-documentos-simulada';
import { DocumentoDetailPage } from './DocumentoDetailPage';
import { esperarToast, limpiarToasts } from '../../../shared/lib/toast-pruebas';

beforeEach(() => limpiarToasts());

const INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';
const inspeccionId = 'a1111111-1111-4111-8111-111111111111';
const foto = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const contenido: ContenidoInforme = {
  servicio: { tipo: 'DSS', fecha: '2026-12-18', horaInicio: null, horaFin: null, areas: 'Almacén', areaTotalM2: null, areaTratadaM2: null, areaSegunContrato: false },
  personal: [],
  insumos: [],
  equipos: [],
  metodos: [],
  detalleServicio: null,
  diagnostico: { estadoGeneral: null, nivelInfestacion: null, hallazgos: [], detalle: null },
  accionesCorrectivas: [],
  observaciones: [],
  recomendaciones: [],
  condicionesAmbientales: { temperatura: null, humedad: null, viento: null },
  conformidad: { contacto: null, cargo: null, responsableNoDisponible: null, motivo: null, observacionesCliente: null },
  drt: null,
  imagenes: [],
};

function seleccion(parcial: Partial<EdicionSeleccionPdfInforme> = {}): EdicionSeleccionPdfInforme {
  const disponibles = [1, 2, 3].map((n) => ({ id: foto(n), tipo: 'PHOTO' as const, etiqueta: `Foto ${n}`, capturadaEn: '2026-12-18T15:00:00.000Z', pendiente: false }));
  return {
    version: 4,
    editable: true,
    motivoNoEditable: null,
    incluirLicenciaSanitaria: true,
    anexos: [{ insumoId: INSUMO, producto: 'Cipermetrina', registroDigesa: 'D-1', disponibles: ['FICHA_TECNICA', 'HOJA_MSDS'], incluidos: ['FICHA_TECNICA', 'HOJA_MSDS'] }],
    fotos: { maximo: 20, personalizada: false, fotosSeleccionadas: [foto(1), foto(2), foto(3)], disponibles },
    cambios: [],
    ...parcial,
  };
}

const fetchMock = vi.fn();

function simular(datos: EdicionSeleccionPdfInforme, guardar: (cuerpo: unknown) => Response = () => json(200, datos)) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const ruta = new URL(url).pathname;
    if (ruta.endsWith('/alertas')) return json(200, { hoy: '2026-12-18', anticipacionCertificadoPorDefecto: 30, alertas: [] });
    if (ruta.endsWith('/seleccion-pdf') && init?.method === 'PUT') return guardar(JSON.parse(String(init.body)));
    if (ruta.endsWith('/seleccion-pdf')) return json(200, datos);
    if (ruta.endsWith('/contenido/edicion')) return json(404, { statusCode: 404, message: 'No' });
    if (ruta.endsWith('/contenido')) return json(200, contenido);
    if (ruta.includes('/evidencias/')) return new Response(new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), { status: 200 });
    return json(200, detalleApi({ inspeccionId, estado: datos.editable ? 'ENVIADO_A_REVISION' : 'APROBADO' }));
  });
}

function montar(rol: 'SUPERVISOR' | 'ADMINISTRADOR' = 'SUPERVISOR') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DocumentoDetailPage id={ID_DOC} rol={rol} onVolver={() => undefined} />
    </QueryClientProvider>,
  );
}

const llamadasPut = () => fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
async function seccion(): Promise<HTMLElement> {
  const s = (await screen.findByRole('heading', { name: 'Anexos y fotografías del PDF' })).closest('section') as HTMLElement;
  await waitFor(() => expect(within(s).queryByText('Cargando anexos y fotografías…')).not.toBeInTheDocument());
  return s;
}

describe('Anexos y fotografías del PDF del informe (Spec §4, §6.1, §9)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:foto', revokeObjectURL: () => undefined }));
    useSesion.setState({ token: 'jwt', usuario: null });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('resume lo que llevará el PDF: todos los anexos y las primeras fotografías por orden de captura', async () => {
    simular(seleccion());
    montar();
    const s = await seccion();
    expect(within(s).getByText('Cipermetrina: Ficha técnica, Hoja de seguridad (MSDS)')).toBeInTheDocument();
    expect(within(s).getByText('3 fotografías, por orden de captura (aún no se eligieron).')).toBeInTheDocument();
    expect(within(s).getByRole('button', { name: 'Elegir anexos y fotografías' })).toBeInTheDocument();
  });

  it('guarda los anexos y el orden de las fotografías con la versión leída', async () => {
    const guardada = seleccion({ version: 5, fotos: { ...seleccion().fotos, personalizada: true, fotosSeleccionadas: [foto(3), foto(1)] } });
    simular(seleccion(), () => json(200, guardada));
    montar();
    fireEvent.click(within(await seccion()).getByRole('button', { name: 'Elegir anexos y fotografías' }));
    const formulario = screen.getByRole('form', { name: 'Elegir anexos y fotografías del PDF' });
    fireEvent.click(within(formulario).getByRole('checkbox', { name: 'Ficha técnica de Cipermetrina' }));
    fireEvent.click(within(formulario).getByRole('button', { name: 'Quitar Foto 2 del PDF' }));
    fireEvent.click(within(formulario).getByRole('button', { name: 'Mover Foto 3 antes' }));
    const restablecer = within(formulario).getByRole('button', { name: 'Volver al orden de captura' });
    expect(restablecer).toHaveAttribute('title', 'Restablece el orden en que el técnico tomó las fotos.');
    expect(restablecer).toHaveAccessibleDescription('Restablece el orden en que el técnico tomó las fotos.');
    fireEvent.click(within(formulario).getByRole('button', { name: 'Guardar selección' }));

    await waitFor(() => expect(llamadasPut()).toHaveLength(1));
    expect(JSON.parse(String((llamadasPut()[0][1] as RequestInit).body))).toEqual({
      version: 4,
      anexos: [{ insumoId: INSUMO, incluidos: ['HOJA_MSDS'] }],
      fotosSeleccionadas: [foto(3), foto(1)],
    });
    await esperarToast('Selección guardada. El PDF la aplicará al aprobar el informe.');
    expect(within(await seccion()).getByText('2 fotografías elegidas en la revisión.')).toBeInTheDocument();
  });

  it('marca la licencia por defecto y conserva la exclusión al volver a editar', async () => {
    simular(seleccion(), () => json(200, seleccion({ version: 5, incluirLicenciaSanitaria: false })));
    montar();
    const s = within(await seccion());
    const nombre = 'Incluir licencia sanitaria de GAFER';
    fireEvent.click(s.getByRole('button', { name: 'Elegir anexos y fotografías' }));
    const licencia = s.getByRole('checkbox', { name: nombre });
    expect(licencia).toBeChecked();
    fireEvent.click(licencia);
    fireEvent.click(s.getByRole('button', { name: 'Guardar selección' }));

    await waitFor(() => expect(llamadasPut()).toHaveLength(1));
    expect(JSON.parse(String((llamadasPut()[0][1] as RequestInit).body))).toEqual({ version: 4, incluirLicenciaSanitaria: false });
    expect(await s.findByText('Excluida de la selección')).toBeInTheDocument();
    fireEvent.click(s.getByRole('button', { name: 'Elegir anexos y fotografías' }));
    expect(s.getByRole('checkbox', { name: nombre })).not.toBeChecked();
  });

  it('si otra persona guardó antes, lo explica y conserva lo elegido', async () => {
    const mensaje = 'Otra persona cambió los anexos o las fotografías del PDF mientras usted editaba. Recargue el informe y vuelva a elegir.';
    simular(seleccion(), () => json(409, { statusCode: 409, message: mensaje }));
    montar();
    fireEvent.click(within(await seccion()).getByRole('button', { name: 'Elegir anexos y fotografías' }));
    const formulario = screen.getByRole('form', { name: 'Elegir anexos y fotografías del PDF' });
    fireEvent.click(within(formulario).getByRole('button', { name: 'Quitar Foto 1 del PDF' }));
    fireEvent.click(within(formulario).getByRole('button', { name: 'Guardar selección' }));
    expect(await within(formulario).findByRole('alert')).toHaveTextContent(mensaje);
    expect(within(formulario).getByRole('button', { name: 'Agregar Foto 1 al PDF' })).toBeInTheDocument();
  });

  it('aprobado no ofrece elegir y muestra quién cambió qué', async () => {
    simular(seleccion({
      editable: false,
      motivoNoEditable: 'El informe está aprobado: para modificarlo, el Administrador debe reabrirlo',
      cambios: [{
        campo: 'fotosSeleccionadas', anterior: [{ id: foto(1), etiqueta: 'Foto 1' }], nuevo: [{ id: foto(3), etiqueta: 'Foto 3' }],
        actorUsuario: 'SUP.UNO', actorRol: 'SUPERVISOR', fecha: '2026-12-18T15:00:00.000Z', autorizadoPor: null,
      }],
    }));
    montar();
    const s = await seccion();
    expect(within(s).getByText('Fotografías del PDF')).toBeInTheDocument();
    expect(within(s).getByText('Foto 1 → Foto 3')).toBeInTheDocument();
    expect(within(s).getByText('El informe está aprobado: para modificarlo, el Administrador debe reabrirlo')).toBeInTheDocument();
    expect(within(s).queryByRole('button', { name: 'Elegir anexos y fotografías' })).not.toBeInTheDocument();
  });
});
