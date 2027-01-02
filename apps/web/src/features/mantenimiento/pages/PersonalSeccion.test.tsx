import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PersonalSeccion } from './PersonalSeccion';
import { useSesion } from '../../../shared/api/sesion';
import { crearEstadoApi, json, llamadasA, personalApi, simularApiMantenimiento } from '../pruebas/api-mantenimiento-simulada';
import { esperarToast, limpiarToasts } from '../../../shared/lib/toast-pruebas';

beforeEach(() => limpiarToasts());

const fetchMock = vi.fn();
const onNuevo = vi.fn();
const onEditar = vi.fn();

function montar() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <PersonalSeccion onNuevo={onNuevo} onEditar={onEditar} />
    </QueryClientProvider>,
  );
}

describe('PersonalSeccion', () => {
  beforeAll(() => {
    // jsdom no implementa el ciclo de apertura y cierre de un diálogo modal.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  });
  beforeEach(() => {
    fetchMock.mockReset();
    onNuevo.mockReset();
    onEditar.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('muestra el personal con nombre completo y cargo con su etiqueta', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ personal: [personalApi(1, { nombres: 'Marco', apellidos: 'Ponce', usuario: 'M.PONCE' })] }));
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando personal…');
    const fila = (await screen.findByText('Marco Ponce')).closest('tr') as HTMLElement;
    expect(within(fila).getByText('Técnico Operador')).toBeInTheDocument();
    expect(within(fila).getByText('M.PONCE')).toBeInTheDocument();
    expect(within(fila).getByText('Activo')).toBeInTheDocument();
  });

  it('explica que la clave se asigna desde esta lista con «Asignar contraseña»', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi());
    montar();
    expect(await screen.findByText(/asigne o cambie su contraseña con «Asignar contraseña»/)).toBeInTheDocument();
    expect(screen.queryByText(/no se define desde esta pantalla/)).toBeNull();
  });

  it('asigna la clave de una persona con usuario: valida en el navegador y la envía al API', async () => {
    const estado = crearEstadoApi({ personal: [personalApi(1, { usuario: 'N.APELLIDO1' })] });
    simularApiMantenimiento(fetchMock, estado);
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Asignar contraseña a Nombre1 Apellido1' }));
    const dialogo = screen.getByRole('dialog', { name: 'Asignar contraseña a Nombre1 Apellido1' });
    expect(within(dialogo).getByText(/Usuario N\.APELLIDO1/)).toBeInTheDocument();

    fireEvent.change(within(dialogo).getByLabelText('Nueva contraseña'), { target: { value: 'corta' } });
    fireEvent.change(within(dialogo).getByLabelText('Repita la contraseña'), { target: { value: 'corta' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar contraseña' }));
    expect(within(dialogo).getByText('La contraseña debe tener al menos 12 caracteres')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);

    fireEvent.change(within(dialogo).getByLabelText('Nueva contraseña'), { target: { value: 'Clave-Segura-2026' } });
    fireEvent.change(within(dialogo).getByLabelText('Repita la contraseña'), { target: { value: 'Clave-Segura-2025' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar contraseña' }));
    expect(within(dialogo).getByText('Las contraseñas no coinciden.')).toBeInTheDocument();

    fireEvent.change(within(dialogo).getByLabelText('Repita la contraseña'), { target: { value: 'Clave-Segura-2026' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar contraseña' }));

    await esperarToast('Contraseña de Nombre1 Apellido1 actualizada. Ya puede iniciar sesión con ella.');
    expect(screen.queryByRole('dialog')).toBeNull();
    const [llamada] = llamadasA(fetchMock, 'PATCH');
    expect(llamada.url).toMatch(/\/personal\/22222222-0000-4000-8000-000000000001\/clave$/);
    expect(llamada.cuerpo).toEqual({ clave: 'Clave-Segura-2026' });
  });

  it('sin usuario no se puede asignar la clave y lo explica', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ personal: [personalApi(1)] }));
    montar();

    const boton = await screen.findByRole('button', { name: 'Asignar contraseña a Nombre1 Apellido1' });
    expect(boton).toBeDisabled();
    expect(boton).toHaveAttribute('title', 'Primero asígnele un usuario con «Editar».');
  });

  it('abre la clave como modal, enfoca la clave nueva y devuelve el foco al cerrar con Escape', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ personal: [personalApi(1, { usuario: 'N.APELLIDO1' })] }));
    montar();

    const disparador = await screen.findByRole('button', { name: 'Asignar contraseña a Nombre1 Apellido1' });
    fireEvent.click(disparador);
    const dialogo = screen.getByRole('dialog', { name: 'Asignar contraseña a Nombre1 Apellido1' });
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    expect(within(dialogo).getByLabelText('Nueva contraseña')).toHaveFocus();

    fireEvent(dialogo, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(disparador).toHaveFocus();
    expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);
  });

  it('si el API rechaza la clave muestra su mensaje dentro del diálogo', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ personal: [personalApi(1, { usuario: 'N.APELLIDO1' })] }));
    const lectura = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      String(url).endsWith('/clave') ? json(400, { statusCode: 400, message: 'El personal debe tener un nombre de usuario asignado antes de definir su contraseña' }) : lectura(url, init),
    );
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Asignar contraseña a Nombre1 Apellido1' }));
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'Clave-Segura-2026' } });
    fireEvent.change(screen.getByLabelText('Repita la contraseña'), { target: { value: 'Clave-Segura-2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

    const dialogo = screen.getByRole('dialog');
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('antes de definir su contraseña');
  });

  it('sin personal invita a registrar a la primera persona', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi());
    montar();
    expect(await screen.findByText('Todavía no hay personal registrado.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nueva persona' }));
    expect(onNuevo).toHaveBeenCalled();
  });

  it('un 403 muestra un aviso de permiso claro', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ rol: 'SUPERVISOR' }));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permiso para ver el personal.');
    expect(screen.queryByRole('button', { name: 'Nueva persona' })).toBeNull();
  });

  it('editar entrega la persona completa', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ personal: [personalApi(1)] }));
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar a Nombre1 Apellido1' }));
    expect(onEditar).toHaveBeenCalledWith(expect.objectContaining({ dni: '40000001', cargo: 'TECNICO_OPERADOR' }));
  });

  it('desactiva y vuelve a activar a una persona', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ personal: [personalApi(1)] }));
    montar();

    const desactivar = await screen.findByRole('button', { name: 'Desactivar a Nombre1 Apellido1' });
    fireEvent.click(desactivar);
    const dialogo = screen.getByRole('dialog', { name: 'Desactivar a Nombre1 Apellido1' });
    expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);

    fireEvent.click(desactivar);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }));
    const activar = await screen.findByRole('button', { name: 'Activar a Nombre1 Apellido1' });
    await waitFor(() => expect(activar).toBeEnabled());
    expect(llamadasA(fetchMock, 'PATCH')[0].url).toMatch(/\/personal\/22222222-0000-4000-8000-000000000001\/desactivar$/);

    fireEvent.click(activar);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('button', { name: 'Desactivar a Nombre1 Apellido1' })).toBeInTheDocument();
  });

  it('si el cambio de estado falla lo avisa sin perder la lista', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ personal: [personalApi(1)] }));
    const lectura = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      (init?.method ?? 'GET') === 'PATCH' ? json(409, { statusCode: 409, message: 'No se puede desactivar' }) : lectura(url, init),
    );
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar a Nombre1 Apellido1' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se puede desactivar');
    expect(screen.getByText('Nombre1 Apellido1')).toBeInTheDocument();
  });
});
