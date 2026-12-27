import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MovimientoInventario } from '@gafer/contracts';
import { InventarioPage } from './InventarioPage';
import { useSesion } from '../../../shared/api/sesion';
import { useToasts } from '../../../shared/lib/toast';
import type { Rol } from '../../auth/model/roles';
import { cuerpoDe, INSUMO_ID, json, llamadasApi, simularApiInventario, stockApi } from '../pruebas/api-inventario-simulada';

const fetchMock = vi.fn();

function montar(rol: Rol = 'ADMINISTRADOR', onRegistrarInsumo?: () => void) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <InventarioPage rol={rol} onRegistrarInsumo={onRegistrarInsumo} />
    </QueryClientProvider>,
  );
}

async function filaDe(producto: string): Promise<HTMLElement> {
  const tabla = await screen.findByRole('table', { name: 'Stock de insumos' });
  return within(tabla).getByRole('cell', { name: producto }).closest('tr') as HTMLElement;
}

function elegirProducto(nombre: string) {
  const producto = screen.getByRole('combobox', { name: 'Producto' });
  fireEvent.change(producto, { target: { value: nombre } });
  fireEvent.keyDown(producto, { key: 'Enter' });
}

describe('InventarioPage (GAF-80, GAF-79)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
    useToasts.setState({ toasts: [] });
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

  it('busca y ordena el stock y los movimientos recientes de forma independiente', async () => {
    const anterior: MovimientoInventario = {
      id: 'anterior', insumoId: INSUMO_ID, tipo: 'ENTRADA', cantidad: 4, unidad: 'L', lote: 'L-1',
      proveedor: 'Distribuidora Norte', fecha: '2026-12-01', createdAt: '2026-12-01T12:00:00.000Z',
      cantidadRegistrada: null, unidadRegistrada: null, inspeccionId: null, actorUsuario: null,
    };
    simularApiInventario(fetchMock, {
      movimientos: [anterior, { ...anterior, id: 'reciente', tipo: 'CONSUMO', cantidad: -2, lote: 'L-2', createdAt: '2026-12-02T12:00:00.000Z' }],
    });
    montar('SUPERVISOR');

    const stock = within(await screen.findByRole('table', { name: 'Stock de insumos' }));
    const movimientos = within(await screen.findByRole('table', { name: 'Movimientos recientes' }));
    fireEvent.click(stock.getByRole('button', { name: 'Cantidad disponible' }));
    fireEvent.click(stock.getByRole('button', { name: 'Cantidad disponible' }));
    expect(stock.getAllByRole('row')[1]).toHaveTextContent('Producto Demo B');
    expect(movimientos.getAllByRole('row')[1]).toHaveTextContent('L-2');
    expect(movimientos.getByRole('columnheader', { name: 'Registro (Lima)' })).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(movimientos.getByRole('button', { name: 'Registro (Lima)' }));
    expect(movimientos.getAllByRole('row')[1]).toHaveTextContent('L-1');

    fireEvent.change(screen.getByPlaceholderText('Buscar en el stock…'), { target: { value: 'demo b' } });
    fireEvent.change(screen.getByPlaceholderText('Buscar movimientos…'), { target: { value: 'l-2' } });
    expect(stock.queryByRole('cell', { name: 'Producto Demo A' })).not.toBeInTheDocument();
    expect(movimientos.queryByRole('cell', { name: 'L-1' })).not.toBeInTheDocument();
    expect(movimientos.getByRole('cell', { name: 'Producto Demo A' })).toBeInTheDocument();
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

    elegirProducto('Gel Demo');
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

    elegirProducto('demo a');
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'l-2600' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('Fecha de ingreso'), { target: { value: '2026-12-03' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Distribuidora Demo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    expect(await screen.findByText('Entrada registrada: 6 L de Producto Demo A, lote L-2600.')).toBeInTheDocument();
    expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: expect.stringContaining('L-2600') }));
    const movimientos = within(screen.getByRole('table', { name: 'Movimientos recientes' }));
    expect(await movimientos.findByRole('cell', { name: 'L-2600' })).toBeInTheDocument();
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

    elegirProducto('Demo A');
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-1' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Distribuidora Demo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permiso para realizar esta acción.');
    expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'error', mensaje: 'No tiene permiso para realizar esta acción.' }));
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
    await waitFor(() => expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: 'Umbral de Producto Demo B guardado.' })));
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

  describe('producto que no está en la lista', () => {
    it('el Administrador ve la ayuda bajo el producto y el enlace abre el alta de insumos', async () => {
      simularApiInventario(fetchMock);
      const registrarInsumo = vi.fn();
      montar('ADMINISTRADOR', registrarInsumo);
      await filaDe('Producto Demo A');

      const formulario = screen.getByRole('group', { name: 'Registrar entrada de stock' });
      expect(within(formulario).getByText(/¿El producto no está en la lista\? Regístrelo en/)).toBeInTheDocument();
      fireEvent.click(within(formulario).getByRole('button', { name: 'Mantenimiento › Insumos' }));
      expect(registrarInsumo).toHaveBeenCalledTimes(1);
    });

    it('sin acceso al alta de insumos la ayuda pide al Administrador que lo registre, sin enlace', async () => {
      simularApiInventario(fetchMock);
      montar('ADMINISTRADOR');
      await filaDe('Producto Demo A');

      expect(screen.getByText('¿El producto no está en la lista? Pida al Administrador que lo registre en Mantenimiento › Insumos.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Mantenimiento › Insumos' })).not.toBeInTheDocument();
    });

    it('con el catálogo vacío el Supervisor ve la ayuda sin enlace aunque reciba la acción', async () => {
      simularApiInventario(fetchMock, { stock: [] });
      montar('SUPERVISOR', vi.fn());

      expect(await screen.findByText('No hay insumos activos en el catálogo.')).toBeInTheDocument();
      expect(screen.getByText(/Pida al Administrador que lo registre en Mantenimiento › Insumos\./)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Mantenimiento › Insumos' })).not.toBeInTheDocument();
    });

    it('con el catálogo vacío el Administrador tiene el enlace para registrar el primer insumo', async () => {
      simularApiInventario(fetchMock, { stock: [] });
      const registrarInsumo = vi.fn();
      montar('ADMINISTRADOR', registrarInsumo);

      fireEvent.click(await screen.findByRole('button', { name: 'Mantenimiento › Insumos' }));
      expect(registrarInsumo).toHaveBeenCalledTimes(1);
    });
  });

  describe('momento de los errores de la entrada', () => {
    it('elegir el producto no muestra errores en los demás campos', async () => {
      simularApiInventario(fetchMock);
      montar();
      await filaDe('Producto Demo A');

      elegirProducto('Demo A');
      fireEvent.blur(screen.getByLabelText('Producto'));

      expect(screen.queryByText('Campo obligatorio.')).not.toBeInTheDocument();
      expect(screen.queryByText('Ingrese una cantidad mayor a 0.')).not.toBeInTheDocument();
    });

    it('al salir de un campo vacío muestra solo el error de ese campo', async () => {
      simularApiInventario(fetchMock);
      montar();
      await filaDe('Producto Demo A');

      elegirProducto('Demo A');
      fireEvent.blur(screen.getByLabelText('Cantidad'));

      expect(screen.getByText('Ingrese una cantidad mayor a 0.')).toBeInTheDocument();
      expect(screen.queryByText('Campo obligatorio.')).not.toBeInTheDocument();
    });

    it('al intentar registrar muestra todos los errores pendientes', async () => {
      simularApiInventario(fetchMock);
      montar();
      await filaDe('Producto Demo A');

      elegirProducto('Demo A');
      fireEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }));

      expect(screen.getAllByText('Campo obligatorio.')).toHaveLength(2);
      expect(screen.getByText('Ingrese una cantidad mayor a 0.')).toBeInTheDocument();
    });
  });
});
