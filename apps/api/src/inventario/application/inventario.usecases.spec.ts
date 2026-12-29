import { NotFoundException } from '@nestjs/common';
import { DescontarConsumoInspeccionUseCase } from './descontar-consumo-inspeccion.usecase';
import { RegistrarEntradaStockUseCase } from './registrar-entrada-stock.usecase';
import { FijarUmbralStockUseCase } from './fijar-umbral-stock.usecase';
import { ConsultarInventarioUseCase } from './consultar-inventario.usecase';
import { InventarioRepository } from '../domain/ports/inventario.repository';
import { claveConsumo } from '../domain/consumo-inspeccion';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';

const INSUMO = 'ins-1';
const CONTEXTO = { trx: 'cierre' };
const ACTOR_CIERRE = { id: 'tec-1', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
const ADMIN = { actorId: 'adm-1', actorUsuario: 'ADM.UNO', actorRol: 'ADMINISTRADOR' };

const stockFila = (cambios: Record<string, unknown> = {}) => ({
  insumoId: INSUMO,
  nombreComercial: 'Producto Demo',
  unidadMedida: 'L' as const,
  cantidadDisponible: 10,
  umbralMinimo: null,
  bajoUmbral: false,
  stockInsuficiente: false,
  ultimoMovimiento: null,
  ...cambios,
});

function repoFalso(cambios: Partial<InventarioRepository> = {}): jest.Mocked<InventarioRepository> {
  return {
    buscarInsumo: jest.fn(async () => ({ id: INSUMO, nombreComercial: 'Producto Demo', unidadMedida: 'L' as const, umbralMinimo: null })),
    buscarProveedor: jest.fn(async () => ({ razonSocial: 'Distribuidora Demo', estado: 'ACTIVO' as const })),
    unidadesDeInsumos: jest.fn(async () => new Map([[INSUMO, 'L' as const]])),
    consumoNetoDeInspeccion: jest.fn(async () => new Map<string, number>()),
    agregarMovimientos: jest.fn(async () => undefined),
    reemplazarPendientes: jest.fn(async () => undefined),
    fijarUmbral: jest.fn(async () => undefined),
    listarStock: jest.fn(async () => [stockFila()]),
    listarMovimientos: jest.fn(async () => []),
    listarPendientes: jest.fn(async () => []),
    ...cambios,
  } as jest.Mocked<InventarioRepository>;
}

const auditoria = () => ({ registrarEvento: jest.fn(async () => null) }) as unknown as jest.Mocked<AuditoriaService>;

describe('DescontarConsumoInspeccionUseCase (GAF-78)', () => {
  it('registra la diferencia con lo ya descontado y recalcula los pendientes, todo en la transacción del cierre', async () => {
    const repo = repoFalso({ consumoNetoDeInspeccion: jest.fn(async () => new Map([[claveConsumo(INSUMO, 'L-1'), -0.5]])) });
    const usecase = new DescontarConsumoInspeccionUseCase(repo);

    await usecase.descontarConsumosDeInspeccion(
      'insp-1',
      [
        { insumoId: INSUMO, lote: 'L-1', cantidad: 800, unidad: 'ml' },
        { insumoId: INSUMO, lote: 'L-2', cantidad: 3, unidad: 'g' },
      ],
      ACTOR_CIERRE,
      CONTEXTO,
    );

    expect(repo.consumoNetoDeInspeccion).toHaveBeenCalledWith('insp-1', CONTEXTO);
    expect(repo.agregarMovimientos).toHaveBeenCalledWith(
      [
        expect.objectContaining({ tipo: 'AJUSTE_CONSUMO', insumoId: INSUMO, lote: 'L-1', cantidad: -0.3, unidad: 'L', inspeccionId: 'insp-1', actor: ACTOR_CIERRE }),
      ],
      CONTEXTO,
    );
    expect(repo.reemplazarPendientes).toHaveBeenCalledWith(
      'insp-1',
      [expect.objectContaining({ insumoId: INSUMO, lote: 'L-2', unidadRegistrada: 'g' })],
      CONTEXTO,
    );
  });

  it('fecha el consumo con el día de Lima, no con el del servidor en UTC', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-29T02:30:00Z') }); // 21:30 del 28 en Lima
    try {
      const repo = repoFalso();
      await new DescontarConsumoInspeccionUseCase(repo).descontarConsumosDeInspeccion('insp-1', [{ insumoId: INSUMO, lote: 'L-1', cantidad: 1, unidad: null }], ACTOR_CIERRE, CONTEXTO);
      expect(repo.agregarMovimientos).toHaveBeenCalledWith([expect.objectContaining({ fecha: '2026-12-28' })], CONTEXTO);
    } finally {
      jest.useRealTimers();
    }
  });

  it('sin diferencias no agrega movimientos', async () => {
    const repo = repoFalso({ consumoNetoDeInspeccion: jest.fn(async () => new Map([[claveConsumo(INSUMO, 'L-1'), -1]])) });
    await new DescontarConsumoInspeccionUseCase(repo).descontarConsumosDeInspeccion('insp-1', [{ insumoId: INSUMO, lote: 'L-1', cantidad: 1, unidad: null }], undefined, CONTEXTO);
    expect(repo.agregarMovimientos).not.toHaveBeenCalled();
    expect(repo.reemplazarPendientes).toHaveBeenCalledWith('insp-1', [], CONTEXTO);
  });
});

describe('RegistrarEntradaStockUseCase (GAF-80)', () => {
  const entrada = { insumoId: INSUMO, lote: 'L-9', cantidad: 4, fecha: '2026-12-01', proveedor: 'Distribuidora Demo' };

  it('agrega una ENTRADA en la unidad del insumo, la audita y devuelve el stock actualizado', async () => {
    const repo = repoFalso({ listarStock: jest.fn(async () => [stockFila({ cantidadDisponible: 14 })]) });
    const audit = auditoria();

    const stock = await new RegistrarEntradaStockUseCase(repo, audit).ejecutar({ ...entrada, ...ADMIN });

    expect(repo.agregarMovimientos).toHaveBeenCalledWith([
      expect.objectContaining({ tipo: 'ENTRADA', insumoId: INSUMO, cantidad: 4, unidad: 'L', lote: 'L-9', proveedor: 'Distribuidora Demo', fecha: '2026-12-01' }),
    ]);
    expect(audit.registrarEvento).toHaveBeenCalledWith(expect.objectContaining({ modulo: 'INVENTARIO', accion: 'ENTRADA_STOCK', entidadId: INSUMO, actorUsuario: 'ADM.UNO' }));
    expect(stock.cantidadDisponible).toBe(14);
  });

  it('un insumo inexistente responde 404 sin registrar nada', async () => {
    const repo = repoFalso({ buscarInsumo: jest.fn(async () => null) });
    await expect(new RegistrarEntradaStockUseCase(repo, auditoria()).ejecutar({ ...entrada, ...ADMIN })).rejects.toThrow(NotFoundException);
    expect(repo.agregarMovimientos).not.toHaveBeenCalled();
  });
});

describe('FijarUmbralStockUseCase (GAF-79)', () => {
  it('guarda el umbral y audita el valor anterior y el nuevo', async () => {
    const repo = repoFalso();
    const audit = auditoria();
    await new FijarUmbralStockUseCase(repo, audit).ejecutar({ insumoId: INSUMO, umbralMinimo: 3, ...ADMIN });
    expect(repo.fijarUmbral).toHaveBeenCalledWith(INSUMO, 3);
    expect(audit.registrarEvento).toHaveBeenCalledWith(
      expect.objectContaining({ accion: 'UMBRAL_STOCK', payloadAnterior: { umbralMinimo: null }, payloadNuevo: { umbralMinimo: 3 } }),
    );
  });
});

describe('ConsultarInventarioUseCase: alertas (GAF-79)', () => {
  it('lista los insumos en o bajo su umbral y los consumos sin conversión', async () => {
    const repo = repoFalso({
      listarStock: jest.fn(async () => [
        stockFila({ cantidadDisponible: 2, umbralMinimo: 2, bajoUmbral: true }),
        stockFila({ insumoId: 'ins-2', cantidadDisponible: 9, umbralMinimo: 2, bajoUmbral: false }),
      ]),
    });
    const { total, items } = await new ConsultarInventarioUseCase(repo).alertas();
    expect(total).toBe(1);
    expect(items).toEqual([
      { tipo: 'STOCK_BAJO', insumoId: INSUMO, nombreComercial: 'Producto Demo', unidadMedida: 'L', cantidadDisponible: 2, umbralMinimo: 2 },
    ]);
  });

  it('un saldo negativo es STOCK_INSUFICIENTE (tenga o no umbral) y no se reporta además como stock bajo', async () => {
    const repo = repoFalso({
      listarStock: jest.fn(async () => [
        stockFila({ unidadMedida: 'G', cantidadDisponible: -180, umbralMinimo: null, bajoUmbral: false, stockInsuficiente: true }),
        stockFila({ insumoId: 'ins-2', cantidadDisponible: -2, umbralMinimo: 5, bajoUmbral: true, stockInsuficiente: true }),
      ]),
    });
    const { total, items } = await new ConsultarInventarioUseCase(repo).alertas();
    expect(total).toBe(2);
    expect(items).toEqual([
      { tipo: 'STOCK_INSUFICIENTE', insumoId: INSUMO, nombreComercial: 'Producto Demo', unidadMedida: 'G', cantidadDisponible: -180, faltante: 180 },
      { tipo: 'STOCK_INSUFICIENTE', insumoId: 'ins-2', nombreComercial: 'Producto Demo', unidadMedida: 'L', cantidadDisponible: -2, faltante: 2 },
    ]);
  });
});
