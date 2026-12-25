import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InventarioPage } from './InventarioPage';
import { useSesion } from '../../../shared/api/sesion';
import type { Rol } from '../../auth/model/roles';
import { cuerpoDe, INSUMO_ID, json, llamadasApi, simularApiInventario, stockApi } from '../pruebas/api-inventario-simulada';

const fetchMock = vi.fn();

function montar(rol: Rol = 'ADMINISTRADOR') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <InventarioPage rol={rol} />
    </QueryClientProvider>,
  );
}

async function filaDe(producto: string): Promise<HTMLElement> {
  return (await screen.findByRole('cell', { name: producto })).closest('tr') as HTMLElement;
}

describe('InventarioPage (GAF-80, GAF-79)', () => {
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

  it('muestra el stock real del servidor con su umbral y estado, y la alerta de stock bajo', async () => {
    simularApiInventario(fetchMock);
    montar('SUPERVISOR');

    const fila = await filaDe('Producto Demo A');
    expect(within(fila).getByText('4 L')).toBeInTheDocument();
    expect(within(fila).getByText('Reponer')).toBeInTheDocument();
    expect(within(await filaDe('Producto Demo B')).getByText('Sin umbral')).toBeInTheDocument();
    expect(await screen.findByText(/1 insumo está en o por debajo del umbral mínimo: Producto Demo A/)).toBeInTheDocument();
  });

  it('un saldo negativo se muestra como stock insuficiente, con lo que falta registrar, aunque no tenga umbral', async () => {
    simularApiInventario(fetchMock, {
      stock: [stockApi({ nombreComercial: 'Gel Demo', unidadMedida: 'G', cantidadDisponible: -180, umbralMinimo: null, bajoUmbral: false, stockInsuficiente: true })],
    });
    montar('SUPERVISOR');

    const fila = await filaDe('Gel Demo');
    expect(within(fila).getByText('-180 G')).toBeInTheDocument();
    expect(within(fila).getByText('Faltan 180 G por registrar entradas')).toBeInTheDocument();
    expect(within(fila).getByText('Stock insuficiente')).toBeInTheDocument();
    expect(await screen.findByText(/Stock insuficiente en 1 insumo: Gel Demo \(faltan 180 G\)/)).toBeInTheDocument();
  });

  it('una entrada que cubre el faltante quita el aviso de stock insuficiente', async () => {
    simularApiInventario(fetchMock, {
      stock: [stockApi({ nombreComercial: 'Gel Demo', unidadMedida: 'G', cantidadDisponible: -180, umbralMinimo: null, bajoUmbral: false, stockInsuficiente: true })],
    });
    montar();
    await filaDe('Gel Demo');

    fireEvent.change(screen.getByLabelText('Producto'), { target: { value: INSUMO_ID } });
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-9' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Proveedor Demo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    expect(await within(await filaDe('Gel Demo')).findByText('320 G')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Stock insuficiente en/)).not.toBeInTheDocument());
  });

  it('el Supervisor consulta pero no registra entradas ni cambia umbrales (decisión C5)', async () => {
    simularApiInventario(fetchMock);
    montar('SUPERVISOR');

    await filaDe('Producto Demo A');
    expect(screen.queryByRole('button', { name: 'Registrar entrada' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Umbral de Producto Demo A')).not.toBeInTheDocument();
  });

  it('una entrada del Administrador se envía al servidor, sube la cantidad y quita la alerta', async () => {
    simularApiInventario(fetchMock);
    montar();
    await filaDe('Producto Demo A');

    fireEvent.change(screen.getByLabelText('Producto'), { target: { value: INSUMO_ID } });
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'l-2600' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('Fecha de ingreso'), { target: { value: '2026-12-03' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Distribuidora Demo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    expect(await screen.findByText('Entrada registrada: 6 L de Producto Demo A, lote L-2600.')).toBeInTheDocument();
    const [post] = llamadasApi(fetchMock, 'POST', '/inventario/entradas');
    expect(cuerpoDe(post)).toEqual({ insumoId: INSUMO_ID, lote: 'L-2600', cantidad: 6, fecha: '2026-12-03', proveedor: 'Distribuidora Demo' });
    await waitFor(async () => expect(within(await filaDe('Producto Demo A')).getByText('10 L')).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText(/en o por debajo del umbral mínimo/)).not.toBeInTheDocument());
  });

  it('valida la entrada antes de enviarla', async () => {
    simularApiInventario(fetchMock);
    montar();
    await filaDe('Producto Demo A');

    fireEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    expect(await screen.findByText('Seleccione el producto.')).toBeInTheDocument();
    expect(llamadasApi(fetchMock, 'POST', '/inventario/entradas')).toHaveLength(0);
  });

  it('muestra el error del servidor si la entrada no se registra', async () => {
    simularApiInventario(fetchMock, { respuestas: { entrada: json(403, {}) } });
    montar();
    await filaDe('Producto Demo A');

    fireEvent.change(screen.getByLabelText('Producto'), { target: { value: INSUMO_ID } });
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-1' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Distribuidora Demo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    expect(await screen.findByText('No tiene permiso para realizar esta acción.')).toBeInTheDocument();
  });

  it('el Administrador fija el umbral mínimo de un insumo', async () => {
    simularApiInventario(fetchMock);
    montar();
    const fila = await filaDe('Producto Demo B');

    fireEvent.change(within(fila).getByLabelText('Umbral de Producto Demo B'), { target: { value: '25' } });
    fireEvent.click(within(fila).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(llamadasApi(fetchMock, 'PUT', `/inventario/insumos/${'55555555-5555-4555-8555-555555555555'}/umbral`)).toHaveLength(1));
    expect(cuerpoDe(llamadasApi(fetchMock, 'PUT', '/umbral')[0])).toEqual({ umbralMinimo: 25 });
    expect(await screen.findByText(/2 insumos están en o por debajo del umbral mínimo/)).toBeInTheDocument();
  });

  it('lista los consumos que no se pudieron descontar por la unidad', async () => {
    simularApiInventario(fetchMock, {
      pendientes: [
        {
          tipo: 'CONSUMO_SIN_CONVERSION',
          insumoId: INSUMO_ID,
          nombreComercial: 'Producto Demo A',
          unidadMedida: 'L',
          inspeccionId: '66666666-6666-4666-8666-666666666666',
          lote: 'L-1',
          cantidadRegistrada: 300,
          unidadRegistrada: 'g',
          motivo: 'La unidad g no se puede convertir a L',
          registradoEn: '2026-12-02T10:00:00.000Z',
        },
      ],
    });
    montar('SUPERVISOR');

    expect(await screen.findByText(/Producto Demo A: 300 g \(lote L-1\) — La unidad g no se puede convertir a L/)).toBeInTheDocument();
  });

  it('si el stock no carga, ofrece reintentar', async () => {
    simularApiInventario(fetchMock, { respuestas: { stock: json(500, {}) } });
    montar();
    expect(await screen.findByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
  });
});
