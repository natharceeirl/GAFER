import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MovimientoInventario } from '@gafer/contracts';
import { InventarioPage } from './InventarioPage';
import { useSesion } from '../../../shared/api/sesion';
import { fechaLocal } from '../../../shared/lib/fecha';
import { useToasts } from '../../../shared/lib/toast';
import type { Rol } from '../../auth/model/roles';
import { cuerpoDe, INSUMO_ID, json, llamadasApi, OTRO_INSUMO_ID, proveedorApi, simularApiInventario, stockApi } from '../pruebas/api-inventario-simulada';
import { AvisoCambiosSinGuardar } from '../../../shared/ui/molecules/AvisoCambiosSinGuardar';
import { hayCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

const fetchMock = vi.fn();

function montar(rol: Rol = 'ADMINISTRADOR', onRegistrarInsumo?: () => void) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <div className="app-shell__stage">
        <InventarioPage rol={rol} onRegistrarInsumo={onRegistrarInsumo} />
      </div>
      <AvisoCambiosSinGuardar />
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

async function elegirProveedor(nombre = 'Distribuidora Demo') {
  const proveedor = screen.getByLabelText('Proveedor');
  fireEvent.change(proveedor, { target: { value: nombre } });
  fireEvent.click(await screen.findByRole('option', { name: nombre }));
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

  it('H-028: Escape o la X con una entrada a medias preguntan antes de cerrarla', async () => {
    simularApiInventario(fetchMock);
    montar();
    await filaDe('Producto Demo A');
    const dialogo = abrirEntrada();
    fireEvent(dialogo, new Event('cancel', { cancelable: true }));
    expect(dialogo).not.toHaveAttribute('open');

    abrirEntrada();
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'l-9' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(screen.getByLabelText('Lote')).toHaveValue('L-9');

    fireEvent(dialogo, new Event('cancel', { cancelable: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(dialogo).not.toHaveAttribute('open');
    expect(hayCambiosSinGuardar()).toBe(false);
  });

  it('H-028: un umbral a medio cambiar cuenta como cambio sin guardar', async () => {
    simularApiInventario(fetchMock);
    montar();
    await filaDe('Producto Demo A');
    fireEvent.click(screen.getByRole('button', { name: 'Editar umbral de Producto Demo A' }));
    expect(hayCambiosSinGuardar()).toBe(false);
    fireEvent.change(screen.getByLabelText('Umbral de Producto Demo A'), { target: { value: '77' } });
    expect(hayCambiosSinGuardar()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar edición del umbral' }));
    expect(hayCambiosSinGuardar()).toBe(false);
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
    expect(within(conVencimiento).getByText('vence 28 feb 2099')).toBeInTheDocument();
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
    expect(within(fila).getByText('-180 g')).toBeInTheDocument();
    expect(within(fila).getByText('Se usó más de lo recibido: falta registrar la entrada de 180 g')).toBeInTheDocument();
    expect(within(fila).getByText('Stock insuficiente')).toBeInTheDocument();
    expect(await screen.findByText('Stock insuficiente en 1 insumo: se usó más Gel Demo del que se registró como recibido. Falta registrar la entrada de 180 g.')).toBeInTheDocument();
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
    await elegirProveedor();
    enviarEntrada();

    expect(await within(await filaDe('Gel Demo')).findByText('320 g')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Stock insuficiente en/)).not.toBeInTheDocument());
  });

  it('el Supervisor consulta pero no registra entradas ni cambia umbrales (decisión C5)', async () => {
    simularApiInventario(fetchMock);
    montar('SUPERVISOR');

    await filaDe('Producto Demo A');
    expect(screen.queryByRole('button', { name: '+ Registrar entrada' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar umbral/ })).not.toBeInTheDocument();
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
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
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
    await elegirProveedor();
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
    await elegirProveedor();
    enviarEntrada();

    await waitFor(() => expect(dialogo).not.toHaveAttribute('open'));
    const [post] = llamadasApi(fetchMock, 'POST', '/inventario/entradas');
    expect(cuerpoDe(post)).toEqual(expect.objectContaining({ fechaVencimiento: '2099-02-28' }));

    fireEvent.click(screen.getByRole('tab', { name: 'Movimientos recientes' }));
    const movimientos = within(await screen.findByRole('table', { name: 'Movimientos recientes' }));
    fireEvent.change(screen.getByPlaceholderText('Buscar movimientos…'), { target: { value: '2099-02-28' } });
    const vencimiento = await movimientos.findByText('Vence 28 feb 2099');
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
    await elegirProveedor();
    enviarEntrada();

    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('No tiene permiso para realizar esta acción.');
    expect(dialogo).toHaveAttribute('open');
    expect(useToasts.getState().toasts.filter((t) => t.tipo === 'error')).toEqual([]);
  });

  it('el Administrador fija el umbral mínimo de un insumo', async () => {
    simularApiInventario(fetchMock);
    montar();
    const fila = await filaDe('Producto Demo B');
    // Se lee como texto; el campo aparece al editar, con el foco puesto.
    expect(within(fila).getByText('Sin umbral')).toBeInTheDocument();
    expect(within(fila).queryByRole('spinbutton')).toBeNull();
    fireEvent.click(within(fila).getByRole('button', { name: 'Editar umbral de Producto Demo B' }));
    expect(within(fila).getByLabelText('Umbral de Producto Demo B')).toHaveFocus();
    expect(within(fila).getByRole('cell', { name: '20 kg' })).toBeInTheDocument();
    expect(within(fila).queryByText('kg', { exact: true })).not.toBeInTheDocument();

    fireEvent.change(within(fila).getByLabelText('Umbral de Producto Demo B'), { target: { value: '25' } });
    fireEvent.click(within(fila).getByRole('button', { name: 'Guardar umbral' }));

    await waitFor(() => expect(llamadasApi(fetchMock, 'PUT', `/inventario/insumos/${'55555555-5555-4555-8555-555555555555'}/umbral`)).toHaveLength(1));
    expect(cuerpoDe(llamadasApi(fetchMock, 'PUT', '/umbral')[0])).toEqual({ umbralMinimo: 25 });
    expect(await screen.findByText(/2 insumos están en o por debajo del umbral mínimo/)).toBeInTheDocument();
    await waitFor(() => expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: 'Umbral de Producto Demo B guardado.' })));
    await waitFor(() => expect(within(fila).getByRole('button', { name: 'Editar umbral de Producto Demo B' })).toHaveFocus());
    expect(within(fila).getByText('25 kg')).toBeInTheDocument();
  });

  it('al editar el umbral, Escape cancela sin guardar, un valor inválido se explica y vacío lo quita', async () => {
    simularApiInventario(fetchMock);
    montar();
    const fila = within(await filaDe('Producto Demo A'));
    const editar = () => fireEvent.click(fila.getByRole('button', { name: 'Editar umbral de Producto Demo A' }));
    const campo = () => fila.getByLabelText('Umbral de Producto Demo A');

    editar();
    const original = (campo() as HTMLInputElement).value;
    expect(original).not.toBe('');
    fireEvent.change(campo(), { target: { value: '99' } });
    fireEvent.keyDown(campo(), { key: 'Escape' });
    expect(fila.queryByRole('spinbutton')).toBeNull();
    expect(fila.getByRole('button', { name: 'Editar umbral de Producto Demo A' })).toHaveFocus();

    editar();
    expect(campo()).toHaveValue(Number(original));
    fireEvent.change(campo(), { target: { value: '-1' } });
    fireEvent.submit(campo().closest('form') as HTMLFormElement);
    expect(fila.getByRole('alert')).toHaveTextContent('Ingrese un número mayor o igual a 0.');
    expect(llamadasApi(fetchMock, 'PUT', '/umbral')).toHaveLength(0);

    fireEvent.change(campo(), { target: { value: '' } });
    fireEvent.submit(campo().closest('form') as HTMLFormElement);
    await waitFor(() => expect(cuerpoDe(llamadasApi(fetchMock, 'PUT', '/umbral')[0])).toEqual({ umbralMinimo: null }));
    expect(await fila.findByText('Sin umbral')).toBeInTheDocument();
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
      await elegirProveedor();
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

  it('escribe las unidades en singular o plural en el stock, los lotes, los movimientos y el aviso de la entrada', async () => {
    simularApiInventario(fetchMock, {
      stock: [
        stockApi({ nombreComercial: 'Sobre Demo', unidadMedida: 'SOBRE', cantidadDisponible: 29, lotes: [
          { lote: 'S-1', cantidadDisponible: 1, fechaVencimiento: '2099-01-01' }, { lote: 'S-2', cantidadDisponible: 28, fechaVencimiento: '2099-01-01' },
        ] }),
      ],
    });
    montar();
    const fila = await filaDe('Sobre Demo');
    expect(within(fila).getByText('29 sobres')).toBeInTheDocument();
    const [uno, varios] = within(fila).getAllByRole('listitem');
    expect(uno).toHaveTextContent('S-1 · 1 sobre');
    expect(varios).toHaveTextContent('S-2 · 28 sobres');

    abrirEntrada();
    elegirProducto('Sobre Demo');
    fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'S-3' } });
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Vencimiento del lote'), { target: { value: '2099-06-30' } });
    await elegirProveedor();
    enviarEntrada();
    await waitFor(() => expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ mensaje: 'Entrada registrada: 1 sobre de Sobre Demo, lote S-3.' })));
    fireEvent.click(screen.getByRole('tab', { name: 'Movimientos recientes' }));
    expect(await screen.findByRole('cell', { name: '1 sobre' })).toBeInTheDocument();
  });

  describe('lote que ya existe', () => {
    const lotes = [{ lote: 'L-1', cantidadDisponible: 4, fechaVencimiento: '2099-02-28' }];
    const enviados = () => llamadasApi(fetchMock, 'POST', '/inventario/entradas').length;
    async function abrirConLote(lote: string, movimientos: MovimientoInventario[] = []) {
      simularApiInventario(fetchMock, { stock: [stockApi({ lotes })], movimientos });
      montar();
      await filaDe('Producto Demo A');
      const dialogo = abrirEntrada();
      elegirProducto('Producto Demo A');
      fireEvent.change(screen.getByLabelText('Lote'), { target: { value: lote } });
      fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '5' } });
      return dialogo;
    }

    it('avisa cuánto queda, trae su vencimiento y se registra sin pedir confirmación', async () => {
      const dialogo = await abrirConLote('l-1');
      expect(within(dialogo).getByText('Este lote ya está en stock: quedan 4 L. La cantidad se sumará.')).toBeInTheDocument();
      expect(screen.getByLabelText('Vencimiento del lote')).toHaveValue('2099-02-28');
      await elegirProveedor();
      enviarEntrada();
      await waitFor(() => expect(enviados()).toBe(1));
      expect(cuerpoDe(llamadasApi(fetchMock, 'POST', '/inventario/entradas')[0])).toMatchObject({ lote: 'L-1', fechaVencimiento: '2099-02-28' });
    });

    it('al pasar a un lote nuevo retira el vencimiento que había traído, pero no el que escribió la persona', async () => {
      await abrirConLote('L-1');
      fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-15' } });
      expect(screen.getByLabelText('Vencimiento del lote')).toHaveValue('');
      fireEvent.change(screen.getByLabelText('Vencimiento del lote'), { target: { value: '2099-12-31' } });
      fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-1' } });
      expect(screen.getByLabelText('Vencimiento del lote')).toHaveValue('2099-12-31');
    });

    it('con otro vencimiento advierte en rojo y pide confirmar, sin bloquear', async () => {
      const dialogo = await abrirConLote('L-1');
      fireEvent.change(screen.getByLabelText('Vencimiento del lote'), { target: { value: '2099-03-31' } });
      expect(within(dialogo).getByRole('alert')).toHaveTextContent(/Vencimiento distinto.*28 feb 2099/);
      await elegirProveedor();
      enviarEntrada();
      const confirmacion = await screen.findByRole('dialog', { name: 'El lote L-1 tiene otro vencimiento' });
      expect(enviados()).toBe(0);
      fireEvent.click(within(confirmacion).getByRole('button', { name: 'Registrar de todos modos' }));
      await waitFor(() => expect(enviados()).toBe(1));
    });

    it('reconoce un lote agotado por sus entradas anteriores', async () => {
      const dialogo = await abrirConLote('L-0', [{
        id: 'entrada-0', insumoId: INSUMO_ID, tipo: 'ENTRADA', cantidad: 4, unidad: 'L', lote: 'L-0', proveedor: 'Distribuidora Norte', fecha: '2026-11-01',
        fechaVencimiento: '2099-05-05', createdAt: '2026-11-01T12:00:00.000Z', cantidadRegistrada: null, unidadRegistrada: null, inspeccionId: null, actorUsuario: null,
      }]);
      expect(await within(dialogo).findByText(/ya se registró antes y no tiene saldo/)).toBeInTheDocument();
      expect(screen.getByLabelText('Vencimiento del lote')).toHaveValue('2099-05-05');
    });
  });

  describe('proveedor de la entrada', () => {
    async function abrirCon(inicial: Parameters<typeof simularApiInventario>[1]) {
      simularApiInventario(fetchMock, inicial);
      montar();
      await filaDe('Producto Demo A');
      return abrirEntrada();
    }

    it('ofrece solo los proveedores activos y no acepta un texto que no se eligió', async () => {
      await abrirCon({ proveedores: [proveedorApi('Agro Demo'), proveedorApi('Agro Antiguo', 'INACTIVO')] });
      fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'agro' } });
      expect(await screen.findByRole('option', { name: 'Agro Demo' })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: 'Agro Antiguo' })).not.toBeInTheDocument();
      enviarEntrada();
      expect(document.getElementById('inv-proveedor-error')).toHaveTextContent('Campo obligatorio.');
    });

    it('propone el proveedor habitual del producto y lo retira al cambiar a uno que no tiene', async () => {
      await abrirCon({ proveedores: [proveedorApi('Agro Demo'), proveedorApi('Otro Demo')], proveedorHabitual: 'AGRO DEMO' });
      elegirProducto('demo a');
      await waitFor(() => expect(screen.getByLabelText('Proveedor')).toHaveValue('Agro Demo'));
      elegirProducto('demo b');
      await waitFor(() => expect(screen.getByLabelText('Proveedor')).toHaveValue(''));
    });

    it('no reemplaza el proveedor ya elegido ni propone uno inactivo', async () => {
      await abrirCon({ proveedores: [proveedorApi('Agro Demo'), proveedorApi('Otro Demo')], proveedorHabitual: 'Agro Demo' });
      await elegirProveedor('Otro Demo');
      elegirProducto('demo a');
      expect(screen.getByLabelText('Proveedor')).toHaveValue('Otro Demo');
      cleanup();

      await abrirCon({ proveedores: [proveedorApi('Agro Demo', 'INACTIVO')], proveedorHabitual: 'Agro Demo' });
      elegirProducto('demo a');
      await waitFor(() => expect(llamadasApi(fetchMock, 'GET', '/mantenimiento/insumos').length).toBeGreaterThan(1));
      expect(screen.getByLabelText('Proveedor')).toHaveValue('');
    });

    it('«Nuevo proveedor» lo guarda y lo deja elegido sin perder lo escrito', async () => {
      const dialogo = await abrirCon({});
      fireEvent.change(screen.getByLabelText('Lote'), { target: { value: 'L-55' } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Nuevo proveedor' }));
      const nuevo = screen.getByRole('dialog', { name: 'Nuevo proveedor' });
      fireEvent.change(within(nuevo).getByLabelText('Razón social'), { target: { value: 'Química Demo' } });
      fireEvent.click(within(nuevo).getByRole('button', { name: 'Guardar proveedor' }));

      await waitFor(() => expect(screen.getByLabelText('Proveedor')).toHaveValue('Química Demo'));
      expect(cuerpoDe(llamadasApi(fetchMock, 'POST', '/mantenimiento/proveedores')[0])).toEqual({ razonSocial: 'Química Demo' });
      expect(dialogo).toHaveAttribute('open');
      expect(screen.getByLabelText('Lote')).toHaveValue('L-55');
      expect(llamadasApi(fetchMock, 'POST', '/inventario/entradas')).toHaveLength(0);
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
