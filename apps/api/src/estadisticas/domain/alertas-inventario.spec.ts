import { alertasDeInventario } from './alertas-inventario';

const HOY = '2026-12-03';
const INSUMO = '44444444-4444-4444-8444-444444444444';
const INSPECCION = '55555555-5555-4555-8555-555555555555';

describe('alertasDeInventario (GAF-79 en el panel)', () => {
  it('stock bajo: MEDIA si todavía queda, ALTA si ya no queda; con fecha de hoy', () => {
    const alertas = alertasDeInventario(
      [
        { tipo: 'STOCK_BAJO', insumoId: INSUMO, nombreComercial: 'Producto Demo', unidadMedida: 'L', cantidadDisponible: 2.5, umbralMinimo: 5 },
        { tipo: 'STOCK_BAJO', insumoId: INSPECCION, nombreComercial: 'Producto Agotado', unidadMedida: 'KG', cantidadDisponible: -1, umbralMinimo: 0 },
      ],
      HOY,
    );
    expect(alertas).toEqual([
      {
        id: `STOCK_BAJO:${INSUMO}`,
        categoria: 'STOCK_BAJO',
        severidad: 'MEDIA',
        entidad: { tipo: 'INSUMO', insumoId: INSUMO, nombreComercial: 'Producto Demo', inspeccionId: null },
        mensaje: 'Producto Demo: stock de 2.5 L (umbral mínimo 5 L)',
        fecha: HOY,
      },
      expect.objectContaining({ id: `STOCK_BAJO:${INSPECCION}`, severidad: 'ALTA', mensaje: 'Producto Agotado: stock de -1 kg (umbral mínimo 0 kg)' }),
    ]);
  });

  it('consumo sin conversión: MEDIA, con la inspección y la fecha en que se registró (Lima)', () => {
    const [alerta] = alertasDeInventario(
      [
        {
          tipo: 'CONSUMO_SIN_CONVERSION',
          insumoId: INSUMO,
          nombreComercial: 'Producto Demo',
          unidadMedida: 'L',
          inspeccionId: INSPECCION,
          lote: 'L-1',
          cantidadRegistrada: 300,
          unidadRegistrada: 'g',
          motivo: 'La unidad g no se puede convertir a L',
          registradoEn: '2026-12-02T03:00:00.000Z',
        },
      ],
      HOY,
    );
    expect(alerta).toEqual({
      id: `CONSUMO_SIN_CONVERSION:${INSPECCION}:${INSUMO}:L-1`,
      categoria: 'CONSUMO_SIN_CONVERSION',
      severidad: 'MEDIA',
      entidad: { tipo: 'INSUMO', insumoId: INSUMO, nombreComercial: 'Producto Demo', inspeccionId: INSPECCION },
      mensaje: 'Producto Demo: 300 g sin descontar (lote L-1). La unidad g no se puede convertir a L',
      fecha: '2026-12-01',
    });
  });

  it('stock insuficiente (saldo negativo): ALTA en el grupo de stock, con lo que falta registrar', () => {
    const [alerta] = alertasDeInventario(
      [{ tipo: 'STOCK_INSUFICIENTE', insumoId: INSUMO, nombreComercial: 'Gel Demo', unidadMedida: 'G', cantidadDisponible: -180, faltante: 180 }],
      HOY,
    );
    expect(alerta).toEqual({
      id: `STOCK_INSUFICIENTE:${INSUMO}`,
      categoria: 'STOCK_BAJO',
      severidad: 'ALTA',
      entidad: { tipo: 'INSUMO', insumoId: INSUMO, nombreComercial: 'Gel Demo', inspeccionId: null },
      mensaje: 'Gel Demo: se usó más de lo registrado como recibido. Falta registrar la entrada de 180 g',
      fecha: HOY,
    });
  });
});
