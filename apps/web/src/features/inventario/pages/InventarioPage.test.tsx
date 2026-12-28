import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MovimientoInventario } from '@gafer/contracts';
import { InventarioPage } from './InventarioPage';
import { useSesion } from '../../../shared/api/sesion';
import { fechaLocal } from '../../../shared/lib/fecha';
import { useToasts } from '../../../shared/lib/toast';
import type { Rol } from '../../auth/model/roles';
import { cuerpoDe, INSUMO_ID, json, llamadasApi, OTRO_INSUMO_ID, simularApiInventario, stockApi } from '../pruebas/api-inventario-simulada';

const fetchMock = vi.fn();

function montar(rol: Rol = 'ADMINISTRADOR', onRegistrarInsumo?: () => void) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <div className="app-shell__stage">
        <InventarioPage rol={rol} onRegistrarInsumo={onRegistrarInsumo} />
      </div>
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

function abrirEntrada() {
  fireEvent.click(screen.getByRole('button', { name: '+ Registrar entrada' }));
  return screen.getByRole('dialog', { name: 'Registrar entrada de stock' });
}

function enviarEntrada() {
  const dialogo = screen.getByRole('dialog', { name: 'Registrar entrada de stock' });
  fireEvent.click(within(dialogo).getByRole('button', { name: 'Registrar entrada' }));
}

describe('InventarioPage (GAF-80, GAF-79)', () => {
  beforeAll(() => {
    // jsdom no implementa la apertura y el cierre de diálogos nativos.
    HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
    HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  });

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
    expect(await screen.findByText('1 insumo está en o por debajo del umbral mínimo')).toBeInTheDocument();
    const filtro = screen.getByRole('checkbox', { name: 'Solo stock bajo' });
    fireEvent.click(screen.getByRole('button', { name: 'Ver solo stock bajo' }));
    expect(filtro).toBeChecked();
    expect(screen.queryByRole('cell', { name: 'Producto Demo B' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todos' }));
    expect(filtro).not.toBeChecked();
    expect(await filaDe('Producto Demo B')).toBeInTheDocument();
  });

  it('muestra los lotes activos con sus saldos y los vencimientos disponibles', async () => {
    simularApiInventario(fetchMock, {
      stock: [
        stockApi({ lotes: [
          { lote: 'L-1', cantidadDisponible: 1.25, fechaVencimiento: '2099-02-28' },
          { lote: 'L-2', cantidadDisponible: 2.75, fechaVencimiento: null },
        ] }),
        stockApi({ insumoId: OTRO_INSUMO_ID, nombreComercial: 'Producto Demo B', lotes: [] }),
      ],
    });
    montar('SUPERVISOR');

    const columna = await screen.findByRole('columnheader', { name: 'Lotes activos' });
    const indiceColumna = (columna as HTMLTableCellElement).cellIndex;
    const celdaConLotes = within(await filaDe('Producto Demo A')).getAllByRole('cell')[indiceColumna];
    const [conVencimiento, sinVencimiento] = within(celdaConLotes).getAllByRole('listitem');
    expect(conVencimiento).toHaveTextContent('L-1 · 1.25 L');
    expect(within(conVencimiento).getByText('vence 2099-02-28')).toBeInTheDocument();
    expect(sinVencimiento).toHaveTextContent(/^L-2 · 2\.75 L$/);

    const celdaSinLotes = within(await filaDe('Producto Demo B')).getAllByRole('cell')[indiceColumna];
    expect(celdaSinLotes).toHaveTextContent(/^—$/);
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
    const { container } = montar('SUPERVISOR');
    const scrollTo = vi.fn();
    Object.defineProperty(container.firstElementChild, 'scrollTo', { value: scrollTo });

    const stock = within(await screen.findByRole('table', { name: 'Stock de insumos' }));
    const pestanaStock = screen.getByRole('tab', { name: 'Stock actual (2)' });
    const pestanaMovimientos = screen.getByRole('tab', { name: 'Movimientos recientes' });
    expect(pestanaStock).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('table', { name: 'Movimientos recientes' })).not.toBeInTheDocument();
    fireEvent.click(stock.getByRole('button', { name: 'Cantidad disponible' }));
    fireEvent.click(stock.getByRole('button', { name: 'Cantidad disponible' }));
    expect(stock.getAllByRole('row')[1]).toHaveTextContent('Producto Demo B');
    fireEvent.change(screen.getByPlaceholderText('Buscar en el stock…'), { target: { value: 'demo b' } });
    expect(stock.queryByRole('cell', { name: 'Producto Demo A' })).not.toBeInTheDocument();

    fireEvent.click(pestanaMovimientos);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 });
    expect(pestanaMovimientos).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('checkbox', { name: 'Solo stock bajo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Stock de insumos' })).not.toBeInTheDocument();
    const movimientos = within(await screen.findByRole('table', { name: 'Movimientos recientes' }));
    expect(movimientos.getAllByRole('row')[1]).toHaveTextContent('L-2');
    expect(movimientos.getByRole('columnheader', { name: 'Registro (Lima)' })).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(movimientos.getByRole('button', { name: 'Registro (Lima)' }));
    expect(movimientos.getAllByRole('row')[1]).toHaveTextContent('L-1');

    fireEvent.change(screen.getByPlaceholderText('Buscar movimientos…'), { target: { value: 'l-2' } });
    expect(movimientos.queryByRole('cell', { name: 'L-1' })).not.toBeInTheDocument();
    expect(movimientos.getByRole('cell', { name: 'Producto Demo A' })).toBeInTheDocument();

    fireEvent.keyDown(pestanaMovimientos, { key: 'ArrowLeft' });
    expect(pestanaStock).toHaveFocus();
    expect(pestanaStock).toHaveAttribute('aria-selected', 'true');
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(stock.getByRole('cell', { name: 'Producto Demo B' })).toBeInTheDocument();
    expect(stock.queryByRole('cell', { name: 'Producto Demo A' })).not.toBeInTheDocument();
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
    expect(screen.queryByRole('button', { name: 'Registrar entrada' })).not.toBeInTheDocument();
  });

  it('una entrada que cubre el faltante quita el aviso de stock insuficiente', async () => {
    simularApiInventario(fetchMock, {
      stock: [stockApi({ nombreComercial: 'Gel Demo', unidadMedida: 'G', cantidadDisponible: -180, umbralMinimo: null, bajoUmbral: false, stockInsuficiente: true })],
    });
    montar();
    await filaDe('Gel Demo');

    fireEvent.click(await screen.findByRole('button', { name: 'Registrar entrada' }));
    expect(screen.getByRole('combobox', { name: 'Producto' })).toHaveValue('Gel Demo');
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-9' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Vencimiento del lote'), { target: { value: '2099-06-30' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Proveedor Demo' } });
    enviarEntrada();

    expect(await within(await filaDe('Gel Demo')).findByText('320 G')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Stock insuficiente en/)).not.toBeInTheDocument());
  });

  it('el Supervisor consulta pero no registra entradas ni cambia umbrales (decisión C5)', async () => {
    simularApiInventario(fetchMock);
    montar('SUPERVISOR');

    await filaDe('Producto Demo A');
    expect(screen.queryByRole('button', { name: '+ Registrar entrada' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Umbral de Producto Demo A')).not.toBeInTheDocument();
  });

  it('abre el formulario bajo demanda y permite cerrarlo con Escape, el fondo y el botón', async () => {
    simularApiInventario(fetchMock);
    montar();
    await filaDe('Producto Demo A');
    expect(screen.queryByRole('combobox', { name: 'Producto' })).not.toBeInTheDocument();

    const accion = screen.getByRole('button', { name: '+ Registrar entrada' });
    const dialogo = abrirEntrada();
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    expect(within(dialogo).getByRole('button', { name: 'Cerrar' })).toHaveFocus();
    fireEvent.change(within(dialogo).getByLabelText('Lote'), { target: { value: 'L-9' } });
    fireEvent(dialogo, new Event('cancel', { cancelable: true }));
    expect(dialogo).not.toHaveAttribute('open');
    expect(accion).toHaveFocus();

    abrirEntrada();
    expect(within(dialogo).getByLabelText('Lote')).toHaveValue('');
    fireEvent.click(within(dialogo).getByRole('heading'));
    expect(dialogo).toHaveAttribute('open');
    fireEvent.click(dialogo);
    expect(dialogo).not.toHaveAttribute('open');

    abrirEntrada();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar' }));
    expect(dialogo).not.toHaveAttribute('open');
    expect(accion).toHaveFocus();
  });

  it('una entrada del Administrador se envía al servidor, sube la cantidad y quita la alerta', async () => {
    simularApiInventario(fetchMock);
    montar();
    await filaDe('Producto Demo A');

    const dialogo = abrirEntrada();
    elegirProducto('demo a');
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'l-2600' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('Fecha de ingreso'), { target: { value: '2026-12-03' } });
    fireEvent.change(screen.getByLabelText('Vencimiento del lote'), { target: { value: '2099-06-30' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Distribuidora Demo' } });
    enviarEntrada();

    await waitFor(() => expect(dialogo).not.toHaveAttribute('open'));
    expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: 'Entrada registrada: 6 L de Producto Demo A, lote L-2600.' }));
    const [post] = llamadasApi(fetchMock, 'POST', '/inventario/entradas');
    expect(cuerpoDe(post)).toEqual({ insumoId: INSUMO_ID, lote: 'L-2600', cantidad: 6, fecha: '2026-12-03', fechaVencimiento: '2099-06-30', proveedor: 'Distribuidora Demo' });
    await waitFor(async () => expect(within(await filaDe('Producto Demo A')).getByText('10 L')).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText(/en o por debajo del umbral mínimo/)).not.toBeInTheDocument());
    expect(within(abrirEntrada()).getByRole('combobox', { name: 'Producto' })).toHaveValue('');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Movimientos recientes' }));
    const movimientos = within(await screen.findByRole('table', { name: 'Movimientos recientes' }));
    expect(await movimientos.findByRole('cell', { name: /L-2600/ })).toBeInTheDocument();
  });

  it('envía el vencimiento del lote y permite buscar la entrada por esa fecha', async () => {
    simularApiInventario(fetchMock);
    montar();
    await filaDe('Producto Demo A');

    const dialogo = abrirEntrada();
    elegirProducto('demo a');
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-2700' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('Fecha de ingreso'), { target: { value: '2026-12-03' } });
    fireEvent.change(screen.getByLabelText('Vencimiento del lote'), { target: { value: '2099-02-28' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Distribuidora Demo' } });
    enviarEntrada();

    await waitFor(() => expect(dialogo).not.toHaveAttribute('open'));
    const [post] = llamadasApi(fetchMock, 'POST', '/inventario/entradas');
    expect(cuerpoDe(post)).toEqual(expect.objectContaining({ fechaVencimiento: '2099-02-28' }));

    fireEvent.click(screen.getByRole('tab', { name: 'Movimientos recientes' }));
    const movimientos = within(await screen.findByRole('table', { name: 'Movimientos recientes' }));
    fireEvent.change(screen.getByPlaceholderText('Buscar movimientos…'), { target: { value: '2099-02-28' } });
    const vencimiento = await movimientos.findByText('Vence 2099-02-28');
    expect(vencimiento.closest('td')).toHaveTextContent('L-2700');
  });

  it('valida la entrada antes de enviarla', async () => {
    simularApiInventario(fetchMock);
    montar();
    await filaDe('Producto Demo A');

    abrirEntrada();
    enviarEntrada();

    expect(await screen.findByText('Seleccione el producto.')).toBeInTheDocument();
    expect(llamadasApi(fetchMock, 'POST', '/inventario/entradas')).toHaveLength(0);
  });

  it('muestra el error del servidor si la entrada no se registra', async () => {
    simularApiInventario(fetchMock, { respuestas: { entrada: json(403, {}) } });
    montar();
    await filaDe('Producto Demo A');

    const dialogo = abrirEntrada();
    elegirProducto('Demo A');
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-1' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Vencimiento del lote'), { target: { value: '2099-06-30' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Distribuidora Demo' } });
    enviarEntrada();

    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('No tiene permiso para realizar esta acción.');
    expect(dialogo).toHaveAttribute('open');
    expect(useToasts.getState().toasts.filter((t) => t.tipo === 'error')).toEqual([]);
  });

  it('el Administrador fija el umbral mínimo de un insumo', async () => {
    simularApiInventario(fetchMock);
    montar();
    const fila = await filaDe('Producto Demo B');
    const guardar = within(fila).getByRole('button', { name: 'Guardar umbral' });
    expect(guardar).toHaveAttribute('title', 'Guardar umbral');
    expect(guardar).toHaveTextContent(/^$/);
    expect(guardar).toHaveClass('btn--secondary');
    expect(within(fila).getByRole('cell', { name: '20 KG' })).toBeInTheDocument();
    expect(within(fila).queryByText('KG', { exact: true })).not.toBeInTheDocument();

    fireEvent.change(within(fila).getByLabelText('Umbral de Producto Demo B'), { target: { value: '25' } });
    expect(guardar).toHaveClass('btn--primary');
    fireEvent.click(guardar);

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

    const resumen = await screen.findByText('Consumos sin descontar (1)');
    const detalle = screen.getByText(/Producto Demo A: 300 g \(lote L-1\) — La unidad g no se puede convertir a L/);
    expect(detalle).not.toBeVisible();
    fireEvent.click(resumen);
    expect(detalle).toBeVisible();
    fireEvent.click(resumen);
    expect(detalle).not.toBeVisible();
  });

  it('si el stock no carga, ofrece reintentar', async () => {
    simularApiInventario(fetchMock, { respuestas: { stock: json(500, {}) } });
    montar();
    expect(await screen.findByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
  });

  describe('lote ya vencido', () => {
    async function completar(vencimiento: string) {
      simularApiInventario(fetchMock);
      montar();
      await filaDe('Producto Demo A');
      const dialogo = abrirEntrada();
      elegirProducto('Producto Demo A');
      fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-VIEJO' } });
      fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '5' } });
      fireEvent.change(screen.getByLabelText('Vencimiento del lote'), { target: { value: vencimiento } });
      fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Proveedor Demo' } });
      return dialogo;
    }
    const enviados = () => llamadasApi(fetchMock, 'POST', '/inventario/entradas').length;

    it('advierte en el formulario y pide confirmar; al confirmar registra la entrada', async () => {
      const dialogo = await completar(fechaLocal(-1));
      expect(within(dialogo).getByRole('alert')).toHaveTextContent(/Lote vencido/);

      enviarEntrada();
      const confirmacion = await screen.findByRole('dialog', { name: 'El lote L-VIEJO ya está vencido' });
      expect(enviados()).toBe(0);
      fireEvent.click(within(confirmacion).getByRole('button', { name: 'Registrar de todos modos' }));
      await waitFor(() => expect(enviados()).toBe(1));
    });

    it('al volver a revisar no registra nada y conserva lo escrito', async () => {
      await completar(fechaLocal(-1));
      enviarEntrada();
      const confirmacion = await screen.findByRole('dialog', { name: 'El lote L-VIEJO ya está vencido' });
      fireEvent.click(within(confirmacion).getByRole('button', { name: 'Revisar la fecha' }));
      expect(screen.queryByRole('dialog', { name: 'El lote L-VIEJO ya está vencido' })).not.toBeInTheDocument();
      expect(enviados()).toBe(0);
      expect(screen.getByLabelText('Lote')).toHaveValue('L-VIEJO');
    });

    it('el lote que vence hoy se registra sin advertencia', async () => {
      const dialogo = await completar(fechaLocal());
      expect(within(dialogo).queryByRole('alert')).not.toBeInTheDocument();
      enviarEntrada();
      await waitFor(() => expect(enviados()).toBe(1));
    });
  });

  describe('producto que no está en la lista', () => {
    it('el Administrador ve la ayuda bajo el producto y el enlace abre el alta de insumos', async () => {
      simularApiInventario(fetchMock);
      const registrarInsumo = vi.fn();
      montar('ADMINISTRADOR', registrarInsumo);
      await filaDe('Producto Demo A');

      const formulario = abrirEntrada();
      expect(within(formulario).getByText(/¿El producto no está en la lista\? Regístrelo en/)).toBeInTheDocument();
      fireEvent.click(within(formulario).getByRole('button', { name: 'Mantenimiento › Insumos' }));
      expect(registrarInsumo).toHaveBeenCalledTimes(1);
    });

    it('sin acceso al alta de insumos la ayuda pide al Administrador que lo registre, sin enlace', async () => {
      simularApiInventario(fetchMock);
      montar('ADMINISTRADOR');
      await filaDe('Producto Demo A');
      abrirEntrada();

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
      expect(screen.queryByRole('button', { name: '+ Registrar entrada' })).not.toBeInTheDocument();
    });
  });

  describe('momento de los errores de la entrada', () => {
    it('elegir el producto no muestra errores en los demás campos', async () => {
      simularApiInventario(fetchMock);
      montar();
      await filaDe('Producto Demo A');

      abrirEntrada();
      elegirProducto('Demo A');
      fireEvent.blur(screen.getByLabelText('Producto'));

      expect(screen.queryByText('Campo obligatorio.')).not.toBeInTheDocument();
      expect(screen.queryByText('Ingrese una cantidad mayor a 0.')).not.toBeInTheDocument();
    });

    it('al salir de un campo vacío muestra solo el error de ese campo', async () => {
      simularApiInventario(fetchMock);
      montar();
      await filaDe('Producto Demo A');

      abrirEntrada();
      elegirProducto('Demo A');
      fireEvent.blur(screen.getByLabelText('Cantidad'));

      expect(screen.getByText('Ingrese una cantidad mayor a 0.')).toBeInTheDocument();
      expect(screen.queryByText('Campo obligatorio.')).not.toBeInTheDocument();
    });

    it('al intentar registrar muestra todos los errores pendientes', async () => {
      simularApiInventario(fetchMock);
      montar();
      await filaDe('Producto Demo A');

      abrirEntrada();
      elegirProducto('Demo A');
      enviarEntrada();

      expect(screen.getAllByText('Campo obligatorio.')).toHaveLength(3);
      expect(screen.getByText('Ingrese una cantidad mayor a 0.')).toBeInTheDocument();
    });
  });
});
