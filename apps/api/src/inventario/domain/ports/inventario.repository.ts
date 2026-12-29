import type {
  AlertaInventario,
  MovimientoInventario,
  MovimientosFiltro,
  Proveedor,
  StockInsumo,
  TipoMovimientoInventario,
  UnidadMedidaInsumo,
} from '@gafer/contracts';
import { ConsumoPendiente } from '../consumo-inspeccion';

export interface InsumoInventario {
  id: string;
  nombreComercial: string;
  unidadMedida: UnidadMedidaInsumo;
  umbralMinimo: number | null;
}

export interface ActorMovimiento {
  id: string | null;
  usuario: string;
  rol: string;
}

/** Movimiento de kardex por agregar. La cantidad va con signo y en la unidad del insumo. */
export interface NuevoMovimiento {
  tipo: TipoMovimientoInventario;
  insumoId: string;
  cantidad: number;
  unidad: UnidadMedidaInsumo;
  cantidadRegistrada?: number | null;
  unidadRegistrada?: string | null;
  lote?: string | null;
  proveedor?: string | null;
  /** AAAA-MM-DD; por defecto, la fecha del servidor (en UTC): envíela siempre que importe el día de Lima. */
  fecha?: string;
  fechaVencimiento?: string | null;
  inspeccionId?: string | null;
  actor?: ActorMovimiento;
}

export type AlertaConsumoSinConversion = Extract<AlertaInventario, { tipo: 'CONSUMO_SIN_CONVERSION' }>;

/**
 * Kardex de inventario. `contexto`: transacción abierta (opaca) en la que trabajar, p. ej. la del cierre de una
 * inspección; sin ella cada operación usa su propia conexión.
 */
export interface InventarioRepository {
  buscarInsumo(insumoId: string): Promise<InsumoInventario | null>;
  /** Proveedor del catálogo por razón social, sin distinguir mayúsculas ni espacios. */
  buscarProveedor(razonSocial: string): Promise<Pick<Proveedor, 'razonSocial' | 'estado'> | null>;
  /** Unidad de medida actual de cada insumo encontrado (los inexistentes no figuran). */
  unidadesDeInsumos(insumoIds: string[], contexto?: unknown): Promise<Map<string, UnidadMedidaInsumo>>;
  /** Suma con signo de los movimientos de la inspección, por `claveConsumo(insumoId, lote)`. */
  consumoNetoDeInspeccion(inspeccionId: string, contexto?: unknown): Promise<Map<string, number>>;
  agregarMovimientos(movimientos: NuevoMovimiento[], contexto?: unknown): Promise<void>;
  /** Reemplaza los consumos pendientes de ajuste de la inspección por los del último cierre. */
  reemplazarPendientes(inspeccionId: string, pendientes: ConsumoPendiente[], contexto?: unknown): Promise<void>;
  /** null quita el umbral. */
  fijarUmbral(insumoId: string, umbralMinimo: number | null): Promise<void>;
  /** Stock de los insumos activos (y de los inactivos que tengan movimientos), por nombre; o solo el indicado. */
  listarStock(insumoId?: string): Promise<StockInsumo[]>;
  listarMovimientos(filtro: MovimientosFiltro): Promise<MovimientoInventario[]>;
  listarPendientes(): Promise<AlertaConsumoSinConversion[]>;
}

export const INVENTARIO_REPOSITORY = Symbol('INVENTARIO_REPOSITORY');
