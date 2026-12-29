import { cantidadConUnidad, type Alerta, type AlertaInventario } from '@gafer/contracts';
import { fechaHoyLima } from '../../shared/fecha-hoy';

/**
 * Alertas de inventario (GET /inventario/alertas, GAF-79 y GAF-78) llevadas al formato del panel. Stock bajo: ALTA si
 * ya no queda stock, MEDIA si todavía queda. Stock insuficiente (saldo negativo): en el mismo grupo, siempre ALTA.
 * Consumo sin conversión: MEDIA, fechado cuando se registró.
 */
export function alertasDeInventario(items: readonly AlertaInventario[], hoy: string): Alerta[] {
  return items.map((a) => {
    if (a.tipo === 'STOCK_INSUFICIENTE') {
      return {
        id: `STOCK_INSUFICIENTE:${a.insumoId}`,
        categoria: 'STOCK_BAJO' as const,
        severidad: 'ALTA' as const,
        entidad: { tipo: 'INSUMO' as const, insumoId: a.insumoId, nombreComercial: a.nombreComercial, inspeccionId: null },
        mensaje: `${a.nombreComercial}: se usó más de lo registrado como recibido. Falta registrar la entrada de ${cantidadConUnidad(a.faltante, a.unidadMedida)}`,
        fecha: hoy,
      };
    }
    if (a.tipo === 'STOCK_BAJO') {
      return {
        id: `STOCK_BAJO:${a.insumoId}`,
        categoria: 'STOCK_BAJO' as const,
        severidad: a.cantidadDisponible <= 0 ? ('ALTA' as const) : ('MEDIA' as const),
        entidad: { tipo: 'INSUMO' as const, insumoId: a.insumoId, nombreComercial: a.nombreComercial, inspeccionId: null },
        mensaje: `${a.nombreComercial}: stock de ${cantidadConUnidad(a.cantidadDisponible, a.unidadMedida)} (umbral mínimo ${cantidadConUnidad(a.umbralMinimo, a.unidadMedida)})`,
        fecha: hoy,
      };
    }
    const registrado = cantidadConUnidad(a.cantidadRegistrada, a.unidadRegistrada);
    return {
      id: `CONSUMO_SIN_CONVERSION:${a.inspeccionId}:${a.insumoId}:${a.lote ?? ''}`,
      categoria: 'CONSUMO_SIN_CONVERSION' as const,
      severidad: 'MEDIA' as const,
      entidad: { tipo: 'INSUMO' as const, insumoId: a.insumoId, nombreComercial: a.nombreComercial, inspeccionId: a.inspeccionId },
      mensaje: `${a.nombreComercial}: ${registrado} sin descontar${a.lote ? ` (lote ${a.lote})` : ''}. ${a.motivo}`,
      fecha: fechaHoyLima(new Date(a.registradoEn)),
    };
  });
}
