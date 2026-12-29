import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Alerta, ContenidoInforme } from '@gafer/contracts';
import { useSesion } from '../../../shared/api/sesion';
import { ALERTA_CORRECCION } from '../../estadisticas/pruebas/api-estadisticas-simulada';
import { detalleApi, ID_DOC, json, llamadasApi } from '../pruebas/api-documentos-simulada';
import { DocumentoDetailPage } from './DocumentoDetailPage';

const contenido: ContenidoInforme = {
  servicio: {
    tipo: 'DRT', fecha: '2026-12-18', horaInicio: '09:00:00', horaFin: '10:30', areas: 'Almacén',
    areaTotalM2: 300, areaTratadaM2: 120, areaSegunContrato: false,
  },
  personal: [{ nombre: 'María Paredes', cargo: 'TECNICO_OPERADOR' }],
  insumos: [],
  equipos: [],
  metodos: ['Aspersión'],
  detalleServicio: null,
  diagnostico: { estadoGeneral: 'Bueno', nivelInfestacion: null, hallazgos: [], detalle: null },
  accionesCorrectivas: [],
  observaciones: ['Se revisó el área de carga'],
  recomendaciones: [],
  condicionesAmbientales: { temperatura: null, humedad: null, viento: null },
  conformidad: { contacto: null, cargo: null, responsableNoDisponible: null, motivo: null, observacionesCliente: null },
  drt: null,
  imagenes: [],
};

const fetchMock = vi.fn();
const inspeccionId = 'a1111111-1111-4111-8111-111111111111';
const foto = { id: 'foto', tipo: 'PHOTO', etiqueta: 'Foto 1', capturadaEn: null, pendiente: false } as const;
const metodosDialogo = ['showModal', 'close'] as const;
const dialogos = HTMLDialogElement.prototype;
const metodosOriginales = metodosDialogo.map((metodo) => Object.getOwnPropertyDescriptor(dialogos, metodo));

function simular(datos: ContenidoInforme, generado = false, alertas: Alerta[] = []) {
  fetchMock.mockImplementation(async (url: string) => {
    const ruta = new URL(url).pathname;
    if (ruta.endsWith('/alertas')) return json(200, { hoy: '2026-12-18', anticipacionCertificadoPorDefecto: 30, alertas });
    if (ruta.endsWith('/contenido')) return json(200, datos);
    if (ruta.endsWith('/archivo')) return new Response('imagen', { headers: { 'Content-Type': 'image/png' } });
    return json(200, detalleApi(
      { inspeccionId, estado: generado ? 'APROBADO' : 'ENVIADO_A_REVISION' },
      { estado: generado ? 'GENERADO' : null },
    ));
  });
}

function montar() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DocumentoDetailPage id={ID_DOC} rol="SUPERVISOR" onVolver={() => undefined} />
    </QueryClientProvider>,
  );
}

function simularUrlDeImagen() {
  const crear = vi.fn(() => 'blob:foto');
  const revocar = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = crear;
    static revokeObjectURL = revocar;
  });
  return revocar;
}

describe('Contenido del informe en el detalle', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
  });

  afterEach(() => {
    cleanup();
    metodosDialogo.forEach((metodo, i) => {
      const original = metodosOriginales[i];
      if (original) Object.defineProperty(dialogos, metodo, original);
      else Reflect.deleteProperty(dialogos, metodo);
    });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('muestra lo registrado y numera sin saltos al omitir los bloques vacíos', async () => {
    simular(contenido);
    montar();
    const region = await screen.findByRole('region', { name: 'Contenido del informe' });
    expect(await screen.findByText('María Paredes · Técnico Operador')).toBeInTheDocument();
    expect(screen.getByText('Almacén')).toBeInTheDocument();
    expect(screen.getByText('300 m²')).toBeInTheDocument();
    expect(screen.getByText('120 m²')).toBeInTheDocument();
    expect(screen.getByText('09:00')).toBeInTheDocument();
    expect(screen.getByText('Se revisó el área de carga')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Productos utilizados/ })).not.toBeInTheDocument();
    expect(within(region).getAllByRole('heading', { level: 3 }).map((encabezado) => encabezado.textContent)).toEqual([
      'Datos del servicio',
      '1. Diagnóstico',
      '2. Equipos y método de aplicación',
      '3. Observaciones y recomendaciones',
      '4. Personal que intervino',
    ]);
    expect(screen.getByRole('button', { name: 'Aprobar documento' })).toBeInTheDocument();
  });

  it('muestra «No especificada» para las áreas nulas u omitidas', async () => {
    simular({ ...contenido, servicio: { ...contenido.servicio, areaTotalM2: null, areaTratadaM2: undefined, areaSegunContrato: true } });
    montar();

    const region = await screen.findByRole('region', { name: 'Contenido del informe' });
    for (const etiqueta of ['Área total', 'Área tratada']) {
      const campo = await within(region).findByText(etiqueta);
      expect(campo.nextElementSibling).toHaveTextContent(/^No especificada$/);
    }
  });

  it('avisa si un técnico pidió corregir este informe', async () => {
    simular(contenido, false, [{ ...ALERTA_CORRECCION, entidad: { ...ALERTA_CORRECCION.entidad, documentoId: ID_DOC } }]);
    montar();
    expect(await screen.findByText(ALERTA_CORRECCION.mensaje)).toBeInTheDocument();
  });

  it('muestra la identificación del producto y distingue el mismo número en dos planos', async () => {
    const estacion = { numero: 1, tipo: null, estado: null, consumoGramos: null, repuestoGramos: null, observacion: null };
    simular({
      ...contenido,
      insumos: [{
        nombre: 'Cebo de campo', principioActivo: 'Bromadiolona', registroDigesa: 'RD-21', concentracion: '0.005 %',
        dosis: null, lote: null, vencimiento: null, cantidad: null, unidad: null, zonas: null,
      }],
      drt: {
        actividad: null, tipoCebo: null, tipoCeboOtro: null, componenteActivo: null, lotes: [],
        cebosInstalados: null, cebosConsumidos: null, cebosRepuestos: null, tipoTrampa: null,
        trampasInstaladas: null, trampasActivadas: null, especies: [], capturas: [],
        estaciones: [{ ...estacion, plano: 'Planta baja', zona: 'Ingreso' }, { ...estacion, plano: 'Segundo piso', zona: null }],
      },
    });
    montar();
    expect(await screen.findByText('Bromadiolona')).toBeInTheDocument();
    expect(screen.getByText('RD-21')).toBeInTheDocument();
    expect(screen.getByText('0.005 %')).toBeInTheDocument();
    expect(screen.queryByText('Dosis')).not.toBeInTheDocument();
    // Una tabla por plano; las columnas que ninguna estación llenó no se muestran.
    const filas = (plano: string) => within(screen.getByRole('region', { name: `Estaciones de ${plano}` })).getAllByRole('row').map((f) => f.textContent);
    expect(filas('Planta baja')).toEqual(['EstaciónZona', 'E-1Ingreso']);
    expect(filas('Segundo piso')).toEqual(['EstaciónZona', 'E-1—']);
    expect(screen.getByRole('heading', { name: 'Segundo piso' })).toBeInTheDocument();
  });

  it('la planilla de estaciones muestra todos los datos registrados en una sola tabla si no hay planos', async () => {
    const base = { plano: null, zona: 'Cocina', tipo: 'CEBO_RATICIDA', estado: 'CON_CONSUMO', consumoGramos: 5, repuestoGramos: 10, observacion: 'Cebo húmedo' };
    simular({
      ...contenido,
      drt: {
        actividad: null, tipoCebo: null, tipoCeboOtro: null, componenteActivo: null, lotes: [],
        cebosInstalados: null, cebosConsumidos: null, cebosRepuestos: null, tipoTrampa: null,
        trampasInstaladas: null, trampasActivadas: null, especies: [], capturas: [],
        estaciones: [{ ...base, numero: 1 }, { ...base, numero: 2, consumoGramos: 0, repuestoGramos: null, observacion: null }],
      },
    });
    montar();
    const tabla = within(await screen.findByRole('region', { name: 'Estaciones de control' }));
    expect(tabla.getAllByRole('row').map((f) => [...f.children].map((c) => c.textContent))).toEqual([
      ['Estación', 'Zona', 'Tipo', 'Estado', 'Consumo', 'Repuesto', 'Observación'],
      ['E-1', 'Cocina', 'Cebo raticida', 'Con consumo', '5 g', '10 g', 'Cebo húmedo'],
      ['E-2', 'Cocina', 'Cebo raticida', 'Con consumo', '0 g', '—', '—'],
    ]);
  });

  it('muestra tipo de infestación, zona de cada hallazgo, campos personalizados y el cebo con su etiqueta congelada (§4.5, §4.12, §13)', async () => {
    simular({
      ...contenido,
      diagnostico: {
        estadoGeneral: 'Bueno',
        nivelInfestacion: 'Bajo',
        tipoInfestacion: 'Roedores',
        hallazgos: ['Excretas frescas'],
        hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén norte' }],
        detalle: null,
      },
      drt: {
        actividad: null, tipoCebo: 'PELLETS', tipoCeboOtro: null, tipoCeboEtiqueta: 'Pellet granulado', componenteActivo: null, lotes: [],
        cebosInstalados: null, cebosConsumidos: null, cebosRepuestos: null, tipoTrampa: null,
        trampasInstaladas: null, trampasActivadas: null, especies: [], capturas: [], estaciones: [],
      },
      camposPersonalizados: [
        { bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', valor: '4' },
        { bloque: 'CONFORMIDAD', etiqueta: 'Turno', valor: 'Tarde' },
      ],
    });
    montar();
    const diagnostico = (await screen.findByRole('heading', { name: '1. Diagnóstico' })).closest('.contenido-informe__bloque') as HTMLElement;
    expect(within(diagnostico).getByText('Roedores')).toBeInTheDocument();
    expect(within(diagnostico).getByText('Excretas frescas (zona: Almacén norte)')).toBeInTheDocument();
    expect(within(diagnostico).getByText('Temperatura de cámara')).toBeInTheDocument();
    expect(screen.getByText('Pellet granulado')).toBeInTheDocument();
    const conformidad = screen.getByRole('heading', { name: '6. Conformidad y firmas' }).closest('.contenido-informe__bloque') as HTMLElement;
    expect(within(conformidad).getByText('Tarde')).toBeInTheDocument();
  });

  it('muestra la firma elegida y mantiene el aviso de la firma pendiente sin solicitar su imagen', async () => {
    simularUrlDeImagen();
    simular({ ...contenido, imagenes: [
      { id: 'firma-cliente', tipo: 'SIGNATURE', etiqueta: 'Conformidad del cliente', capturadaEn: null, pendiente: false },
      { id: 'pendiente', tipo: 'SIGNATURE', etiqueta: 'Firma sincronizada', capturadaEn: null, pendiente: true, soloPendiente: true },
    ] });
    montar();
    expect(await screen.findByRole('button', { name: 'Ampliar conformidad del cliente' })).toBeInTheDocument();
    expect(screen.getByText('Imagen pendiente')).toBeInTheDocument();
    expect(llamadasApi(fetchMock, 'GET', '/archivo')).toHaveLength(1);
    expect(llamadasApi(fetchMock, 'GET', '/pendiente/archivo')).toHaveLength(0);
  });

  it('no pide el contenido ni las imágenes cuando el PDF ya se generó', async () => {
    simular({ ...contenido, imagenes: [foto] }, true);
    montar();
    expect(await screen.findByRole('heading', { name: 'PDF del documento' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Contenido del informe' })).not.toBeInTheDocument();
    expect(llamadasApi(fetchMock, 'GET', '/contenido')).toHaveLength(0);
    expect(llamadasApi(fetchMock, 'GET', '/archivo')).toHaveLength(0);
  });

  it('ofrece reintentar si falla la consulta del contenido', async () => {
    simular(contenido);
    const responder = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string) => url.endsWith('/contenido') ? json(500, {}) : responder(url));
    montar();
    const region = await screen.findByRole('region', { name: 'Contenido del informe' });
    const reintentar = await within(region).findByRole('button', { name: 'Reintentar' });
    simular(contenido);
    fireEvent.click(reintentar);
    expect(await within(region).findByText('Aspersión')).toBeInTheDocument();
    expect(llamadasApi(fetchMock, 'GET', '/contenido')).toHaveLength(2);
  });

  it('indica que una imagen aún no llegó y actualiza la aprobación al reintentar', async () => {
    simularUrlDeImagen();
    simular({ ...contenido, imagenes: [{ ...foto, pendiente: true }] });
    const responder = fetchMock.getMockImplementation()!;
    let subida = false;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/archivo') && !subida) return json(404, {});
      if (url.endsWith(ID_DOC)) {
        return json(200, detalleApi({
          inspeccionId,
          evidencias: [{
            id: foto.id, tipo: foto.tipo, storageKey: 'clave-foto', capturadaEn: '2026-12-18T15:00:00.000Z',
            estado: subida ? 'RECIBIDA' : 'PENDIENTE', recibidaEn: subida ? '2026-12-18T15:01:00.000Z' : null,
          }],
        }));
      }
      return responder(url);
    });
    montar();
    const reintentar = await screen.findByRole('button', { name: 'Reintentar cargar foto 1' });
    expect(screen.getByText('Imagen pendiente')).toBeInTheDocument();
    const aprobar = screen.getByRole('button', { name: 'Aprobar documento' });
    expect(aprobar).toBeDisabled();
    subida = true;
    fireEvent.click(reintentar);
    expect(await screen.findByRole('button', { name: 'Ampliar foto 1' })).toBeInTheDocument();
    await waitFor(() => expect(aprobar).toBeEnabled());
  });

  it('amplía la foto autenticada, devuelve el foco al cerrar y revoca el URL al salir', async () => {
    const revocar = simularUrlDeImagen();
    // jsdom no implementa el diálogo modal ni su cancelación por Esc.
    const mostrar = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    const cerrar = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
    Object.defineProperty(dialogos, 'showModal', { configurable: true, value: mostrar });
    Object.defineProperty(dialogos, 'close', { configurable: true, value: cerrar });
    simular({ ...contenido, imagenes: [foto] });
    const { unmount } = montar();
    const miniatura = await screen.findByRole('button', { name: 'Ampliar foto 1' });
    miniatura.focus();
    fireEvent.click(miniatura);
    expect(mostrar).toHaveBeenCalledTimes(1);
    const dialogo = screen.getByRole('dialog', { name: 'Foto 1' });
    expect(within(dialogo).getByRole('img', { name: 'Foto 1' })).toHaveAttribute('src', 'blob:foto');
    expect(within(dialogo).getByRole('button', { name: 'Cerrar' })).toHaveFocus();
    fireEvent(dialogo, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(miniatura).toHaveFocus();
    const [, init] = llamadasApi(fetchMock, 'GET', '/archivo')[0];
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jwt');
    unmount();
    expect(revocar).toHaveBeenCalledWith('blob:foto');
  });
});
