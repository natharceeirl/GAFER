import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSesion } from '../../../shared/api/sesion';
import { crearEstadoApi, llamadasA, proveedorApi, simularApiMantenimiento, type EstadoApi } from '../pruebas/api-mantenimiento-simulada';
import { MantenimientoPage } from './MantenimientoPage';

const fetchMock = vi.fn();

function montar(estado: Partial<EstadoApi> = {}) {
  simularApiMantenimiento(fetchMock, crearEstadoApi(estado));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MantenimientoPage rol="ADMINISTRADOR" />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Proveedores' }));
}

const escribir = (campo: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(campo), { target: { value } });

describe('Mantenimiento › Proveedores', () => {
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

  it('registra un proveedor solo con la razón social y lo muestra en la lista', async () => {
    montar();
    expect(await screen.findByText('Todavía no hay proveedores registrados.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    escribir('Razón social', '  Agro   Demo ');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar proveedor' }));

    expect(await screen.findByRole('cell', { name: 'Agro Demo' })).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'POST', '/proveedores')[0].cuerpo).toEqual({
      razonSocial: 'Agro Demo', ruc: null, contactoNombre: null, contactoTelefono: null, contactoCorreo: null,
    });
  });

  it('valida la razón social y los datos opcionales antes de enviar', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo proveedor' }));
    escribir(/^RUC/, '20-5085');
    expect(screen.getByLabelText(/^RUC/)).toHaveValue('205085');
    escribir('Teléfono', '123');
    escribir('Correo', 'ventas@');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar proveedor' }));

    for (const campo of ['Razón social', /^RUC/, 'Teléfono', 'Correo']) expect(screen.getByLabelText(campo)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Ingrese un correo válido, por ejemplo nombre@empresa.pe.')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'POST')).toHaveLength(0);
  });

  it('muestra junto a la razón social el aviso de un proveedor repetido, y lo retira al corregir', async () => {
    montar({ proveedores: [proveedorApi(1, { razonSocial: 'Agro Demo', estado: 'INACTIVO' })] });
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo proveedor' }));
    escribir('Razón social', 'AGRO DEMO');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar proveedor' }));

    expect(await screen.findByText(/pero está inactivo/)).toBeInTheDocument();
    escribir('Razón social', 'Agro Demo 2');
    await waitFor(() => expect(screen.queryByText(/pero está inactivo/)).not.toBeInTheDocument());
  });

  it('edita un proveedor registrado', async () => {
    const existente = proveedorApi(1, { razonSocial: 'Agro Demo', contactoTelefono: '958123456' });
    montar({ proveedores: [existente] });
    fireEvent.click(await screen.findByRole('button', { name: 'Editar proveedor Agro Demo' }));
    expect(screen.getByLabelText('Teléfono')).toHaveValue('958123456');
    escribir('Persona de contacto', 'Ana Ramos');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar proveedor' }));

    expect(await screen.findByRole('cell', { name: 'Ana Ramos' })).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PATCH', String(existente.id))[0].cuerpo).toMatchObject({ razonSocial: 'Agro Demo', contactoNombre: 'Ana Ramos' });
  });

  it('confirma antes de desactivar y activa directamente; no ofrece borrar', async () => {
    montar({ proveedores: [proveedorApi(1, { razonSocial: 'Agro Demo' })] });
    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar proveedor Agro Demo' }));
    expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Desactivar proveedor Agro Demo' })).getByRole('button', { name: 'Desactivar' }));

    const activar = await screen.findByRole('button', { name: 'Activar proveedor Agro Demo' });
    expect(screen.queryByRole('button', { name: /eliminar|borrar/i })).not.toBeInTheDocument();
    await waitFor(() => expect(activar).toBeEnabled());
    fireEvent.click(activar);
    expect(await screen.findByRole('button', { name: 'Desactivar proveedor Agro Demo' })).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PATCH').map((l) => l.cuerpo)).toEqual([{ estado: 'INACTIVO' }, { estado: 'ACTIVO' }]);
  });

  it('la ficha del insumo elige el proveedor de la lista y permite agregar uno', async () => {
    montar({ proveedores: [proveedorApi(1, { razonSocial: 'Agro Demo' }), proveedorApi(2, { razonSocial: 'Antiguo', estado: 'INACTIVO' })] });
    fireEvent.click(screen.getByRole('button', { name: 'Insumos' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo insumo' }));
    const campo = screen.getByLabelText('Proveedor (opcional)');
    fireEvent.click(campo);
    fireEvent.click(await screen.findByRole('option', { name: 'Agro Demo' }));
    expect(campo).toHaveValue('Agro Demo');
    fireEvent.click(campo);
    expect(screen.queryByRole('option', { name: 'Antiguo' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo proveedor' });
    fireEvent.change(within(dialogo).getByLabelText('Razón social'), { target: { value: 'antiguo' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar proveedor' }));
    expect(await within(dialogo).findByText(/pero está inactivo/)).toBeInTheDocument();
    fireEvent.change(within(dialogo).getByLabelText('Razón social'), { target: { value: 'Química Demo' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar proveedor' }));
    await waitFor(() => expect(campo).toHaveValue('Química Demo'));
  });
});
