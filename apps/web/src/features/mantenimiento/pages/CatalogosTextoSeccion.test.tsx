import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CatalogosTextoSeccion } from './CatalogosTextoSeccion';
import { esperarToast, limpiarToasts } from '../../../shared/lib/toast-pruebas';
import { useSesion } from '../../../shared/api/sesion';
import { catalogoApi, crearEstadoApi, json, llamadasA, simularApiMantenimiento, type EstadoApi } from '../pruebas/api-mantenimiento-simulada';
import { AvisoCambiosSinGuardar } from '../../../shared/ui/molecules/AvisoCambiosSinGuardar';
import { hayCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

const fetchMock = vi.fn();

const catalogos = () => [
  catalogoApi('giros', 'Giros de negocio', ['Energía', 'Alimentos']),
  catalogoApi('motivos-modificacion', 'Motivos de modificación', ['Error de digitación'], true),
];

function montar(estado: EstadoApi) {
  simularApiMantenimiento(fetchMock, estado);
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <CatalogosTextoSeccion />
      <AvisoCambiosSinGuardar />
    </QueryClientProvider>,
  );
}

const tarjeta = (titulo: string) => screen.getByRole('heading', { name: titulo }).closest('.mant-catalogo') as HTMLElement;

describe('CatalogosTextoSeccion', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    limpiarToasts();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('cambia de catálogo con un clic y conserva el borrador al volver', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));

    expect(screen.getByRole('status')).toHaveTextContent('Cargando catálogos…');
    expect(await screen.findByRole('heading', { name: 'Giros de negocio' })).toBeInTheDocument();
    const categorias = within(screen.getByRole('navigation', { name: 'Catálogos de texto' }));
    const giros = categorias.getByRole('button', { name: /^Giros de negocio/, current: true });
    const motivos = categorias.getByRole('button', { name: /^Motivos de modificación/ });
    expect(motivos).not.toHaveAttribute('aria-current');
    // Cada nombre lleva su cantidad de textos.
    expect(giros).toHaveTextContent('Giros de negocio2');
    expect(motivos).toHaveTextContent('Motivos de modificación1');
    expect(screen.queryByRole('heading', { name: 'Motivos de modificación' })).toBeNull();
    expect(within(tarjeta('Giros de negocio')).getByText('Energía')).toBeInTheDocument();
    const borrador = screen.getByRole('textbox', { name: 'Nuevo texto en Giros de negocio' });
    fireEvent.change(borrador, { target: { value: 'Minería' } });

    fireEvent.click(motivos);
    expect(motivos).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('heading', { name: 'Motivos de modificación' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Giros de negocio' })).toBeNull();

    fireEvent.click(giros);
    expect(giros).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('textbox', { name: 'Nuevo texto en Giros de negocio' })).toHaveValue('Minería');
  });

  it('un texto nuevo sin agregar cuenta como cambio sin guardar, y agregado ya no', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    const nuevo = await screen.findByLabelText('Nuevo texto en Giros de negocio');
    fireEvent.change(nuevo, { target: { value: 'Minería' } });
    expect(hayCambiosSinGuardar()).toBe(true);
    fireEvent.click(within(tarjeta('Giros de negocio')).getByRole('button', { name: 'Agregar' }));
    expect(await within(tarjeta('Giros de negocio')).findByText('Minería')).toBeInTheDocument();
    expect(hayCambiosSinGuardar()).toBe(false);
  });

  it('pregunta antes de pasar a otra acción con el texto a medio corregir', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Energía' }));
    // Sin cambios pasa de una a otra sin preguntar.
    fireEvent.click(screen.getByRole('button', { name: 'Editar Alimentos' }));
    fireEvent.change(screen.getByLabelText('Texto de Alimentos'), { target: { value: 'Alimentos y bebidas' } });

    fireEvent.click(screen.getByRole('button', { name: 'Editar Energía' }));
    expect(screen.getByRole('dialog', { name: 'Hay cambios sin guardar' })).toHaveAccessibleDescription('Si continúa se perderá lo que cambió en «Alimentos».');
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(screen.getByLabelText('Texto de Alimentos')).toHaveValue('Alimentos y bebidas');

    fireEvent.click(screen.getByRole('button', { name: 'Editar Energía' }));
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(screen.getByLabelText('Texto de Energía')).toHaveValue('Energía');
    expect(hayCambiosSinGuardar()).toBe(false);
  });

  it('el Supervisor no ve el catálogo de motivos (el API no se lo entrega)', async () => {
    montar(crearEstadoApi({ catalogos: catalogos(), rol: 'SUPERVISOR' }));

    expect(await screen.findByRole('heading', { name: 'Giros de negocio' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Motivos de modificación/ })).toBeNull();
  });

  it('aclara que editar un catálogo no cambia lo ya registrado', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    expect(await screen.findByText(/no alteran lo ya registrado/)).toBeInTheDocument();
  });

  it('agrega un texto: POST al catálogo y aparece en la lista', async () => {
    const estado = crearEstadoApi({ catalogos: catalogos() });
    montar(estado);

    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const giros = tarjeta('Giros de negocio');
    fireEvent.change(within(giros).getByLabelText('Nuevo texto en Giros de negocio'), { target: { value: ' Minería ' } });
    fireEvent.click(within(giros).getByRole('button', { name: 'Agregar' }));

    expect(await within(giros).findByText('Minería')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'POST')[0]).toMatchObject({ url: expect.stringMatching(/\/catalogos-texto\/giros\/items$/), cuerpo: { item: 'Minería' } });
    expect(within(giros).getByLabelText('Nuevo texto en Giros de negocio')).toHaveValue('');
  });

  it('en pantallas angostas el mismo cambio se hace con un selector', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    fireEvent.change(await screen.findByRole('combobox', { name: 'Catálogo' }), { target: { value: 'motivos-modificacion' } });
    expect(screen.getByRole('heading', { name: 'Motivos de modificación' })).toBeInTheDocument();
  });

  it('A3: «Agregar» está arriba de la lista; lo agregado se confirma con un toast y se ve primero y resaltado', async () => {
    const giros = ['Agroindustria', 'Alimentos', 'Banca', 'Comercio', 'Construcción', 'Educación', 'Energía', 'Hotelería', 'Minería', 'Pesca', 'Salud', 'Transporte'];
    montar(crearEstadoApi({ catalogos: [catalogoApi('giros', 'Giros de negocio', giros)] }));
    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const tarjetaGiros = tarjeta('Giros de negocio');
    const campo = within(tarjetaGiros).getByLabelText('Nuevo texto en Giros de negocio');
    const tabla = within(tarjetaGiros).getByRole('table', { name: 'Giros de negocio' });
    expect(campo.compareDocumentPosition(tabla) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Catálogo largo: tiene buscador.
    const buscador = within(tarjetaGiros).getByRole('searchbox', { name: 'Buscar en la tabla' });
    // Buscar y agregar comparten la barra.
    expect(buscador.closest('.dt__toolbar')).toContainElement(campo);

    fireEvent.change(campo, { target: { value: 'Logística fría' } });
    fireEvent.click(within(tarjetaGiros).getByRole('button', { name: 'Agregar' }));

    await esperarToast('«Logística fría» agregado a Giros de negocio.');
    const fila = (await within(tarjetaGiros).findByText('Logística fría')).closest('tr')!;
    expect(fila).toHaveClass('dt__fila--nueva');
    expect(within(tabla).getAllByRole('row')[1]).toBe(fila);
  });

  it('A3: editar y quitar también se confirman con un toast', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const giros = tarjeta('Giros de negocio');
    fireEvent.click(within(giros).getByRole('button', { name: 'Editar Energía' }));
    fireEvent.change(within(giros).getByLabelText('Texto de Energía'), { target: { value: 'Energía y minería' } });
    fireEvent.click(within(giros).getByRole('button', { name: 'Guardar' }));
    await esperarToast('Texto actualizado: «Energía y minería».');

    fireEvent.click(await within(giros).findByRole('button', { name: 'Quitar Alimentos' }));
    fireEvent.click(within(giros).getByRole('button', { name: 'Sí, quitar' }));
    await esperarToast('«Alimentos» se quitó de Giros de negocio.');
  });

  it('agregar con Enter también funciona', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const campo = within(tarjeta('Giros de negocio')).getByLabelText('Nuevo texto en Giros de negocio');

    fireEvent.change(campo, { target: { value: 'Minería' } });
    fireEvent.keyDown(campo, { key: 'Enter' });

    expect(await screen.findByText('Minería')).toBeInTheDocument();
  });

  it('no envía un texto vacío ni repetido y lo dice', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const giros = tarjeta('Giros de negocio');

    fireEvent.click(within(giros).getByRole('button', { name: 'Agregar' }));
    expect(within(giros).getByRole('alert')).toHaveTextContent('Escriba el texto que desea agregar.');

    fireEvent.change(within(giros).getByLabelText('Nuevo texto en Giros de negocio'), { target: { value: 'energía' } });
    fireEvent.click(within(giros).getByRole('button', { name: 'Agregar' }));
    expect(within(giros).getByRole('alert')).toHaveTextContent('Ese texto ya está en el catálogo.');
    expect(llamadasA(fetchMock, 'POST')).toHaveLength(0);
  });

  it('edita un texto: PUT con la lista completa y el texto reemplazado en su lugar', async () => {
    const estado = crearEstadoApi({ catalogos: catalogos() });
    montar(estado);
    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const giros = tarjeta('Giros de negocio');

    fireEvent.click(within(giros).getByRole('button', { name: 'Editar Energía' }));
    fireEvent.change(within(giros).getByLabelText('Texto de Energía'), { target: { value: 'Energía y minería' } });
    fireEvent.click(within(giros).getByRole('button', { name: 'Guardar' }));

    expect(await within(giros).findByText('Energía y minería')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PUT')[0].cuerpo).toEqual({ items: ['Energía y minería', 'Alimentos'] });
  });

  it('cancelar la edición de un texto no envía nada', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const giros = tarjeta('Giros de negocio');

    fireEvent.click(within(giros).getByRole('button', { name: 'Editar Energía' }));
    fireEvent.click(within(giros).getByRole('button', { name: 'Cancelar' }));

    expect(within(giros).getByText('Energía')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PUT')).toHaveLength(0);
  });

  it('quitar un texto pide confirmación; al volver no cambia nada', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const giros = tarjeta('Giros de negocio');

    fireEvent.click(within(giros).getByRole('button', { name: 'Quitar Alimentos' }));

    const confirmacion = within(giros).getByRole('dialog', { name: '¿Quitar «Alimentos» de Giros de negocio?' });
    expect(within(confirmacion).getByText(/no alteran lo ya registrado/)).toBeInTheDocument();
    fireEvent.click(within(confirmacion).getByRole('button', { name: 'Volver' }));

    expect(within(giros).queryByRole('dialog')).toBeNull();
    expect(within(giros).getByText('Alimentos')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PUT')).toHaveLength(0);
  });

  it('quita un texto tras confirmar: PUT sin ese texto', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const giros = tarjeta('Giros de negocio');

    fireEvent.click(within(giros).getByRole('button', { name: 'Quitar Alimentos' }));
    expect(llamadasA(fetchMock, 'PUT')).toHaveLength(0);
    fireEvent.click(within(giros).getByRole('button', { name: 'Sí, quitar' }));

    await vi.waitFor(() => expect(within(giros).queryByText('Alimentos')).toBeNull());
    expect(llamadasA(fetchMock, 'PUT')[0].cuerpo).toEqual({ items: ['Energía'] });
  });

  it('si el servidor rechaza el cambio lo muestra en la tarjeta y conserva la lista', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }));
    const lectura = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      (init?.method ?? 'GET') === 'POST' ? json(403, { statusCode: 403, message: 'Forbidden resource' }) : lectura(url, init),
    );
    await screen.findByRole('heading', { name: 'Giros de negocio' });
    const giros = tarjeta('Giros de negocio');

    fireEvent.change(within(giros).getByLabelText('Nuevo texto en Giros de negocio'), { target: { value: 'Minería' } });
    fireEvent.click(within(giros).getByRole('button', { name: 'Agregar' }));

    expect(await within(giros).findByRole('alert')).toHaveTextContent('Forbidden resource');
    expect(within(giros).getByText('Energía')).toBeInTheDocument();
    expect(within(giros).queryByText('Minería')).toBeNull();
  });

  it('si la lectura falla ofrece reintentar', async () => {
    fetchMock.mockImplementationOnce(async () => json(500, { statusCode: 500 }));
    montar(crearEstadoApi({ catalogos: catalogos() }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor no pudo completar la operación');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'Giros de negocio' })).toBeInTheDocument();
  });
});
