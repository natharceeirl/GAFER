import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MapaMurinoPage, type SeleccionMapa } from './MapaMurinoPage';
import { useSesion } from '../../../shared/api/sesion';
import {
  estacionApi,
  imagenApi,
  json,
  llamadasApi,
  mapaVisitaApi,
  PLANO_ID,
  planoApi,
  PROYECTO_ID,
  simularApiMapa,
  VISITA_1,
  VISITA_2,
  visitaApi,
} from '../pruebas/api-mapa-simulada';
import { esperarToast } from '../../../shared/lib/toast-pruebas';
import { AvisoCambiosSinGuardar } from '../../../shared/ui/molecules/AvisoCambiosSinGuardar';

const fetchMock = vi.fn();
const CLIENTE_ID = 'f1111111-1111-4111-8111-111111111111';

const cliente = {
  id: CLIENTE_ID,
  razonSocial: 'Kappa Renovación S.A.',
  ruc: '20512345671',
  codigoCorto: 'KAPPA',
  estado: 'ACTIVO',
  giroNegocio: 'Energía',
};
const sede = {
  id: PROYECTO_ID,
  clienteId: CLIENTE_ID,
  nombre: 'PLANTA_CHILCA',
  direccionSede: 'Km 62',
  distrito: 'Chilca',
  provincia: 'Cañete',
  departamento: 'Lima',
  contactoNombre: 'Luis Rojas',
  contactoCargo: 'Jefe de Planta',
  contactoTelefono: '999',
  observaciones: null,
  estado: 'ACTIVO',
};

/** El mapa se ubica por cliente y sede: se simula también la parte de Mantenimiento que los lista. */
function simular(inicial: Parameters<typeof simularApiMapa>[1] = {}, { clientes = [cliente], sedes = [sede], inicial: sedeInicial = null as SeleccionMapa | null | Response } = {}) {
  const estado = simularApiMapa(fetchMock, inicial);
  const mapa = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const ruta = new URL(String(url)).pathname.replace(/^\/api/, '');
    if (ruta === '/mantenimiento/clientes') return json(200, { total: clientes.length, items: clientes });
    if (ruta === '/mapa-murino/sede-inicial') return sedeInicial instanceof Response ? sedeInicial : json(200, { sede: sedeInicial });
    if (ruta === `/mantenimiento/proyectos/cliente/${CLIENTE_ID}`) return json(200, sedes);
    if (ruta.startsWith('/mantenimiento/servicios-contratados/proyecto/')) return json(200, []);
    return mapa(url, init);
  });
  return estado;
}

function montar(rol = 'ADMINISTRADOR', seleccion: SeleccionMapa | null = null, onSeleccionar: (seleccion: SeleccionMapa) => void = () => {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MapaMurinoPage seleccion={seleccion} onSeleccionar={onSeleccionar} rol={rol} />
      <AvisoCambiosSinGuardar />
    </QueryClientProvider>,
  );
}

const dosVisitas = {
  visitas: { [PLANO_ID]: [visitaApi(), visitaApi({ visitaId: VISITA_2, fecha: '2026-10-15', estaciones: 2 })] },
  mapas: {
    [VISITA_1]: mapaVisitaApi(),
    [VISITA_2]: mapaVisitaApi({
      visitaId: VISITA_2,
      fecha: '2026-10-15',
      estaciones: [
        estacionApi({ colorAura: 'VERDE', reubicadaDesde: { x: 50, y: 50 } }),
        estacionApi({ id: 'e2222222-2222-4222-8222-222222222222', numero: 2, instaladaEnVisita: true }),
      ],
    }),
  },
};

describe('MapaMurinoPage', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    // jsdom no dibuja en canvas: el lienzo se salta el dibujo si no hay contexto.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('sede con que se abre', () => {
    const anterior = { ...cliente, id: 'f2222222-2222-4222-8222-222222222222', codigoCorto: 'AAA', razonSocial: 'AAA S.A.' };
    const otraSede = { ...sede, id: 'f3333333-3333-4333-8333-333333333333', nombre: 'Almacén' };
    const datos = { clientes: [anterior, cliente], sedes: [otraSede, sede], inicial: { clienteId: CLIENTE_ID, proyectoId: PROYECTO_ID } };
    const consultas = (fin: string) => llamadasApi(fetchMock, 'GET', fin).length;

    it('sin selección abre la primera sede con estaciones, no el primer cliente, y sin consultar cada cliente', async () => {
      simular({}, datos);
      montar();
      const campoCliente = await screen.findByRole('combobox', { name: 'Cliente' });
      expect(campoCliente).toHaveValue('KAPPA · Kappa Renovación S.A.');
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Sede' })).toHaveValue('PLANTA_CHILCA'));
      expect(consultas('/sede-inicial')).toBe(1);
      expect(consultas(`/cliente/${anterior.id}`)).toBe(0);
    });

    it('una selección que llega de otra pantalla o de la persona manda, y no pregunta por la inicial', async () => {
      simular({}, datos);
      montar('ADMINISTRADOR', { clienteId: CLIENTE_ID, proyectoId: otraSede.id });
      await screen.findByRole('combobox', { name: 'Cliente' });
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Sede' })).toHaveValue('Almacén'));
      expect(consultas('/sede-inicial')).toBe(0);
    });

    it.each([
      ['ninguna sede tiene estaciones', null],
      ['la lectura falla', json(500, { message: 'x' })],
    ])('si %s, abre el primer cliente', async (_caso, inicial) => {
      simular({}, { ...datos, clientes: [cliente, anterior], inicial });
      montar();
      expect(await screen.findByRole('combobox', { name: 'Cliente' })).toHaveValue('KAPPA · Kappa Renovación S.A.');
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Sede' })).toHaveValue('Almacén'));
    });
  });

  it('permite buscar cliente y sede en la barra del encabezado', async () => {
    const otroCliente = { ...cliente, id: 'f2222222-2222-4222-8222-222222222222', codigoCorto: 'DELTA', razonSocial: 'Delta Eléctrica S.A.' };
    const otraSede = { ...sede, id: 'f3333333-3333-4333-8333-333333333333', nombre: 'Almacén central' };
    simular({}, { clientes: [cliente, otroCliente], sedes: [sede, otraSede] });
    const onSeleccionar = vi.fn();
    montar('ADMINISTRADOR', null, onSeleccionar);

    const campoCliente = await screen.findByRole('combobox', { name: 'Cliente' });
    const campoSede = screen.getByRole('combobox', { name: 'Sede' });
    await waitFor(() => expect(campoSede).toHaveValue(sede.nombre));
    expect(campoCliente).toHaveValue(`${cliente.codigoCorto} · ${cliente.razonSocial}`);
    const subnav = campoCliente.closest('.ticket-header__subnav');
    expect(subnav).toContainElement(campoSede);
    expect(subnav?.closest('.ticket-header-wrap')).toContainElement(screen.getByRole('heading', { level: 1 }));

    fireEvent.change(campoSede, { target: { value: 'almacen' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    fireEvent.click(screen.getByRole('option', { name: otraSede.nombre }));
    expect(onSeleccionar).toHaveBeenNthCalledWith(1, { clienteId: CLIENTE_ID, proyectoId: otraSede.id });

    fireEvent.change(campoCliente, { target: { value: 'electrica' } });
    expect(screen.getByRole('option')).toHaveTextContent('DELTA · Delta Eléctrica S.A.');
    fireEvent.keyDown(campoCliente, { key: 'Enter' });
    expect(onSeleccionar).toHaveBeenNthCalledWith(2, { clienteId: otroCliente.id });
  });

  it('muestra los planos de la sede y el mapa de la última visita', async () => {
    simular(dosVisitas);
    montar();

    expect(await screen.findByRole('button', { name: /Planta baja/ })).toBeInTheDocument();
    expect(await screen.findByText('Visita 2 de 2')).toBeInTheDocument();
    const resumen = await screen.findByRole('region', { name: 'Resumen de Planta baja' });
    const visitas = within(screen.getByRole('region', { name: 'Visitas del plano' }));
    expect(visitas.getByText('Última visita')).toBeInTheDocument();
    expect(visitas.getByText('1 reubicada · 1 nueva')).toBeInTheDocument();
    expect(within(resumen).getByText('Estaciones').nextSibling).toHaveTextContent('2');
    const detalle = screen.getByRole('button', { name: 'Ver detalle y estaciones (2)' });
    expect(detalle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Estaciones de Planta baja' })).toBeNull();

    fireEvent.click(detalle);
    expect(detalle).toHaveAttribute('aria-expanded', 'true');
    const grilla = screen.getByRole('region', { name: 'Estaciones de Planta baja' });
    expect(within(grilla).getByText('reubicada')).toBeInTheDocument();
    expect(within(grilla).getByText('nueva')).toBeInTheDocument();

    const buscador = screen.getByRole('searchbox', { name: 'Buscar estaciones' });
    fireEvent.change(buscador, { target: { value: '2' } });
    expect(within(grilla).getByRole('button', { name: /N\.° 2/ })).toBeInTheDocument();
    expect(within(grilla).queryByRole('button', { name: /N\.° 1/ })).toBeNull();
    fireEvent.change(buscador, { target: { value: '99' } });
    expect(screen.getByText('No hay estaciones que coincidan con la búsqueda.')).toBeInTheDocument();

    fireEvent.click(detalle);
    expect(detalle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('con una sola visita muestra la fecha y la instalación sin controles de navegación', async () => {
    simular({ visitas: { [PLANO_ID]: [visitaApi()] }, mapas: { [VISITA_1]: mapaVisitaApi() } });
    montar();
    const control = await screen.findByRole('region', { name: 'Visitas del plano' });
    expect(control).toHaveTextContent(/Visita 1 de 1 · 1 oct 2026/);
    expect(within(control).getByText('Instalación')).toBeInTheDocument();
    expect(within(control).queryByRole('slider')).toBeNull();
    expect(within(control).queryByRole('button')).toBeNull();
  });

  it('permite recorrer varias visitas con las flechas y muestra el mapa de cada día', async () => {
    simular(dosVisitas);
    montar();

    const control = await screen.findByRole('region', { name: 'Visitas del plano' });
    const anterior = within(control).getByRole('button', { name: 'Visita anterior' });
    const siguiente = within(control).getByRole('button', { name: 'Visita siguiente' });
    expect(within(control).queryByRole('slider')).toBeNull();
    expect(control).toHaveTextContent(/Visita 2 de 2 · 15 oct 2026/);
    expect(siguiente).toBeDisabled();
    fireEvent.click(anterior);

    expect(control).toHaveTextContent(/Visita 1 de 2 · 1 oct 2026/);
    expect(within(control).getByText('Instalación')).toBeInTheDocument();
    expect(within(control).queryByText(/reubicada|nueva/)).toBeNull();
    expect(anterior).toBeDisabled();
    expect(llamadasApi(fetchMock, 'GET', `/planos/${PLANO_ID}/visitas/${VISITA_1}`)).toHaveLength(1);
    const resumen = await screen.findByRole('region', { name: 'Resumen de Planta baja' });
    expect(within(resumen).getByText('Estaciones').nextSibling).toHaveTextContent('1');
    fireEvent.click(siguiente);
    expect(control).toHaveTextContent('Visita 2 de 2');
  });

  it('el reporte de roedores se genera con la visita que se está viendo en el mapa', async () => {
    simular(dosVisitas);
    const mapa = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      new URL(String(url)).pathname === '/api/documentos/reportes-roedores'
        ? new Response(
            JSON.stringify({ id: 'd1111111-1111-4111-8111-111111111111', codigo: 'REPORTE-DEMO-001-2026', numeroCorrelativo: 1, estado: 'ENVIADO_A_REVISION', visitaId: VISITA_1, fechaVisita: '2026-10-01' }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          )
        : mapa(url, init),
    );
    montar();

    await screen.findByText('Visita 2 de 2');
    fireEvent.click(screen.getByRole('button', { name: 'Visita anterior' }));
    await screen.findByText('Visita 1 de 2');
    const barra = screen.getByRole('navigation', { name: 'Planos de la sede' }).parentElement!;
    expect(within(barra).getByRole('button', { name: '+ Plano' })).toBeInTheDocument();
    fireEvent.click(await within(barra).findByRole('button', { name: 'Generar reporte de roedores (visita del 1 oct 2026)' }));

    await esperarToast(/Reporte REPORTE-DEMO-001-2026/);
    const [, init] = llamadasApi(fetchMock, 'POST', '/documentos/reportes-roedores')[0];
    expect(JSON.parse(String(init.body))).toEqual({ proyectoId: PROYECTO_ID, visitaId: VISITA_1 });
  });

  it('al seleccionar una estación muestra sus últimas 3 inspecciones con cebo, cantidad, estado físico y observaciones (§5.6)', async () => {
    const inspeccion = (fecha: string, extra: object = {}) => ({
      fecha,
      tipoCebo: 'Bloque parafinado',
      cantidadGramos: 20,
      lote: 'L-1',
      vencimiento: '2027-01-01',
      huboConsumo: false,
      estadoFisico: 'BUENAS_CONDICIONES' as const,
      cantidadRepuesta: 0,
      ...extra,
    });
    simular({
      visitas: { [PLANO_ID]: [visitaApi()] },
      mapas: {
        [VISITA_1]: mapaVisitaApi({
          estaciones: [
            estacionApi({
              historial: [
                inspeccion('2026-09-01', { tipoCebo: 'Cebo antiguo' }),
                inspeccion('2026-09-15'),
                inspeccion('2026-09-29', { huboConsumo: true, porcentajeConsumo: 50, cantidadReposicion: 10, estadoFisico: undefined, cantidadRepuesta: undefined, cantidadGramos: 30 }),
                inspeccion('2026-10-01', { estadoFisico: 'MALAS_CONDICIONES', observaciones: 'Caja con humedad' }),
              ],
            }),
          ],
        }),
      },
    });
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle y estaciones (1)' }));
    const grilla = screen.getByRole('region', { name: 'Estaciones de Planta baja' });
    const tarjeta = within(grilla).getByRole('button');
    tarjeta.focus();
    fireEvent.click(tarjeta);

    const panel = await screen.findByRole('complementary', { name: 'Estación número 1' });
    expect(panel).toHaveFocus();
    const filas = within(panel).getAllByRole('listitem');
    expect(filas).toHaveLength(3);
    expect(within(panel).queryByText(/Cebo antiguo/)).toBeNull();
    expect(filas[0]).toHaveTextContent('Bloque parafinado');
    expect(filas[0]).toHaveTextContent('20 g');
    expect(filas[0]).toHaveTextContent('Estado físico: malas condiciones');
    expect(filas[0]).toHaveTextContent('Observaciones: Caja con humedad');
    expect(filas[1]).toHaveTextContent('30 g');
    expect(filas[1]).toHaveTextContent('consumo 50%');
    expect(filas[1]).toHaveTextContent('Observaciones: sin observaciones');
    expect(filas[2]).toHaveTextContent('Estado físico: buenas condiciones');
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(panel).not.toBeInTheDocument();
    expect(tarjeta).toHaveFocus();
  });

  const resumenGafer = {
    estaciones: 5,
    circulos: 3,
    cuadrados: 2,
    icono: { VERDE: 4, ROJO: 1 },
    aura: { SIN_COLOR: 0, VERDE: 1, AMARILLO: 1, NARANJA: 1, ROJO: 2 },
    porTipo: { CEBO_RATICIDA: 3, TRAMPA_GOMA: 1, TRAMPA_GOLPE: 0, TRAMPA_CAPTURA: 1, TRAMPA_SIN_ESPECIFICAR: 0 },
    porEstado: { SIN_ACTIVIDAD: 2, CON_ACTIVIDAD: 1, SIN_INSPECCION: 1, CAMBIO_CEBO: 1 },
    desde: '2026-09-01',
    hasta: '2026-10-01',
  };

  it('muestra cuatro indicadores y el período, con el desglose disponible al expandir', async () => {
    simular({ visitas: { [PLANO_ID]: [visitaApi()] }, mapas: { [VISITA_1]: mapaVisitaApi({ resumen: resumenGafer }) } });
    montar();

    const resumen = await screen.findByRole('region', { name: 'Resumen de Planta baja' });
    const valor = (seccion: HTMLElement, etiqueta: string) => within(seccion).getByText(etiqueta).nextSibling;
    expect(valor(resumen, 'Estaciones')).toHaveTextContent('5');
    expect(valor(resumen, 'Con actividad')).toHaveTextContent('1');
    expect(valor(resumen, 'Sin actividad')).toHaveTextContent('2');
    expect(valor(resumen, 'Auras en alerta')).toHaveTextContent('3');
    expect(valor(resumen, 'Período')).toHaveTextContent(/2026.*2026/);
    expect(screen.queryByRole('region', { name: 'Desglose por dispositivo, estado y aura' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Ver detalle y estaciones/ }));
    const desglose = screen.getByRole('region', { name: 'Desglose por dispositivo, estado y aura' });
    expect(valor(desglose, 'Cebo raticida')).toHaveTextContent('3');
    expect(valor(desglose, 'Trampa de goma')).toHaveTextContent('1');
    expect(valor(desglose, 'Trampa de captura')).toHaveTextContent('1');
    expect(within(desglose).queryByText(/Trampa sin especificar/)).toBeNull();
    expect(valor(desglose, 'Sin actividad')).toHaveTextContent('2');
    expect(valor(desglose, 'Cambio de cebo por mal estado')).toHaveTextContent('1');
    expect(valor(desglose, 'aura roja')).toHaveTextContent('2');
    expect(valor(desglose, 'aura naranja')).toHaveTextContent('1');
    expect(valor(desglose, 'aura amarilla')).toHaveTextContent('1');
  });

  it('un plano sin visitas explica que las estaciones se crean con la primera visita y permite desplegar la leyenda', async () => {
    simular();
    montar();
    expect(await screen.findByText(/Este plano todavía no tiene estaciones\. Se crean cuando un técnico registra la primera visita/)).toBeInTheDocument();
    const lienzo = document.querySelector('.mapa-lienzo')!;
    const canvas = lienzo.querySelector('canvas');
    expect(lienzo).not.toHaveClass('mapa-lienzo--con-inspector');
    const control = screen.getByRole('button', { name: 'Leyenda' });
    expect(control).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('complementary', { name: 'Leyenda del mapa' })).toBeNull();
    fireEvent.click(control);
    expect(control).toHaveAttribute('aria-expanded', 'true');
    const leyenda = screen.getByRole('complementary', { name: 'Leyenda del mapa' });
    expect(lienzo).toHaveClass('mapa-lienzo--con-inspector');
    expect(leyenda.parentElement).toBe(lienzo);
    expect(lienzo.querySelector('canvas')).toBe(canvas);
    expect(control).toHaveAttribute('aria-controls', leyenda.id);
    expect(within(leyenda).getByText('Cebo raticida')).toBeInTheDocument();
    expect(within(leyenda).getByText('Sin actividad')).toBeInTheDocument();
    expect(within(leyenda).getByText('Reubicada')).toBeInTheDocument();
    fireEvent.click(control);
    expect(control).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('complementary', { name: 'Leyenda del mapa' })).toBeNull();
    expect(lienzo).not.toHaveClass('mapa-lienzo--con-inspector');
    fireEvent.click(control);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar leyenda' }));
    expect(control).toHaveFocus();
    expect(control).toHaveAttribute('aria-expanded', 'false');
    expect(lienzo).not.toHaveClass('mapa-lienzo--con-inspector');
  });

  it('con visitas, la leyenda muestra tipos, estados, niveles de aura y las marcas', async () => {
    simular(dosVisitas);
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Leyenda' }));
    const leyenda = screen.getByRole('complementary', { name: 'Leyenda del mapa' });
    for (const texto of ['Trampa de goma', 'Con actividad', 'Sin inspección', 'Sin aura', 'Verde', 'Amarillo', 'Naranja', 'Rojo', 'Reubicada', 'Nueva']) {
      expect(within(leyenda).getByText(texto)).toBeInTheDocument();
    }
  });

  it('GAF-102: el aura se apaga desde la barra, conserva sus conteos y el reporte se pide sin aura', async () => {
    simular({ visitas: { [PLANO_ID]: [visitaApi()] }, mapas: { [VISITA_1]: mapaVisitaApi({ resumen: resumenGafer }) } });
    montar();
    const resumen = await screen.findByRole('region', { name: 'Resumen de Planta baja' });
    const barra = screen.getByRole('group', { name: 'Acciones del mapa' });
    const interruptor = within(barra).getByRole('checkbox', { name: 'Mostrar aura' });
    expect(interruptor).toBeChecked();
    fireEvent.click(interruptor);
    expect(interruptor).not.toBeChecked();
    expect(within(resumen).getByText('Auras en alerta').nextSibling).toHaveTextContent('3');
    fireEvent.click(within(barra).getByRole('button', { name: 'Leyenda' }));
    expect(within(screen.getByRole('complementary', { name: 'Leyenda del mapa' })).queryByText('Amarillo')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Generar reporte de roedores/ }));
    await waitFor(() => expect(llamadasApi(fetchMock, 'POST', '/documentos/reportes-roedores')).toHaveLength(1));
    expect(JSON.parse(llamadasApi(fetchMock, 'POST', '/documentos/reportes-roedores')[0][1].body)).toMatchObject({ incluirAura: false });
  });

  it('una sede sin planos lo explica y ofrece crear uno al Administrador', async () => {
    simular({ planos: [] });
    montar();
    const tarjeta = await screen.findByRole('region', { name: 'Esta sede todavía no tiene planos' });
    expect(within(tarjeta).getByRole('heading', { level: 2 })).toHaveTextContent('Esta sede todavía no tiene planos');
    expect(within(tarjeta).getByText('Sube una imagen o plano base para ubicar estaciones de control de roedores.')).toBeInTheDocument();
    expect(within(tarjeta).getByRole('button', { name: 'Nuevo plano' })).toHaveClass('btn--primary');
    expect(screen.queryByRole('button', { name: /Generar reporte de roedores/ })).not.toBeInTheDocument();
  });

  it('un rol sin gestión no ve la acción de crear planos', async () => {
    simular({ planos: [] });
    montar('TECNICO_OPERADOR');
    expect(await screen.findByRole('heading', { name: 'Esta sede todavía no tiene planos' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo plano' })).toBeNull();
  });

  it('al crear un plano avisa que el contorno se dibuja ahora: después no se puede agregar', async () => {
    simular({ planos: [] });
    montar('SUPERVISOR');

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo plano' }));

    const contorno = screen.getByText('O dibujar contorno manual (sin imagen)');
    const ayuda = screen.getByText(/El contorno solo se puede dibujar al crear el plano/);
    expect(contorno.closest('details')).not.toHaveAttribute('open');
    expect(ayuda).not.toBeVisible();
    fireEvent.click(contorno);
    expect(ayuda).toBeVisible();
    expect(screen.queryByRole('button', { name: /Generar reporte de roedores/ })).not.toBeInTheDocument();
  });

  it('crea un plano sin imagen y lo deja seleccionado', async () => {
    simular({ planos: [] });
    montar('SUPERVISOR');

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo plano' }));
    fireEvent.change(screen.getByLabelText('Nombre del plano'), { target: { value: ' Almacén ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear plano' }));

    expect(await screen.findByRole('button', { name: /Almacén/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generar reporte de roedores' })).toBeInTheDocument();
    const [, init] = llamadasApi(fetchMock, 'POST', `/proyectos/${PROYECTO_ID}/planos`)[0];
    expect(JSON.parse(String(init.body))).toEqual({ nombre: 'Almacén', puntos: [], cerrado: false });
    expect(llamadasApi(fetchMock, 'POST', '/imagen/subida')).toHaveLength(0);
    expect(await screen.findByText(/Este plano todavía no tiene estaciones/)).toBeInTheDocument();
  });

  it('H-028: con un plano nuevo a medias pregunta antes de cambiar de sede', async () => {
    const otra = { ...sede, id: 'f2222222-2222-4222-8222-222222222222', nombre: 'PLANTA_NORTE' };
    simular({}, { sedes: [sede, otra] });
    const onSeleccionar = vi.fn();
    montar('ADMINISTRADOR', { clienteId: CLIENTE_ID, proyectoId: PROYECTO_ID }, onSeleccionar);
    const elegirNorte = () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Sede' }), { target: { value: 'NORTE' } });
      fireEvent.click(screen.getByRole('option', { name: 'PLANTA_NORTE' }));
    };
    fireEvent.click(await screen.findByRole('button', { name: /^(\+ Plano|Nuevo plano)$/ }));
    fireEvent.change(screen.getByLabelText('Nombre del plano'), { target: { value: 'Almacén' } });
    elegirNorte();
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(onSeleccionar).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Nombre del plano')).toHaveValue('Almacén');
    elegirNorte();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(onSeleccionar).toHaveBeenCalledWith({ clienteId: CLIENTE_ID, proyectoId: otra.id });
  });

  it.each([
    { nombre: 'fondo.png', tipo: 'image/png' },
    { nombre: 'fondo.jpg', tipo: 'image/jpeg' },
  ])('crea y selecciona un plano con $tipo desde + Plano', async ({ nombre, tipo }) => {
    const estado = simular();
    const revocar = vi.fn();
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = () => 'blob:plano';
      static revokeObjectURL = revocar;
    });
    montar();

    fireEvent.click(await screen.findByRole('button', { name: '+ Plano' }));
    fireEvent.change(screen.getByLabelText('Nombre del plano'), { target: { value: 'Almacén' } });
    const archivo = new File(['imagen'], nombre, { type: tipo });
    fireEvent.change(screen.getByLabelText('Imagen del plano'), { target: { files: [archivo] } });
    expect(screen.getByRole('img', { name: 'Vista previa de la imagen del plano' })).toHaveAttribute('src', 'blob:plano');
    fireEvent.click(screen.getByRole('button', { name: 'Crear plano' }));

    const imagen = await screen.findByRole('img', { name: 'Imagen de fondo de Almacén' });
    const nuevo = estado.planos.find((plano) => plano.nombre === 'Almacén')!;
    expect(screen.getByRole('button', { name: 'Almacén' })).toHaveAttribute('aria-current', 'true');
    expect(imagen).toHaveAttribute('src', nuevo.imagen!.url);
    const [, solicitud] = llamadasApi(fetchMock, 'POST', `/planos/${nuevo.id}/imagen/subida`)[0];
    expect(JSON.parse(String(solicitud.body))).toEqual({ contentType: tipo, tamanoBytes: archivo.size });
    expect(fetchMock.mock.calls.find(([, init]) => init?.body === archivo)?.[1].method).toBe('PUT');
    expect(revocar).toHaveBeenCalledWith('blob:plano');
  });

  it('rechaza otros formatos y permite quitar la imagen para crear el plano', async () => {
    simular();
    montar();
    fireEvent.click(await screen.findByRole('button', { name: '+ Plano' }));
    fireEvent.change(screen.getByLabelText('Nombre del plano'), { target: { value: 'Almacén' } });
    const campo = screen.getByLabelText('Imagen del plano');
    fireEvent.change(campo, { target: { files: [new File(['imagen'], 'fondo.gif', { type: 'image/gif' })] } });

    expect(await screen.findByRole('alert')).toHaveTextContent('La imagen del plano debe ser PNG o JPEG.');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Crear plano' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar imagen' }));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Crear plano' }));
    expect(await screen.findByRole('button', { name: 'Almacén' })).toHaveAttribute('aria-current', 'true');
    expect(llamadasApi(fetchMock, 'POST', '/imagen/subida')).toHaveLength(0);
  });

  it('permite reintentar la imagen del plano ya creado sin duplicarlo', async () => {
    const inicial = { subirArchivo: json(403, { message: 'URL vencida' }) };
    const estado = simular(inicial);
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = () => 'blob:plano';
      static revokeObjectURL = () => {};
    });
    montar();

    fireEvent.click(await screen.findByRole('button', { name: '+ Plano' }));
    fireEvent.change(screen.getByLabelText('Nombre del plano'), { target: { value: 'Almacén' } });
    const campo = screen.getByLabelText('Imagen del plano');
    fireEvent.change(campo, { target: { files: [new File(['imagen'], 'fondo.png', { type: 'image/png' })] } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear plano' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El plano «Almacén» se creó, pero no se pudo subir la imagen.');
    expect(screen.getByLabelText('Nombre del plano')).toBeDisabled();
    expect(screen.getByRole('img', { name: 'Vista previa de la imagen del plano' })).toBeInTheDocument();
    const nuevo = estado.planos.find((plano) => plano.nombre === 'Almacén')!;
    inicial.subirArchivo = new Response(null, { status: 200 });
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar subida' }));

    expect(await screen.findByRole('img', { name: 'Imagen de fondo de Almacén' })).toBeInTheDocument();
    expect(llamadasApi(fetchMock, 'POST', `/proyectos/${PROYECTO_ID}/planos`)).toHaveLength(1);
    expect(llamadasApi(fetchMock, 'POST', `/planos/${nuevo.id}/imagen/subida`)).toHaveLength(2);
  });

  it('muestra el mensaje del servidor si el plano no se puede crear (409)', async () => {
    simular({ crear: json(409, { statusCode: 409, message: 'Ya existe un plano con ese nombre en el proyecto' }) });
    montar();

    fireEvent.click(await screen.findByRole('button', { name: '+ Plano' }));
    fireEvent.change(screen.getByLabelText('Nombre del plano'), { target: { value: 'Planta baja' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear plano' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe un plano con ese nombre en la sede');
    expect(screen.getByLabelText('Nombre del plano')).toHaveValue('Planta baja');
  });

  it('muestra los mensajes de validación del servidor (400)', async () => {
    simular({
      planos: [],
      crear: json(400, { statusCode: 400, message: 'Validation failed', errors: [{ path: 'nombre', message: 'El nombre del plano es obligatorio' }] }),
    });
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo plano' }));
    fireEvent.change(screen.getByLabelText('Nombre del plano'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear plano' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El nombre del plano es obligatorio');
  });

  it('no envía un plano sin nombre', async () => {
    simular({ planos: [] });
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo plano' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crear plano' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Escriba el nombre del plano.');
    expect(llamadasApi(fetchMock, 'POST', '/planos')).toHaveLength(0);
  });

  it('si fallan los planos lo avisa y permite reintentar', async () => {
    simular({ listar: json(500, { message: 'boom' }) });
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor no pudo completar la operación.');

    simular();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: /Planta baja/ })).toBeInTheDocument();
  });

  it('un cliente sin sedes lo explica', async () => {
    simular({}, { sedes: [] });
    montar();
    expect(await screen.findByText('Este cliente todavía no tiene sedes registradas.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sede' })).toBeDisabled();
  });

  it('respeta la sede elegida desde el expediente del cliente', async () => {
    simular(dosVisitas);
    montar('ADMINISTRADOR', { clienteId: CLIENTE_ID, proyectoId: PROYECTO_ID });
    expect(await screen.findByText('Visita 2 de 2')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sede' })).toHaveValue(sede.nombre);
  });

  it('un plano sin contorno lo indica en el lienzo de solo lectura', async () => {
    simular({ planos: [planoApi({ puntos: [], cerrado: false })] });
    montar();
    expect(await screen.findByText('Este plano no tiene contorno registrado')).toBeInTheDocument();
  });

  describe('plano con imagen de fondo (GAF-101)', () => {
    const E1 = 'e1111111-1111-4111-8111-111111111111';
    const E2 = 'e2222222-2222-4222-8222-222222222222';
    const E3 = 'e3333333-3333-4333-8333-333333333333';
    const imagen = imagenApi({ ubicaciones: [{ estacionId: E1, posicion: { x: 0.25, y: 0.5 } }] });
    const conImagen = {
      planos: [planoApi({ imagen })],
      visitas: { [PLANO_ID]: [visitaApi({ estaciones: 2 })] },
      mapas: {
        [VISITA_1]: mapaVisitaApi({
          imagen,
          estaciones: [estacionApi({ instaladaEnVisita: true }), estacionApi({ id: E2, numero: 2, instaladaEnVisita: true })],
        }),
      },
    };

    beforeEach(() => {
      // jsdom 24 no tiene PointerEvent: sin él los eventos de puntero pierden clientX y clientY.
      class PointerEventDePrueba extends MouseEvent {
        readonly pointerId: number;
        constructor(tipo: string, init: PointerEventInit = {}) {
          super(tipo, init);
          this.pointerId = init.pointerId ?? 1;
        }
      }
      vi.stubGlobal('PointerEvent', PointerEventDePrueba);
    });

    /** jsdom no mide: el área de la imagen mide 400 x 200 desde el origen de la pantalla. */
    function medirImagen() {
      const area = screen.getByTestId('plano-imagen-area');
      vi.spyOn(area, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 200 } as DOMRect);
      return area;
    }

    it('dibuja las estaciones sobre la imagen con su posición relativa y lista las que faltan ubicar', async () => {
      simular(conImagen);
      montar('TECNICO_OPERADOR');

      const fondo = await screen.findByRole('img', { name: 'Imagen de fondo de Planta baja' });
      expect(fondo).toHaveAttribute('src', imagen.url);
      const estacion = screen.getByRole('button', { name: /^Estación 1 ·/ });
      expect(estacion).toHaveStyle({ left: '25%', top: '50%' });
      expect(screen.getByText(/Sin ubicar en la imagen/)).toHaveTextContent('N.° 2');
      expect(screen.queryByRole('button', { name: 'Reemplazar imagen' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Ubicar estaciones en la imagen' })).toBeNull();
    });

    it('el interruptor de la barra quita y restaura el mapa de calor', async () => {
      simular({
        ...conImagen,
        mapas: { [VISITA_1]: mapaVisitaApi({ imagen, estaciones: [estacionApi({ colorAura: 'ROJO' })] }) },
      });
      montar('TECNICO_OPERADOR');

      const area = await screen.findByTestId('plano-imagen-area');
      const estacion = within(area).getByRole('button', { name: /^Estación 1 ·/ });
      const interruptor = screen.getByRole('checkbox', { name: 'Mostrar aura' });
      expect(area.querySelector('canvas[data-capa="aura"]')).toBeInTheDocument();

      fireEvent.click(interruptor);
      expect(area.querySelector('[data-capa="aura"]')).toBeNull();
      expect(estacion).toBeInTheDocument();

      fireEvent.click(interruptor);
      expect(area.querySelector('canvas[data-capa="aura"]')).toBeInTheDocument();
    });

    it('al elegir estaciones del mapa, el inspector cambia al instante y la imagen sigue montada', async () => {
      const fondo = imagenApi({
        ubicaciones: [
          { estacionId: E1, posicion: { x: 0.25, y: 0.5 } },
          { estacionId: E2, posicion: { x: 0.5, y: 0.5 } },
          { estacionId: E3, posicion: { x: 0.75, y: 0.5 } },
        ],
      });
      simular({
        planos: [planoApi({ imagen: fondo })],
        visitas: { [PLANO_ID]: [visitaApi({ estaciones: 3 })] },
        mapas: {
          [VISITA_1]: mapaVisitaApi({
            imagen: fondo,
            estaciones: [estacionApi(), estacionApi({ id: E2, numero: 2 }), estacionApi({ id: E3, numero: 3 })],
          }),
        },
      });
      montar('TECNICO_OPERADOR');
      const area = await screen.findByTestId('plano-imagen-area');
      const lienzo = area.closest('.mapa-lienzo')!;
      const leyenda = screen.getByRole('button', { name: 'Leyenda' });
      fireEvent.click(leyenda);
      for (const numero of [1, 2, 3]) {
        fireEvent.click(within(area).getByRole('button', { name: new RegExp(`^Estación ${numero} ·`) }));
        const panel = screen.getByRole('complementary', { name: `Estación número ${numero}` });
        expect(screen.getAllByRole('complementary')).toEqual([panel]);
        expect(panel.parentElement).toBe(lienzo);
        expect(lienzo).toHaveClass('mapa-lienzo--con-inspector');
      }
      expect(leyenda).toHaveAttribute('aria-expanded', 'false');
      expect(document.querySelector('dialog')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
      expect(screen.queryByRole('complementary')).toBeNull();
      expect(lienzo).not.toHaveClass('mapa-lienzo--con-inspector');
      expect(screen.getByTestId('plano-imagen-area')).toBe(area);
    });

    it('al recorrer las visitas anteriores cada una se ve sobre su imagen, con las ubicaciones tomadas de otra versión', async () => {
      const vigente = imagenApi({ version: 2, url: 'https://almacen.test/planos/v2.png', ubicaciones: [{ estacionId: E2, posicion: { x: 0.7, y: 0.3 } }] });
      const primera = imagenApi({
        version: 1,
        ubicaciones: [
          { estacionId: E1, posicion: { x: 0.25, y: 0.5 } },
          { estacionId: E2, posicion: { x: 0.7, y: 0.3 }, posicionHeredada: true },
        ],
      });
      const estaciones = [estacionApi(), estacionApi({ id: E2, numero: 2 })];
      simular({
        planos: [planoApi({ imagen: vigente })],
        visitas: { [PLANO_ID]: [visitaApi({ estaciones: 3 }), visitaApi({ visitaId: VISITA_2, fecha: '2026-10-15', estaciones: 3 })] },
        mapas: {
          [VISITA_1]: mapaVisitaApi({ imagen: primera, estaciones: [...estaciones, estacionApi({ id: E3, numero: 3 })] }),
          [VISITA_2]: mapaVisitaApi({ visitaId: VISITA_2, fecha: '2026-10-15', imagen: vigente, estaciones }),
        },
      });
      montar('TECNICO_OPERADOR');

      expect(await screen.findByRole('img', { name: 'Imagen de fondo de Planta baja' })).toHaveAttribute('src', vigente.url);
      fireEvent.click(screen.getByRole('button', { name: 'Visita anterior' }));

      await waitFor(() => expect(screen.getByRole('img', { name: 'Imagen de fondo de Planta baja' })).toHaveAttribute('src', primera.url));
      expect(document.querySelector('canvas.terreno-canvas__lienzo')).toBeNull();
      expect(screen.getByRole('button', { name: /^Estación 1 ·/ })).not.toHaveAttribute('title');
      const heredada = screen.getByRole('button', { name: /^Estación 2 ·/ });
      expect(heredada).toHaveStyle({ left: '70%', top: '30%' });
      expect(heredada).toHaveAttribute('title', 'Ubicación tomada de otra versión del plano');
      expect(screen.getByText(/Sin ubicar en la imagen/)).toHaveTextContent('N.° 3');
    });

    it('un plano con imagen y sin estaciones lo explica y sigue mostrando la imagen', async () => {
      simular({ planos: [planoApi({ imagen })] });
      montar('SUPERVISOR');
      expect(await screen.findByText(/Ubicar estaciones en la imagen/)).toHaveTextContent(/Este plano todavía no tiene estaciones/);
      expect(screen.getByRole('img', { name: 'Imagen de fondo de Planta baja' })).toBeInTheDocument();
    });

    it('si ninguna estación está ubicada en la imagen, lo indica junto al botón para ubicarlas', async () => {
      simular({ ...conImagen, planos: [planoApi({ imagen: imagenApi() })], mapas: { [VISITA_1]: mapaVisitaApi({ imagen: imagenApi(), estaciones: [estacionApi()] }) } });
      montar('SUPERVISOR');
      const barra = await screen.findByRole('group', { name: 'Acciones del mapa' });
      expect(await within(barra).findByRole('button', { name: 'Ubicar estaciones en la imagen' })).toBeInTheDocument();
      expect(within(barra).getByRole('button', { name: 'Reemplazar imagen' })).toBeInTheDocument();
      expect(screen.getByText(/Aún no hay estaciones ubicadas/)).toBeInTheDocument();
    });

    it('con alguna estación ubicada no muestra la indicación', async () => {
      simular(conImagen);
      montar('SUPERVISOR');
      await screen.findByRole('button', { name: 'Ubicar estaciones en la imagen' });
      expect(screen.queryByText(/Aún no hay estaciones ubicadas/)).toBeNull();
    });

    it('si el mapa de la visita llega sin imagen pero el plano tiene una, la visita se ve sobre la imagen, no sobre la cuadrícula', async () => {
      simular({ ...conImagen, mapas: { [VISITA_1]: mapaVisitaApi({ imagen: null, estaciones: [estacionApi()] }) } });
      montar('TECNICO_OPERADOR');
      expect(await screen.findByRole('button', { name: /^Estación 1 ·/ })).toHaveStyle({ left: '25%', top: '50%' });
      expect(screen.getByRole('img', { name: 'Imagen de fondo de Planta baja' })).toBeInTheDocument();
      expect(document.querySelector('canvas.terreno-canvas__lienzo')).toBeNull();
    });

    it('un plano sin imagen sigue mostrando la cuadrícula', async () => {
      simular(dosVisitas);
      montar();
      await screen.findByRole('region', { name: 'Resumen de Planta baja' });
      expect(screen.queryByRole('img', { name: /Imagen de fondo/ })).toBeNull();
      expect(document.querySelector('canvas')).not.toBeNull();
    });

    it('el Administrador sube una imagen PNG y el plano la muestra', async () => {
      simular();
      montar('ADMINISTRADOR');

      const campo = await screen.findByLabelText('Subir imagen del plano');
      expect(campo).not.toBeVisible();
      expect(campo).toHaveAttribute('accept', 'image/png,image/jpeg');
      const abrirArchivo = vi.spyOn(campo, 'click');
      fireEvent.click(screen.getByRole('button', { name: 'Subir imagen' }));
      expect(abrirArchivo).toHaveBeenCalledOnce();
      const archivo = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'plano.png', { type: 'image/png' });
      fireEvent.change(campo, { target: { files: [archivo] } });

      expect(await screen.findByRole('img', { name: 'Imagen de fondo de Planta baja' })).toBeInTheDocument();
      expect(llamadasApi(fetchMock, 'PUT', `/planos/${PLANO_ID}/imagen`)).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Reemplazar imagen' })).toBeInTheDocument();
    });

    it('avisa sin enviar nada si el archivo no es PNG ni JPEG', async () => {
      simular();
      montar('SUPERVISOR');
      const campo = await screen.findByLabelText('Subir imagen del plano');
      fireEvent.change(campo, { target: { files: [new File(['x'], 'plano.gif', { type: 'image/gif' })] } });
      expect(await screen.findByRole('alert')).toHaveTextContent('La imagen del plano debe ser PNG o JPEG.');
      expect(llamadasApi(fetchMock, 'POST', '/imagen/subida')).toHaveLength(0);
    });

    it('el Supervisor arrastra una estación y ubica otra con un clic; las posiciones se guardan relativas a la imagen', async () => {
      simular(conImagen);
      montar('SUPERVISOR');

      fireEvent.click(await screen.findByRole('button', { name: 'Ubicar estaciones en la imagen' }));
      const area = medirImagen();

      fireEvent.pointerDown(screen.getByRole('button', { name: /^Estación 1 ·/ }), { clientX: 100, clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(area, { clientX: 200, clientY: 120, pointerId: 1 });
      fireEvent.pointerUp(area, { clientX: 300, clientY: 150, pointerId: 1 });
      await waitFor(() => expect(llamadasApi(fetchMock, 'PUT', `/estaciones/${E1}/ubicacion`)).toHaveLength(1));
      const [, arrastre] = llamadasApi(fetchMock, 'PUT', `/estaciones/${E1}/ubicacion`)[0];
      expect(JSON.parse(String(arrastre.body))).toEqual({ posicion: { x: 0.75, y: 0.75 } });

      fireEvent.click(screen.getByRole('button', { name: 'Ubicar la estación N.° 2' }));
      expect(screen.queryByRole('complementary', { name: /Estación número/ })).toBeNull();
      fireEvent.click(area, { clientX: 40, clientY: 20 });
      await waitFor(() => expect(llamadasApi(fetchMock, 'PUT', `/estaciones/${E2}/ubicacion`)).toHaveLength(1));
      const [, clic] = llamadasApi(fetchMock, 'PUT', `/estaciones/${E2}/ubicacion`)[0];
      expect(JSON.parse(String(clic.body))).toEqual({ posicion: { x: 0.1, y: 0.1 } });

      // Al volver a leer el plano (como tras recargar), las dos quedan donde se dejaron.
      expect(await screen.findByRole('button', { name: /^Estación 2 ·/ })).toHaveStyle({ left: '10%', top: '10%' });
      expect(screen.getByRole('button', { name: /^Estación 1 ·/ })).toHaveStyle({ left: '75%', top: '75%' });
    });
  });
});
