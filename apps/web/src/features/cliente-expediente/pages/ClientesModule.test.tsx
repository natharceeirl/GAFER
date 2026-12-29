import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClientesModule } from './ClientesModule';
import { useToasts } from '../../../shared/lib/toast';
import { useSesion } from '../../../shared/api/sesion';
import type { Rol } from '../../auth/model/roles';
import { esperarToast } from '../../../shared/lib/toast-pruebas';

const fetchMock = vi.fn();

const ID = '3f0c6d5e-0d1a-4f43-9d0e-2f3a8f6f9a11';

const resumen = {
  id: ID,
  razonSocial: 'Kappa Energía S.A.',
  ruc: '20512345671',
  codigoCorto: 'KAPPA',
  estado: 'ACTIVO',
  giroNegocio: 'Energía',
  contactoNombre: 'Rosa Quiroz',
  contactoTelefono: '959 214 380',
  contactoCorreo: 'rquiroz@kappa.pe',
};

const detalle = {
  ...resumen,
  direccionFiscal: 'Av. Víctor Andrés Belaúnde 147',
  contactoCargo: 'Jefa de Planta',
  camposExtra: { anticipacionAlertaDias: 45, Sector: 'Privado' },
};

function json(status: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
}

/** API simulada en memoria: lista, detalle, alta, edición y cambio de estado. */
function simularApi(rechazarCambioEstado = false) {
  const clientes = [{ ...detalle }];
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url);
    const metodo = init?.method ?? 'GET';
    const cuerpo = init?.body ? JSON.parse(init.body as string) : undefined;
    if (pathname === '/api/mantenimiento/catalogos-texto') {
      return json(200, [{ id: 'giros', titulo: 'Giros de negocio', items: ['Alimentos', 'Energía', 'Minería'], soloAdministrador: false }]);
    }
    if (pathname === '/api/estadisticas/clientes/resumen') {
      return json(200, {
        desde: '2025-12-03',
        hasta: '2026-12-03',
        clientes: [
          {
            clienteId: ID,
            codigoCorto: resumen.codigoCorto,
            razonSocial: resumen.razonSocial,
            ultimoServicio: '2026-11-20',
            proximaVisita: null,
            proximoVencimiento: '2027-05-19',
            visitasProgramadas: 0,
            visitasEjecutadas: 0,
            cumplimiento: null,
          },
        ],
      });
    }
    if (pathname === '/api/mantenimiento/clientes' && metodo === 'GET') {
      return json(200, { total: clientes.length, limit: 100, offset: 0, items: clientes });
    }
    if (pathname === '/api/mantenimiento/clientes' && metodo === 'POST') {
      if (clientes.some((c) => c.ruc === cuerpo.ruc)) {
        return json(409, { statusCode: 409, message: `Ya existe un cliente registrado con el RUC: ${cuerpo.ruc}` });
      }
      const nuevo = { id: '9a1c6d5e-0d1a-4f43-9d0e-2f3a8f6f9a22', estado: 'ACTIVO', ...cuerpo, giroNegocio: cuerpo.giroNegocio };
      clientes.push(nuevo);
      return json(201, nuevo);
    }
    const coincidencia = pathname.match(/^\/api\/mantenimiento\/clientes\/([^/]+)(?:\/(activar|desactivar))?$/);
    const cliente = clientes.find((c) => c.id === coincidencia?.[1]);
    if (!coincidencia || !cliente) return json(404, { statusCode: 404, message: 'Cliente no encontrado' });
    if (metodo === 'GET') return json(200, cliente);
    if (coincidencia[2]) {
      if (rechazarCambioEstado) return json(409, { message: 'No se pudo cambiar el estado del cliente.' });
      cliente.estado = coincidencia[2] === 'activar' ? 'ACTIVO' : 'INACTIVO';
      return json(200, { id: cliente.id, estado: cliente.estado });
    }
    Object.assign(cliente, cuerpo, { camposExtra: { ...cliente.camposExtra, ...cuerpo.camposExtra } });
    return json(200, cliente);
  });
  return clientes;
}

function montar(rol: Rol = 'ADMINISTRADOR', clienteInicial: string | null = null) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={cliente}>
      <ClientesModule rol={rol} onAbrirMapaMurino={() => {}} clienteInicial={clienteInicial} />
    </QueryClientProvider>,
  );
}

function escribir(etiqueta: string, valor: string) {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
}

function llamadas(metodo: string) {
  return fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === metodo);
}

describe('ClientesModule conectado al API', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
    useToasts.setState({ toasts: [] });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lista los clientes del API y abre la ficha con la anticipación configurada', async () => {
    simularApi();
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando clientes…');
    fireEvent.click(await screen.findByRole('button', { name: 'Ver expediente de Kappa Energía S.A.' }));

    expect(await screen.findByRole('heading', { name: 'Ficha del cliente' })).toBeInTheDocument();
    expect(screen.getByText('45 días antes')).toBeInTheDocument();
    expect(screen.getByText('Av. Víctor Andrés Belaúnde 147')).toBeInTheDocument();
    // Spec §7.1: los campos adicionales del cliente se ven en su ficha.
    const sector = screen.getByText('Sector').closest('div') as HTMLElement;
    expect(sector).toHaveTextContent('Privado');
  });

  it('la cartera muestra el último servicio y el vencimiento del resumen de clientes (GAF-71)', async () => {
    simularApi();
    montar();

    const fila = (await screen.findByRole('button', { name: 'Ver expediente de Kappa Energía S.A.' })).closest('tr') as HTMLElement;
    await waitFor(() => expect(fila).toHaveTextContent(/20 nov\.? 2026/));
    expect(fila).toHaveTextContent(/19 may\.? 2027/);
    const consulta = fetchMock.mock.calls.map(([url]) => String(url)).find((url) => url.includes('/estadisticas/clientes/resumen'));
    expect(consulta).toMatch(/desde=\d{4}-\d{2}-\d{2}&hasta=\d{4}-\d{2}-\d{2}/);
  });

  it('el expediente muestra el último servicio del resumen de clientes', async () => {
    simularApi();
    montar('SUPERVISOR', ID);

    const numeracion = await screen.findByLabelText('Numeración correlativa');
    await waitFor(() => expect(numeracion).toHaveTextContent(/20 nov\.? 2026/));
  });

  it('abre directamente el expediente del cliente indicado (enlace desde una alerta del panel, GAF-69)', async () => {
    simularApi();
    montar('SUPERVISOR', ID);

    expect(await screen.findByRole('heading', { name: 'Ficha del cliente' })).toBeInTheDocument();
    expect(screen.getByText('Av. Víctor Andrés Belaúnde 147')).toBeInTheDocument();
  });

  it('si el listado falla muestra el error y reintentar lo vuelve a pedir', async () => {
    fetchMock.mockResolvedValueOnce(json(500, { statusCode: 500, message: 'Ocurrió un error interno en el servidor' }));
    montar();

    expect(await screen.findByRole('alert')).toHaveTextContent(/El servidor no pudo completar la operación/);
    simularApi();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('button', { name: 'Ver expediente de Kappa Energía S.A.' })).toBeInTheDocument();
  });

  it('da de alta un cliente real: envía el cuerpo del contrato, pasa a registrar su sede y, al salir, abre su expediente', async () => {
    simularApi();
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }));

    escribir('Razón social', 'Muestra Alimentos S.A.C.');
    escribir('RUC', '20611122242');
    escribir('Código corto', 'muestra');
    escribir('Dirección fiscal', 'Av. Ejército 101');
    escribir('Giro del negocio', 'Alimentos');
    escribir('Nombre', 'Carla Pinto');
    escribir('Cargo', 'Jefa de Calidad');
    escribir('Teléfono', '959 123 456');
    escribir('Correo', 'cpinto@muestra.pe');
    escribir('Avisar el vencimiento del certificado con', '60');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cliente' }));

    await esperarToast('Cliente MUESTRA registrado.');
    expect(JSON.parse(llamadas('POST')[0][1].body)).toEqual({
      razonSocial: 'Muestra Alimentos S.A.C.',
      ruc: '20611122242',
      codigoCorto: 'MUESTRA',
      direccionFiscal: 'Av. Ejército 101',
      giroNegocio: 'Alimentos',
      contactoNombre: 'Carla Pinto',
      contactoCargo: 'Jefa de Calidad',
      contactoTelefono: '959 123 456',
      contactoCorreo: 'cpinto@muestra.pe',
      camposExtra: { anticipacionAlertaDias: 60 },
    });
    // GAF-99: el alta continúa en el paso 2 y el expediente ya está disponible.
    expect(await screen.findByRole('heading', { name: 'Nueva sede' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver expediente' }));
    expect(await screen.findByText('60 días antes')).toBeInTheDocument();
  });

  it('los giros del formulario salen del catálogo de texto del API, no de una lista fija', async () => {
    simularApi();
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }));

    await waitFor(() => expect(within(screen.getByLabelText('Giro del negocio')).getByRole('option', { name: 'Minería' })).toBeInTheDocument());
    const opciones = within(screen.getByLabelText('Giro del negocio')).getAllByRole('option').map((o) => o.textContent);
    expect(opciones).toEqual(['Seleccione un giro…', 'Alimentos', 'Energía', 'Minería']);
  });

  it('un RUC repetido (409) se marca en el campo y el formulario queda abierto', async () => {
    simularApi();
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }));
    escribir('Razón social', 'Otra Kappa');
    escribir('RUC', '20512345671');
    escribir('Código corto', 'OTRA');
    escribir('Dirección fiscal', 'Av. 1');
    escribir('Giro del negocio', 'Energía');
    escribir('Nombre', 'A');
    escribir('Cargo', 'B');
    escribir('Teléfono', '959 123 456');
    escribir('Correo', 'a@b.pe');

    fireEvent.click(screen.getByRole('button', { name: 'Registrar cliente' }));

    const aviso = await screen.findByRole('alert');
    expect(aviso).toBeVisible();
    expect(aviso).toHaveTextContent('Ya hay un cliente registrado con ese RUC.');
    expect(aviso).toHaveFocus();
    // El error queda junto al campo y en el resumen: no se repite en un toast.
    expect(useToasts.getState().toasts).toEqual([]);
    const ruc = screen.getByLabelText('RUC');
    expect(ruc).toHaveAttribute('aria-invalid', 'true');
    expect(ruc).toHaveAccessibleDescription('Ya hay un cliente registrado con ese RUC.');
    expect(screen.getByRole('button', { name: 'Registrar cliente' })).toBeEnabled();
  });

  it('edita la ficha sin tocar RUC ni código y desactiva al cliente', async () => {
    const clientes = simularApi();
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar ficha de KAPPA' }));

    expect(await screen.findByLabelText('RUC')).toBeDisabled();
    expect(screen.getByLabelText('Código corto')).toBeDisabled();
    escribir('Razón social', 'Kappa Renovación S.A.');
    escribir('Avisar el vencimiento del certificado con', '15');
    fireEvent.click(screen.getByRole('radio', { name: 'Inactivo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ficha' }));

    await esperarToast('Ficha del cliente actualizada.');
    const cuerpo = JSON.parse(llamadas('PATCH')[0][1].body);
    expect(cuerpo).not.toHaveProperty('ruc');
    expect(cuerpo).not.toHaveProperty('codigoCorto');
    expect(cuerpo).toMatchObject({ razonSocial: 'Kappa Renovación S.A.', camposExtra: { anticipacionAlertaDias: 15 } });
    expect(llamadas('PATCH')[1][0]).toMatch(/\/desactivar$/);
    expect(clientes[0]).toMatchObject({ estado: 'INACTIVO', razonSocial: 'Kappa Renovación S.A.' });
    const ficha = screen.getByRole('region', { name: 'Ficha del cliente' });
    expect(within(ficha).getByText('Inactivo')).toBeInTheDocument();
    expect(within(ficha).getByText('15 días antes')).toBeInTheDocument();
  });

  it('actualiza la cartera y avisa al desactivar y reactivar un cliente', async () => {
    simularApi();
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar cliente Kappa Energía S.A.' }));
    const dialogo = screen.getByRole('dialog', { name: 'Desactivar cliente' });
    expect(llamadas('PATCH')).toHaveLength(0);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Desactivar' }));

    const reactivar = await screen.findByRole('button', { name: 'Reactivar cliente Kappa Energía S.A.' });
    await waitFor(() => expect(reactivar).toBeEnabled());
    expect(useToasts.getState().toasts).toEqual([
      expect.objectContaining({ tipo: 'exito', mensaje: 'Cliente desactivado.' }),
    ]);
    fireEvent.click(reactivar);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await screen.findByRole('button', { name: 'Desactivar cliente Kappa Energía S.A.' });
    await waitFor(() => expect(useToasts.getState().toasts).toContainEqual(
      expect.objectContaining({ tipo: 'exito', mensaje: 'Cliente reactivado.' }),
    ));
    expect(llamadas('PATCH').map(([url]) => new URL(url).pathname)).toEqual([
      `/api/mantenimiento/clientes/${ID}/desactivar`,
      `/api/mantenimiento/clientes/${ID}/activar`,
    ]);
  });

  it('avisa si el API rechaza la desactivación y permite reintentar', async () => {
    simularApi(true);
    montar();
    const desactivar = await screen.findByRole('button', { name: 'Desactivar cliente Kappa Energía S.A.' });
    fireEvent.click(desactivar);
    const dialogo = screen.getByRole('dialog', { name: 'Desactivar cliente' });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Desactivar' }));

    await waitFor(() => expect(useToasts.getState().toasts).toEqual([
      expect.objectContaining({ tipo: 'error', mensaje: 'No se pudo cambiar el estado del cliente.' }),
    ]));
    expect(desactivar).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Reactivar cliente Kappa Energía S.A.' })).not.toBeInTheDocument();
  });

  it('el Supervisor ve la cartera sin acciones de escritura', async () => {
    simularApi();
    montar('SUPERVISOR');

    await screen.findByRole('button', { name: 'Ver expediente de Kappa Energía S.A.' });
    expect(screen.queryByRole('button', { name: 'Nuevo cliente' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar ficha de KAPPA' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Desactivar cliente|Reactivar cliente/ })).not.toBeInTheDocument();
  });

  it('si no carga la ficha ofrece reintentar y volver', async () => {
    simularApi();
    montar();
    const fila = await screen.findByRole('button', { name: 'Ver expediente de Kappa Energía S.A.' });
    fetchMock.mockResolvedValueOnce(json(500, { statusCode: 500, message: 'x' }));
    fireEvent.click(fila);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    simularApi();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Ficha del cliente' })).toBeInTheDocument());
  });
});
