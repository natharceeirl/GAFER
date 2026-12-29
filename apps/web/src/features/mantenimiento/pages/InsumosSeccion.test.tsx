import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InsumosSeccion } from './InsumosSeccion';
import { useSesion } from '../../../shared/api/sesion';
import { crearEstadoApi, insumoApi, json, llamadasA, simularApiMantenimiento } from '../pruebas/api-mantenimiento-simulada';

const fetchMock = vi.fn();
const onNuevo = vi.fn();
const onEditar = vi.fn();

function montar(hoy?: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <InsumosSeccion onNuevo={onNuevo} onEditar={onEditar} hoy={hoy} />
    </QueryClientProvider>,
  );
}

describe('InsumosSeccion', () => {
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
    vi.restoreAllMocks();
  });

  it('muestra "cargando" y luego los insumos del API con las etiquetas de pantalla', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ insumos: [insumoApi(1, { nombreComercial: 'Cipermetrina 25% EC', presentacion: 'LIQUIDO' })] }));
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando insumos…');
    const fila = (await screen.findByText('Cipermetrina 25% EC')).closest('tr') as HTMLElement;
    expect(within(fila).getByText('Activo')).toBeInTheDocument();
    expect(within(fila).getByText('DIG-1')).toBeInTheDocument();
    // A4: la presentación, el principio activo, la dosis y los anexos van en el detalle desplegable.
    expect(within(fila).queryByText('Líquido')).toBeNull();
    fireEvent.click(within(fila).getByRole('button', { name: 'Ver detalle de Cipermetrina 25% EC' }));
    expect(screen.getByText('Líquido')).toBeInTheDocument();
  });

  it('A4: deja visibles producto, registro DIGESA con su vigencia, estado y acciones; el resto en el detalle', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ insumos: [insumoApi(1, { nombreComercial: 'Fipromax 5 SC', principioActivo: 'Fipronil', concentracion: '5 %', dosisEstandar: '10 ml/L', fechaVencimientoRegistro: '2029-06-20' })] }));
    montar('2026-12-27');

    const tabla = await screen.findByRole('table', { name: 'Insumos' });
    expect(within(tabla).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Detalle', 'Producto', 'Registro DIGESA', 'Estado', 'Acciones']);
    const fila = screen.getByText('Fipromax 5 SC').closest('tr') as HTMLElement;
    expect(within(fila).getByText('Vence el 20 jun 2029')).toBeInTheDocument();
    expect(within(fila).queryByText('Fipronil')).toBeNull();

    fireEvent.click(within(fila).getByRole('button', { name: 'Ver detalle de Fipromax 5 SC' }));
    const detalle = fila.nextElementSibling as HTMLElement;
    expect(within(detalle).getByText('Fipronil')).toBeInTheDocument();
    expect(within(detalle).getByText('5 %')).toBeInTheDocument();
    expect(within(detalle).getByText('10 ml/L')).toBeInTheDocument();
    expect(within(detalle).getByRole('button', { name: 'Ver ficha técnica de Fipromax 5 SC' })).toBeInTheDocument();
  });

  it('marca el registro sanitario vencido o por vencer junto al N° DIGESA, con su fecha', async () => {
    simularApiMantenimiento(
      fetchMock,
      crearEstadoApi({
        insumos: [
          insumoApi(1, { nombreComercial: 'Producto Demo Vencido', fechaVencimientoRegistro: '2026-11-01' }),
          insumoApi(2, { nombreComercial: 'Producto Demo Por Vencer', fechaVencimientoRegistro: '2027-01-15' }),
          insumoApi(3, { nombreComercial: 'Producto Demo Vigente', fechaVencimientoRegistro: '2029-06-20' }),
          insumoApi(4, { nombreComercial: 'Producto Demo Sin Fecha' }),
        ],
      }),
    );
    montar('2026-11-29');

    const fila = async (nombre: string) => (await screen.findByText(nombre)).closest('tr') as HTMLElement;
    expect(within(await fila('Producto Demo Vencido')).getByText('Registro vencido')).toHaveAttribute('title', 'Venció el 1 nov 2026');
    expect(within(await fila('Producto Demo Por Vencer')).getByText('Registro por vencer')).toHaveAttribute('title', 'Vence el 15 ene 2027');
    expect(within(await fila('Producto Demo Vigente')).getByText('Vigente')).toHaveAttribute('title', 'Vence el 20 jun 2029');
    const sinFecha = await fila('Producto Demo Sin Fecha');
    expect(within(sinFecha).queryByText(/Registro vencido|Registro por vencer|Vigente/)).toBeNull();
  });

  it('spec §7.4: avisa los insumos sin autorización DIGESA y abre la resolución de los que la tienen', async () => {
    simularApiMantenimiento(
      fetchMock,
      crearEstadoApi({
        insumos: [
          insumoApi(1, { nombreComercial: 'Producto Con Resolución', resolucionKey: 'insumos/resolucion-directoral/a.pdf' }),
          insumoApi(2, { nombreComercial: 'Producto Antiguo', resolucionKey: null }),
        ],
      }),
    );
    montar();

    const con = (await screen.findByText('Producto Con Resolución')).closest('tr') as HTMLElement;
    fireEvent.click(within(con).getByRole('button', { name: 'Ver detalle de Producto Con Resolución' }));
    expect(within(con.nextElementSibling as HTMLElement).getByRole('button', { name: 'Ver autorización DIGESA de Producto Con Resolución' })).toBeInTheDocument();
    expect(within(con).queryByText('Sin autorización DIGESA')).toBeNull();
    const sin = screen.getByText('Producto Antiguo').closest('tr') as HTMLElement;
    expect(within(sin).getByText('Sin autorización DIGESA')).toHaveAttribute('title', 'Falta la resolución directoral (spec §7.4); adjúntela al editar el insumo.');
  });

  it('sin insumos invita a registrar el primero', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi());
    montar();

    expect(await screen.findByText('Todavía no hay insumos registrados.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo insumo' }));
    expect(onNuevo).toHaveBeenCalledTimes(1);
  });

  it('si la lectura falla muestra el error y reintenta', async () => {
    fetchMock.mockImplementationOnce(async () => json(500, { statusCode: 500 }));
    simularApiMantenimiento(fetchMock, crearEstadoApi({ insumos: [insumoApi(1)] }));
    montar();

    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor no pudo completar la operación');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Insumo 1')).toBeInTheDocument();
  });

  it('un 403 muestra un aviso de permiso claro, sin botón de reintentar ni de crear', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ prohibido: true }));
    montar();

    expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permiso para ver los insumos.');
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nuevo insumo' })).toBeNull();
  });

  it('editar entrega el insumo completo para precargar el formulario', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ insumos: [insumoApi(1)] }));
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Editar insumo Insumo 1' }));

    expect(onEditar).toHaveBeenCalledWith(expect.objectContaining({ nombreComercial: 'Insumo 1', registroDigesa: 'DIG-1' }));
  });

  it('desactiva un insumo y la lista lo refleja; luego lo vuelve a activar', async () => {
    const estado = crearEstadoApi({ insumos: [insumoApi(1)] });
    simularApiMantenimiento(fetchMock, estado);
    montar();

    const desactivar = await screen.findByRole('button', { name: 'Desactivar insumo Insumo 1' });
    fireEvent.click(desactivar);
    const dialogo = screen.getByRole('dialog', { name: 'Desactivar insumo Insumo 1' });
    expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);

    fireEvent.click(desactivar);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }));
    const activar = await screen.findByRole('button', { name: 'Activar insumo Insumo 1' });
    await waitFor(() => expect(activar).toBeEnabled());
    expect(screen.getByText('Inactivo')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PATCH')[0].url).toMatch(/\/insumos\/00000000-0000-4000-8000-000000000001\/desactivar$/);

    fireEvent.click(activar);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('button', { name: 'Desactivar insumo Insumo 1' })).toBeInTheDocument();
  });

  it('mientras cambia el estado deshabilita los botones de la fila', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ insumos: [insumoApi(1)] }));
    const lectura = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    let terminar = () => {};
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'PATCH') await new Promise<void>((resolver) => (terminar = resolver));
      return lectura(url, init);
    });
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar insumo Insumo 1' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Desactivar insumo Insumo 1' })).toBeDisabled());
    terminar();
    await screen.findByRole('button', { name: 'Activar insumo Insumo 1' });
  });

  it('si el cambio de estado falla lo avisa sin perder la lista', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ insumos: [insumoApi(1)] }));
    const lectura = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      (init?.method ?? 'GET') === 'PATCH' ? json(403, { statusCode: 403, message: 'Forbidden resource' }) : lectura(url, init),
    );
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar insumo Insumo 1' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Forbidden resource');
    expect(screen.getByText('Insumo 1')).toBeInTheDocument();
  });

  it('abre la ficha técnica y la MSDS con una URL de descarga prefirmada de cada clave', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ insumos: [insumoApi(1)] }));
    const abiertos: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      abiertos.push(this.href);
    });
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle de Insumo 1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ver ficha técnica de Insumo 1' }));
    await waitFor(() => expect(abiertos).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Ver hoja MSDS de Insumo 1' }));
    await waitFor(() => expect(abiertos).toHaveLength(2));

    expect(llamadasA(fetchMock, 'POST', '/storage/download-url').map((l) => l.cuerpo)).toEqual([
      { key: 'insumos/ficha-tecnica/1.pdf' },
      { key: 'insumos/hoja-msds/1.pdf' },
    ]);
    expect(abiertos[0]).toContain('almacenamiento.prueba/ver/');
  });

  it('si no se puede abrir un PDF lo avisa', async () => {
    simularApiMantenimiento(fetchMock, crearEstadoApi({ insumos: [insumoApi(1)] }));
    const lectura = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      String(url).endsWith('/storage/download-url') ? json(404, { statusCode: 404, message: 'Archivo no encontrado' }) : lectura(url, init),
    );
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle de Insumo 1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ver ficha técnica de Insumo 1' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Archivo no encontrado');
  });
});
