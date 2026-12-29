import { cantidadConUnidad, type MovimientoInventario, type StockInsumo, type TipoMovimientoInventario } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { fechaCorta, fechaHoraCorta } from '../../../shared/lib/fecha';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { useMovimientos } from '../api/use-inventario';

const TIPO_MOVIMIENTO: Record<TipoMovimientoInventario, string> = {
  ENTRADA: 'Entrada',
  CONSUMO: 'Consumo',
  AJUSTE_CONSUMO: 'Ajuste de consumo',
  AJUSTE: 'Ajuste',
};

const registradoEn = (m: MovimientoInventario) => fechaHoraCorta(m.createdAt);

export function TablaMovimientos({ insumos }: { insumos: StockInsumo[] }) {
  const movimientos = useMovimientos();
  const productos = new Map(insumos.map((s) => [s.insumoId, s.nombreComercial]));
  const producto = (m: MovimientoInventario) => productos.get(m.insumoId) ?? m.insumoId;
  const tipo = (m: MovimientoInventario) => TIPO_MOVIMIENTO[m.tipo];
  const cantidad = (m: MovimientoInventario) => cantidadConUnidad(m.cantidad, m.unidad);
  const columnas: ColumnaTabla<MovimientoInventario>[] = [
    { id: 'registro', etiqueta: 'Registro (Lima)', render: registradoEn, valorOrden: (m) => Date.parse(m.createdAt) },
    { id: 'fecha', etiqueta: 'Fecha del movimiento', render: (m) => fechaCorta(m.fecha), valorOrden: (m) => m.fecha },
    { id: 'producto', etiqueta: 'Producto', render: producto, valorOrden: producto },
    { id: 'tipo', etiqueta: 'Tipo', render: tipo, valorOrden: tipo },
    { id: 'cantidad', etiqueta: 'Cantidad', render: cantidad, valorOrden: (m) => m.cantidad, alineacion: 'der' },
    {
      id: 'lote',
      etiqueta: 'Lote',
      render: (m) => m.fechaVencimiento ? (
        <>
          {m.lote ?? '—'}
          <span className="inv-movimiento__vence">Vence {fechaCorta(m.fechaVencimiento)}</span>
        </>
      ) : m.lote ?? '—',
      valorOrden: (m) => m.lote,
    },
    { id: 'proveedor', etiqueta: 'Proveedor', render: (m) => m.proveedor ?? '—', valorOrden: (m) => m.proveedor },
  ];

  if (movimientos.isPending) return <EstadoCargando mensaje="Cargando movimientos…" />;
  if (movimientos.isError) {
    return <EstadoError mensaje={mensajeDeError(movimientos.error)} onReintentar={() => void movimientos.refetch()} />;
  }
  return (
    <DataTable
      ariaLabel="Movimientos recientes"
      filas={movimientos.data}
      clave={(m) => m.id}
      columnas={columnas}
      ordenInicial={{ columnaId: 'registro', direccion: 'desc' }}
      busqueda={{
        placeholder: 'Buscar movimientos…',
        textoBusqueda: (m) => [registradoEn(m), fechaCorta(m.fecha), m.fecha, producto(m), tipo(m), cantidad(m), m.lote, m.fechaVencimiento, m.fechaVencimiento && fechaCorta(m.fechaVencimiento), m.proveedor].join(' '),
      }}
      mensajeVacio={movimientos.data.length ? 'Ningún movimiento coincide con la búsqueda.' : 'No hay movimientos registrados.'}
    />
  );
}
