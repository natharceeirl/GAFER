import type { MovimientoInventario, StockInsumo, TipoMovimientoInventario } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { fechaHoraLima } from '../../../shared/lib/fecha';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { useMovimientos } from '../api/use-inventario';
import { formatearCantidad } from '../model/entradas';

const TIPO_MOVIMIENTO: Record<TipoMovimientoInventario, string> = {
  ENTRADA: 'Entrada',
  CONSUMO: 'Consumo',
  AJUSTE_CONSUMO: 'Ajuste de consumo',
  AJUSTE: 'Ajuste',
};

const registradoEn = (m: MovimientoInventario) => fechaHoraLima(new Date(m.createdAt)).replace('T', ' ');

export function TablaMovimientos({ insumos }: { insumos: StockInsumo[] }) {
  const movimientos = useMovimientos();
  const productos = new Map(insumos.map((s) => [s.insumoId, s.nombreComercial]));
  const producto = (m: MovimientoInventario) => productos.get(m.insumoId) ?? m.insumoId;
  const tipo = (m: MovimientoInventario) => TIPO_MOVIMIENTO[m.tipo];
  const cantidad = (m: MovimientoInventario) => `${formatearCantidad(m.cantidad)} ${m.unidad}`;
  const columnas: ColumnaTabla<MovimientoInventario>[] = [
    { id: 'registro', etiqueta: 'Registro (Lima)', render: registradoEn, valorOrden: (m) => Date.parse(m.createdAt) },
    { id: 'fecha', etiqueta: 'Fecha del movimiento', render: (m) => m.fecha, valorOrden: (m) => m.fecha },
    { id: 'producto', etiqueta: 'Producto', render: producto, valorOrden: producto },
    { id: 'tipo', etiqueta: 'Tipo', render: tipo, valorOrden: tipo },
    { id: 'cantidad', etiqueta: 'Cantidad', render: cantidad, valorOrden: (m) => m.cantidad, alineacion: 'der' },
    { id: 'lote', etiqueta: 'Lote', render: (m) => m.lote ?? '—', valorOrden: (m) => m.lote },
    { id: 'proveedor', etiqueta: 'Proveedor', render: (m) => m.proveedor ?? '—', valorOrden: (m) => m.proveedor },
  ];

  return (
    <section className="inv-movimientos" aria-labelledby="inv-movimientos-titulo">
      <h2 id="inv-movimientos-titulo">Movimientos recientes</h2>
      {movimientos.isPending ? (
        <EstadoCargando mensaje="Cargando movimientos…" />
      ) : movimientos.isError ? (
        <EstadoError mensaje={mensajeDeError(movimientos.error)} onReintentar={() => void movimientos.refetch()} />
      ) : (
        <DataTable
          ariaLabel="Movimientos recientes"
          filas={movimientos.data}
          clave={(m) => m.id}
          columnas={columnas}
          ordenInicial={{ columnaId: 'registro', direccion: 'desc' }}
          busqueda={{
            placeholder: 'Buscar movimientos…',
            textoBusqueda: (m) => [registradoEn(m), m.fecha, producto(m), tipo(m), cantidad(m), m.lote, m.proveedor].join(' '),
          }}
          mensajeVacio={movimientos.data.length ? 'Ningún movimiento coincide con la búsqueda.' : 'No hay movimientos registrados.'}
        />
      )}
    </section>
  );
}
