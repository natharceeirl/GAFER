import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClientesModule } from './ClientesModule';
import { useSesion } from '../../../shared/api/sesion';
import { useToasts } from '../../../shared/lib/toast';
import type { Rol } from '../../auth/model/roles';
import { cuerpoDe, estadoSoloCliente, llamadasA, sedeEjemplo, simularApiExpediente, type EstadoSimulado } from '../pruebas/api-expediente-simulada';
import { esperarToast } from '../../../shared/lib/toast-pruebas';
import { AvisoCambiosSinGuardar } from '../../../shared/ui/molecules/AvisoCambiosSinGuardar';

const fetchMock = vi.fn();

interface Opciones {
  rol?: Rol;
  iniciarEnAltaRapida?: boolean;
  onProgramarVisita?: (seleccion: { clienteId: string; proyectoId: string; servicioId: string | null }) => void;
}

function montar(estado: EstadoSimulado, { rol = 'ADMINISTRADOR', iniciarEnAltaRapida, onProgramarVisita = () => {} }: Opciones = {}) {
  simularApiExpediente(fetchMock, estado);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ClientesModule
       
        rol={rol}
        onAbrirMapaMurino={() => {}}
        onProgramarVisita={onProgramarVisita}
        iniciarEnAltaRapida={iniciarEnAltaRapida}
      />
      <AvisoCambiosSinGuardar />
    </QueryClientProvider>,
  );
}

/** Elige un distrito de la lista con buscador; vacío lo limpia. */
function elegirDistrito(distrito: string) {
  if (distrito === '') {
    fireEvent.click(within(screen.getByLabelText('Distrito').closest('.cb') as HTMLElement).getByRole('button', { name: 'Limpiar selección' }));
    return;
  }
  fireEvent.change(screen.getByLabelText('Distrito'), { target: { value: distrito } });
  fireEvent.click(screen.getByRole('option', { name: distrito }));
}

function escribir(etiqueta: string, valor: string) {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
}

/** Cuenta los clics en botones que no son de llenar datos (los de guardar cada paso sí cuentan). */
let clics = 0;
function pulsar(boton: HTMLElement) {
  clics += 1;
  fireEvent.click(boton);
}

const pasoActual = () => screen.getByRole('navigation', { name: 'Alta rápida de cliente' });
const volverLista = () => screen.getByRole('button', { name: 'Volver a la lista de clientes' });
const confirmarSalida = () => screen.getByRole('dialog', { name: 'Hay cambios sin guardar' });

function comprobarPaso(numero: number, nombre: string, titulo: string) {
  const indicador = pasoActual();
  // El plano (paso 4) es opcional y se anuncia desde el inicio; el resumen cierra el alta sin número.
  expect(indicador).toHaveTextContent(numero === 4 ? 'Resumen del alta' : `Paso ${numero} de 4`);
  expect(within(indicador).getByText('Plano (opcional, solo desratización)')).toBeInTheDocument();
  expect(within(indicador).getByText(nombre)).toHaveAttribute('aria-current', 'step');
  const encabezado = screen.getByRole('heading', { name: titulo });
  expect(indicador.compareDocumentPosition(encabezado) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

function comprobarSalidaUnica() {
  expect(volverLista()).toBeEnabled();
  expect(screen.queryByRole('button', { name: /^(Cancelar|Volver sin guardar|Salir del alta rápida)$/ })).not.toBeInTheDocument();
}

async function llenarCliente() {
  await waitFor(() => expect(within(screen.getByLabelText('Giro del negocio')).getByRole('option', { name: 'Alimentos' })).toBeInTheDocument());
  escribir('Razón social', 'Muestra Alimentos S.A.C.');
  escribir('RUC', '20611122242');
  escribir('Código corto', 'muestra');
  escribir('Dirección fiscal', 'Av. Ejército 101');
  escribir('Giro del negocio', 'Alimentos');
  escribir('Nombre', 'Carla Pinto');
  escribir('Cargo', 'Jefa de Calidad');
  escribir('Teléfono', '959 123 456');
  escribir('Correo', 'cpinto@muestra.pe');
}

function llenarSede() {
  escribir('Nombre de la sede o local', 'planta norte');
  escribir('Dirección de la sede', 'Parque Industrial Mz. B');
  elegirDistrito('Cerro Colorado');
  escribir('Nombre', 'Luis Rojas');
  escribir('Cargo', 'Jefe de Planta');
  escribir('Teléfono', '054 223344');
}

async function llenarServicio(tipo = 'DSF') {
  fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(`^${tipo} —`) }));
  escribir('Frecuencia', 'MENSUAL');
  escribir('Área total del local', '1200');
  escribir('Área a tratar por visita', '800');
  const insumo = screen.getByRole('combobox', { name: 'Agregar insumo' });
  const equipo = screen.getByRole('combobox', { name: 'Agregar equipo' });
  await waitFor(() => {
    expect(insumo).toBeEnabled();
    expect(equipo).toBeEnabled();
  });
  fireEvent.change(insumo, { target: { value: 'Brodifacoum' } });
  fireEvent.click(screen.getByRole('option', { name: /Brodifacoum 0\.005%/ }));
  fireEvent.change(equipo, { target: { value: 'Aspersora' } });
  fireEvent.click(screen.getByRole('option', { name: /Aspersora de mochila/ }));
  fireEvent.click(screen.getByRole('radio', { name: 'No' }));
}

/** Completa los tres formularios desde la cartera y llega al resumen. */
async function recorrerAlta() {
  pulsar(await screen.findByRole('button', { name: 'Nuevo cliente' }));
  await llenarCliente();
  pulsar(screen.getByRole('button', { name: 'Registrar cliente' }));
  await screen.findByRole('heading', { name: 'Nueva sede' });
  llenarSede();
  pulsar(screen.getByRole('button', { name: 'Registrar sede' }));
  await screen.findByRole('heading', { name: 'Nuevo servicio' });
  await llenarServicio();
  pulsar(screen.getByRole('button', { name: 'Registrar servicio' }));
  await screen.findByRole('heading', { name: 'Alta completada' });
  expect(useToasts.getState().toasts.map(({ tipo, mensaje }) => [tipo, mensaje])).toEqual([
    ['exito', 'Cliente MUESTRA registrado.'],
    ['exito', 'Sede PLANTA_NORTE registrada.'],
    ['exito', expect.stringMatching(/^Servicio .* registrado/)],
  ]);
}

describe('alta rápida encadenada: cliente → sede → servicio → resumen (GAF-99)', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open'); };
    useToasts.setState({ toasts: [] });
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
    clics = 0;
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('cada paso muestra su indicador y, al guardar, pasa directo al siguiente con lo recién creado', async () => {
    montar(estadoSoloCliente());
    pulsar(await screen.findByRole('button', { name: 'Nuevo cliente' }));
    comprobarPaso(1, 'Cliente', 'Nuevo cliente');
    expect(within(pasoActual()).getAllByRole('listitem').map((paso) => paso.textContent)).toEqual([
      '1. Cliente', '2. Sede', '3. Servicio', '4. Plano (opcional, solo desratización)', 'Resumen',
    ]);
    comprobarSalidaUnica();

    await llenarCliente();
    pulsar(screen.getByRole('button', { name: 'Registrar cliente' }));

    expect(await screen.findByRole('heading', { name: 'Nueva sede' })).toBeInTheDocument();
    comprobarPaso(2, 'Sede', 'Nueva sede');
    comprobarSalidaUnica();
    const opcionSinSedes = screen.getByRole('checkbox', { name: 'La empresa no tiene sedes' });
    const formularioSede = opcionSinSedes.closest('form')!;
    // El éxito ya salió en un toast; en el paso solo queda la indicación de qué sigue.
    expect(within(formularioSede).getByText('Ahora agregue la primera sede de MUESTRA.')).toHaveAttribute('role', 'status');
    expect(within(formularioSede).queryByText(/Cliente MUESTRA registrado/)).toBeNull();
    const clienteCreado = cuerpoDe(llamadasA(fetchMock, 'POST', '/clientes')[0]) as { codigoCorto: string };
    expect(clienteCreado.codigoCorto).toBe('MUESTRA');

    llenarSede();
    pulsar(screen.getByRole('button', { name: 'Registrar sede' }));

    expect(await screen.findByRole('heading', { name: 'Nuevo servicio' })).toBeInTheDocument();
    comprobarPaso(3, 'Servicio', 'Nuevo servicio');
    comprobarSalidaUnica();
    const formularioServicio = screen.getByRole('group', { name: 'Tipo de servicio (obligatorio)' }).closest('form')!;
    expect(within(formularioServicio).getByText('Ahora agregue el servicio contratado de la sede PLANTA_NORTE.')).toHaveAttribute('role', 'status');
    const sedeCreada = cuerpoDe(llamadasA(fetchMock, 'POST', '/proyectos')[0]) as { clienteId: string };
    expect(sedeCreada.clienteId).toMatch(/^aaaaaaaa-/);

    await llenarServicio();
    pulsar(screen.getByRole('button', { name: 'Registrar servicio' }));

    expect(await screen.findByRole('heading', { name: 'Alta completada' })).toBeInTheDocument();
    comprobarPaso(4, 'Resumen', 'Alta completada');
    comprobarSalidaUnica();
    const servicioCreado = cuerpoDe(llamadasA(fetchMock, 'POST', '/servicios-contratados')[0]) as { proyectoId: string };
    expect(servicioCreado.proyectoId).toMatch(/^aaaaaaaa-/);
    // Fuera de llenar datos: «Nuevo cliente» y un «Registrar» por paso.
    expect(clics).toBeLessThanOrEqual(4);
  });

  it('el resumen muestra lo registrado y ofrece agregar otro servicio, ver el expediente y programar una visita', async () => {
    const onProgramarVisita = vi.fn();
    montar(estadoSoloCliente(), { onProgramarVisita });
    await recorrerAlta();

    const resumen = screen.getByRole('region', { name: 'Resumen del alta' });
    expect(within(resumen).getByText('Muestra Alimentos S.A.C.')).toBeInTheDocument();
    expect(within(resumen).getByText('PLANTA_NORTE')).toBeInTheDocument();
    expect(within(resumen).getByText(/DSF — Desinfección/)).toBeInTheDocument();
    expect(within(resumen).getByText('Programado')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Programar visita' }));
    expect(onProgramarVisita).toHaveBeenCalledTimes(1);
    const servicioCreado = cuerpoDe(llamadasA(fetchMock, 'POST', '/servicios-contratados')[0]) as { proyectoId: string };
    expect(onProgramarVisita).toHaveBeenCalledWith({
      clienteId: expect.any(String),
      proyectoId: servicioCreado.proyectoId,
      servicioId: expect.any(String),
    });
    const [preseleccion] = onProgramarVisita.mock.calls[0] as [{ clienteId: string; servicioId: string }];
    expect(preseleccion.clienteId).not.toBe('');
    expect(preseleccion.servicioId).not.toBe('');
  });

  it('«Agregar otro servicio» vuelve al paso 3 en la misma sede y el resumen suma el nuevo servicio', async () => {
    montar(estadoSoloCliente());
    await recorrerAlta();

    fireEvent.click(screen.getByRole('button', { name: 'Agregar otro servicio' }));
    expect(await screen.findByRole('heading', { name: 'Nuevo servicio' })).toBeInTheDocument();
    expect(pasoActual()).toHaveTextContent('Paso 3 de 4');
    await llenarServicio('DSS');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar servicio' }));

    const resumen = await screen.findByRole('region', { name: 'Resumen del alta' });
    await waitFor(() => expect(within(resumen).getByText(/DSS — Desinsectación/)).toBeInTheDocument());
    expect(within(resumen).getByText(/DSF — Desinfección/)).toBeInTheDocument();
    const proyectos = llamadasA(fetchMock, 'POST', '/servicios-contratados').map((l) => (cuerpoDe(l) as { proyectoId: string }).proyectoId);
    expect(new Set(proyectos).size).toBe(1);
  });

  it('«Ver expediente» abre la ficha del cliente nuevo con su sede y el servicio programado', async () => {
    montar(estadoSoloCliente());
    await recorrerAlta();

    fireEvent.click(screen.getByRole('button', { name: 'Ver expediente' }));

    expect(await screen.findByRole('heading', { name: 'Ficha del cliente' })).toBeInTheDocument();
    const sede = (await screen.findByText('PLANTA_NORTE')).closest('li') as HTMLElement;
    expect(within(sede).getByLabelText('Estado de la sede')).toHaveTextContent('Programado');
  });

  it('volver a la lista en el paso 1 no registra nada', async () => {
    montar(estadoSoloCliente());
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }));

    fireEvent.click(volverLista());

    expect(await screen.findByRole('heading', { name: 'Cartera de clientes' })).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'POST')).toHaveLength(0);
  });

  it('en el paso 1 con cambios, permite seguir editando o confirmar la salida', async () => {
    montar(estadoSoloCliente(), { iniciarEnAltaRapida: true });
    escribir('Razón social', 'Muestra');

    fireEvent.click(volverLista());
    fireEvent.click(within(confirmarSalida()).getByRole('button', { name: 'Seguir editando' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Razón social')).toHaveValue('Muestra');

    fireEvent.click(volverLista());
    fireEvent.click(within(confirmarSalida()).getByRole('button', { name: 'Descartar cambios' }));
    expect(await screen.findByRole('heading', { name: 'Cartera de clientes' })).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'POST')).toHaveLength(0);
  });

  it('«Ver expediente» en el paso 2 abre la ficha del cliente ya registrado', async () => {
    montar(estadoSoloCliente());
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }));
    await llenarCliente();
    escribir('Avisar el vencimiento del certificado con', '60');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cliente' }));
    await screen.findByRole('heading', { name: 'Nueva sede' });

    fireEvent.click(screen.getByRole('button', { name: 'Ver expediente' }));

    expect(await screen.findByRole('heading', { name: 'Ficha del cliente' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Muestra Alimentos S.A.C.' })).toBeInTheDocument();
    expect(screen.getByText('60 días antes')).toBeInTheDocument();
    expect(await screen.findByText(/Este cliente todavía no tiene sedes/)).toBeInTheDocument();
  });

  it('volver a la lista justo después de registrar al cliente muestra al nuevo cliente en la cartera', async () => {
    montar(estadoSoloCliente(), { iniciarEnAltaRapida: true });
    await llenarCliente();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cliente' }));
    await screen.findByRole('heading', { name: 'Nueva sede' });
    expect(screen.getByRole('button', { name: 'Ver expediente' })).toBeEnabled();

    // Con la sede a medias pregunta; sin nada escrito sale directo.
    escribir('Nombre de la sede o local', 'planta');
    fireEvent.click(volverLista());
    expect(confirmarSalida()).toHaveAccessibleDescription('Si sale del alta rápida se conservará lo que ya registró y se perderá lo que no guardó.');
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'La empresa no tiene sedes' }));
    fireEvent.click(within(confirmarSalida()).getByRole('button', { name: 'Seguir editando' }));
    expect(screen.getByLabelText('Nombre de la sede o local')).toHaveValue('PLANTA');
    escribir('Nombre de la sede o local', '');
    fireEvent.click(volverLista());

    expect(await screen.findByRole('heading', { name: 'Cartera de clientes' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Ver expediente de Muestra Alimentos S.A.C.' })).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'POST', '/proyectos')).toHaveLength(0);
  });

  it('el resumen permite volver directamente a la lista de clientes', async () => {
    montar(estadoSoloCliente());
    await recorrerAlta();

    expect(screen.getByRole('button', { name: 'Ver expediente' })).toBeEnabled();
    fireEvent.click(volverLista());

    expect(await screen.findByRole('heading', { name: 'Cartera de clientes' })).toBeInTheDocument();
    const ver = await screen.findByRole('button', { name: 'Ver expediente de Muestra Alimentos S.A.C.' });
    // 0.4: el cliente recién creado aparece primero y resaltado.
    const fila = ver.closest('tr')!;
    expect(fila).toHaveClass('dt__fila--nueva');
    expect(within(screen.getByRole('table', { name: 'Cartera de clientes' })).getAllByRole('row')[1]).toBe(fila);
  });

  it('abrir el expediente en el paso 3 conserva la sede registrada', async () => {
    montar(estadoSoloCliente());
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }));
    await llenarCliente();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cliente' }));
    await screen.findByRole('heading', { name: 'Nueva sede' });
    llenarSede();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar sede' }));
    await screen.findByRole('heading', { name: 'Nuevo servicio' });

    fireEvent.click(screen.getByRole('button', { name: 'Ver expediente' }));

    expect(await screen.findByRole('heading', { name: 'Ficha del cliente' })).toBeInTheDocument();
    expect(await screen.findByText('PLANTA_NORTE')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'POST', '/servicios-contratados')).toHaveLength(0);
  });

  it('un error del servidor en un paso queda en el formulario y no avanza', async () => {
    const estado = estadoSoloCliente();
    montar(estado);
    const base = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      String(url).endsWith('/proyectos') && init?.method === 'POST'
        ? new Response(JSON.stringify({ statusCode: 400, message: 'x', errors: [{ path: 'distrito', message: 'Distrito no reconocido' }] }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          })
        : base(url, init),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }));
    await llenarCliente();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cliente' }));
    await screen.findByRole('heading', { name: 'Nueva sede' });
    llenarSede();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar sede' }));

    expect(await screen.findByText('Distrito no reconocido')).toBeInTheDocument();
    expect(pasoActual()).toHaveTextContent('Paso 2 de 4');
  });

  it('puede empezar directo en el paso 1 (acceso desde el panel de control)', async () => {
    montar(estadoSoloCliente(), { iniciarEnAltaRapida: true });

    expect(await screen.findByRole('heading', { name: 'Nuevo cliente' })).toBeInTheDocument();
    expect(pasoActual()).toHaveTextContent('Paso 1 de 4');
  });

  it('el Supervisor no ve el acceso ni puede empezar el alta', async () => {
    montar(estadoSoloCliente(), { rol: 'SUPERVISOR', iniciarEnAltaRapida: true });

    expect(await screen.findByRole('heading', { name: 'Cartera de clientes' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo cliente' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Alta rápida de cliente' })).not.toBeInTheDocument();
  });

  async function hastaElPasoSede() {
    pulsar(await screen.findByRole('button', { name: 'Nuevo cliente' }));
    await llenarCliente();
    pulsar(screen.getByRole('button', { name: 'Registrar cliente' }));
    await screen.findByRole('heading', { name: 'Nueva sede' });
  }

  it('registra un giro nuevo en el catálogo sin salir del paso del cliente', async () => {
    montar(estadoSoloCliente(), { iniciarEnAltaRapida: true });
    await llenarCliente();
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo giro' }));
    escribir('Nombre del giro', 'Logística');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar giro' }));

    await waitFor(() => expect(screen.getByLabelText('Giro del negocio')).toHaveValue('Logística'));
    comprobarPaso(1, 'Cliente', 'Nuevo cliente');
    expect(screen.getByLabelText('Razón social')).toHaveValue('Muestra Alimentos S.A.C.');
    expect(cuerpoDe(llamadasA(fetchMock, 'POST', '/catalogos-texto/giros/items')[0])).toEqual({ item: 'Logística' });
    expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: 'Giro registrado.' }));
  });

  async function hastaElPasoPlano() {
    await hastaElPasoSede();
    llenarSede();
    pulsar(screen.getByRole('button', { name: 'Registrar sede' }));
    await screen.findByRole('heading', { name: 'Nuevo servicio' });
    await llenarServicio('DRT');
    pulsar(screen.getByRole('button', { name: 'Registrar servicio' }));
    await screen.findByRole('heading', { name: 'Plano del local' });
  }

  const imagenPng = () => new File([new Uint8Array(2048)], 'plano-local.png', { type: 'image/png' });

  describe('empresa sin sedes', () => {
    it('registra la sede PRINCIPAL con la dirección fiscal y el contacto principal del cliente', async () => {
      montar(estadoSoloCliente());
      await hastaElPasoSede();

      fireEvent.click(screen.getByRole('checkbox', { name: 'La empresa no tiene sedes' }));
      expect(screen.queryByRole('heading', { name: 'Nueva sede' })).not.toBeInTheDocument();
      expect(screen.getByText('Av. Ejército 101')).toBeInTheDocument();
      expect(screen.getByText(/Carla Pinto/)).toBeInTheDocument();
      elegirDistrito('Cayma');
      pulsar(screen.getByRole('button', { name: 'Registrar sede PRINCIPAL' }));

      expect(await screen.findByRole('heading', { name: 'Nuevo servicio' })).toBeInTheDocument();
      expect(pasoActual()).toHaveTextContent('Paso 3 de 4');
      expect(cuerpoDe(llamadasA(fetchMock, 'POST', '/proyectos')[0])).toMatchObject({
        nombre: 'PRINCIPAL',
        direccionSede: 'Av. Ejército 101',
        distrito: 'Cayma',
        provincia: 'Arequipa',
        departamento: 'Arequipa',
        contactoNombre: 'Carla Pinto',
        contactoCargo: 'Jefa de Calidad',
        contactoTelefono: '959 123 456',
      });
    });

    it('sin distrito no registra la sede y lo indica', async () => {
      montar(estadoSoloCliente());
      await hastaElPasoSede();

      fireEvent.click(screen.getByRole('checkbox', { name: 'La empresa no tiene sedes' }));
      pulsar(screen.getByRole('button', { name: 'Registrar sede PRINCIPAL' }));

      const aviso = screen.getByRole('alert');
      expect(aviso).toBeVisible();
      expect(aviso).toHaveTextContent('Hay 1 campo por corregir.');
      expect(screen.getByLabelText('Distrito')).toHaveFocus();
      expect(await screen.findByText('Campo obligatorio.')).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'POST', '/proyectos')).toHaveLength(0);
      expect(pasoActual()).toHaveTextContent('Paso 2 de 4');
    });

    it('desmarcar la opción vuelve al formulario completo de la sede', async () => {
      montar(estadoSoloCliente());
      await hastaElPasoSede();
      const opcion = () => screen.getByRole('checkbox', { name: 'La empresa no tiene sedes' });

      fireEvent.click(opcion());
      expect(opcion()).toHaveFocus();
      fireEvent.click(opcion());

      expect(screen.getByRole('heading', { name: 'Nueva sede' })).toBeInTheDocument();
    });

    it('si el cliente ya tiene la sede PRINCIPAL la reutiliza sin crear otra', async () => {
      const estado = estadoSoloCliente();
      // El cliente que crea el alta recibe el primer id simulado.
      estado.sedes.push({ ...sedeEjemplo(), id: 'bbbbbbbb-0000-4000-8000-000000000001', clienteId: 'aaaaaaaa-0000-4000-8000-000000000001', nombre: 'PRINCIPAL' });
      montar(estado);
      await hastaElPasoSede();

      fireEvent.click(screen.getByRole('checkbox', { name: 'La empresa no tiene sedes' }));
      pulsar(screen.getByRole('button', { name: 'Continuar con la sede PRINCIPAL' }));

      expect(await screen.findByRole('heading', { name: 'Nuevo servicio' })).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'POST', '/proyectos')).toHaveLength(0);
    });
  });

  describe('plano del local en desratización', () => {
    it('reintenta solo los servicios pendientes y ofrece el plano si uno de los registrados es DRT', async () => {
      const estado = estadoSoloCliente();
      montar(estado);
      await hastaElPasoSede();
      llenarSede();
      pulsar(screen.getByRole('button', { name: 'Registrar sede' }));
      await screen.findByRole('heading', { name: 'Nuevo servicio' });
      await llenarServicio('DRT');
      fireEvent.click(screen.getByRole('checkbox', { name: 'DSF — Desinfección' }));

      const base = fetchMock.getMockImplementation()!;
      let rechazarDesinfeccion = true;
      fetchMock.mockImplementation((url: string, init?: RequestInit) => {
        if (rechazarDesinfeccion && init?.method === 'POST' && url.endsWith('/servicios-contratados') &&
          JSON.parse(String(init.body)).tipoServicio === 'DSF') {
          rechazarDesinfeccion = false;
          return Promise.resolve(new Response(JSON.stringify({ message: 'Error al registrar DSF' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }));
        }
        return base(url, init);
      });
      pulsar(screen.getByRole('button', { name: 'Registrar servicios' }));
      expect(await screen.findByText(/Ya se guardaron los siguientes servicios: DRT/)).toBeInTheDocument();
      expect(estado.servicios.map((s) => s.tipoServicio)).toEqual(['DRT']);
      expect(llamadasA(fetchMock, 'GET', '/planos')).toHaveLength(0);

      pulsar(screen.getByRole('button', { name: 'Registrar servicios' }));
      expect(await screen.findByRole('heading', { name: 'Plano del local' })).toBeInTheDocument();
      expect(estado.servicios.map((s) => s.tipoServicio)).toEqual(['DRT', 'DSF']);
      expect(llamadasA(fetchMock, 'POST', '/servicios-contratados').map((llamada) => cuerpoDe(llamada)))
        .toMatchObject([{ tipoServicio: 'DRT' }, { tipoServicio: 'DSF' }, { tipoServicio: 'DSF' }]);
      expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: '2 servicios registrados.' }));
    });

    it('tras registrar un servicio DRT pide el plano, lo crea con su imagen y muestra el resumen', async () => {
      const estado = estadoSoloCliente();
      montar(estado);
      await hastaElPasoPlano();

      expect(pasoActual()).toHaveTextContent('Paso 4 de 4 (opcional, solo desratización)');
      expect(within(pasoActual()).getByText('Plano (opcional, solo desratización)')).toHaveAttribute('aria-current', 'step');
      expect(within(pasoActual()).getByText('Servicio')).not.toHaveAttribute('aria-current');
      comprobarSalidaUnica();
      expect(screen.getByLabelText('Nombre del plano')).toHaveValue('Planta principal');
      expect(screen.getByText('Sin imagen elegida')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Imagen del plano'), { target: { files: [imagenPng()] } });
      expect(screen.getByText('plano-local.png')).toBeInTheDocument();
      expect(screen.getByText('Reemplazar imagen')).toBeInTheDocument();
      pulsar(screen.getByRole('button', { name: 'Guardar plano' }));

      expect(await screen.findByRole('heading', { name: 'Alta completada' })).toBeInTheDocument();
      comprobarPaso(4, 'Resumen', 'Alta completada');
      await esperarToast(/Plano Planta principal registrado/);
      expect(screen.queryByText(/Plano Planta principal registrado/)).toBeNull();
      const sedeId = (cuerpoDe(llamadasA(fetchMock, 'POST', '/servicios-contratados')[0]) as { proyectoId: string }).proyectoId;
      expect(cuerpoDe(llamadasA(fetchMock, 'POST', `/proyectos/${sedeId}/planos`)[0])).toMatchObject({ nombre: 'Planta principal' });
      expect(llamadasA(fetchMock, 'PUT').filter(([url]) => String(url).startsWith('https://almacen.test/'))).toHaveLength(1);
      expect(estado.planos?.[0]?.imagen).not.toBeNull();
    });

    it('se puede omitir: va al resumen sin crear el plano', async () => {
      montar(estadoSoloCliente());
      await hastaElPasoPlano();

      fireEvent.click(screen.getByRole('button', { name: 'Omitir, lo cargaré después' }));

      expect(await screen.findByRole('heading', { name: 'Alta completada' })).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'POST', '/planos')).toHaveLength(0);
    });

    it('sin imagen no guarda y lo indica', async () => {
      montar(estadoSoloCliente());
      await hastaElPasoPlano();

      pulsar(screen.getByRole('button', { name: 'Guardar plano' }));

      expect(await screen.findByText('Elija la imagen del plano.')).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'POST', '/planos')).toHaveLength(0);
    });

    it('si falla la subida de la imagen, reintentar no duplica el plano', async () => {
      const estado = estadoSoloCliente();
      estado.falloSubidaPlano = true;
      montar(estado);
      await hastaElPasoPlano();
      fireEvent.change(screen.getByLabelText('Imagen del plano'), { target: { files: [imagenPng()] } });
      pulsar(screen.getByRole('button', { name: 'Guardar plano' }));
      expect(await screen.findByText('No se pudo subir la imagen. Intente de nuevo.')).toBeInTheDocument();

      estado.falloSubidaPlano = false;
      pulsar(screen.getByRole('button', { name: 'Guardar plano' }));

      expect(await screen.findByRole('heading', { name: 'Alta completada' })).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'POST', '/planos')).toHaveLength(1);
    });

    it('si la sede ya tiene plano, no pide otro', async () => {
      montar(estadoSoloCliente());
      await hastaElPasoPlano();
      fireEvent.change(screen.getByLabelText('Imagen del plano'), { target: { files: [imagenPng()] } });
      pulsar(screen.getByRole('button', { name: 'Guardar plano' }));
      await screen.findByRole('heading', { name: 'Alta completada' });

      fireEvent.click(screen.getByRole('button', { name: 'Agregar otro servicio' }));
      await screen.findByRole('heading', { name: 'Nuevo servicio' });
      await llenarServicio('DRT');
      fireEvent.click(screen.getByRole('button', { name: 'Registrar servicio' }));

      expect(await screen.findByRole('heading', { name: 'Alta completada' })).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'POST', '/planos')).toHaveLength(1);
    });

    it('un servicio que no es de desratización no pide el plano', async () => {
      montar(estadoSoloCliente());
      await recorrerAlta();

      expect(screen.queryByRole('heading', { name: 'Plano del local' })).not.toBeInTheDocument();
      expect(llamadasA(fetchMock, 'GET', '/planos')).toHaveLength(0);
    });
  });
});
