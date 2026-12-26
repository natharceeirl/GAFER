import type { LimpiarVistasPreviasUseCase } from '@gafer/api';
import { INTERVALO_LIMPIEZA_VISTAS_PREVIAS_MS, LimpiadorVistasPrevias } from './limpiar-vistas-previas';

describe('LimpiadorVistasPrevias (borradores de más de 24 horas)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('limpia al arrancar y luego cada hora, hasta que el worker se apaga', async () => {
    const limpiar = { ejecutar: jest.fn().mockResolvedValue(2) };
    const limpiador = new LimpiadorVistasPrevias(limpiar as unknown as LimpiarVistasPreviasUseCase);
    limpiador.iniciar();
    await Promise.resolve();
    expect(limpiar.ejecutar).toHaveBeenCalledTimes(1);
    expect(INTERVALO_LIMPIEZA_VISTAS_PREVIAS_MS).toBe(60 * 60 * 1000);
    await jest.advanceTimersByTimeAsync(INTERVALO_LIMPIEZA_VISTAS_PREVIAS_MS);
    expect(limpiar.ejecutar).toHaveBeenCalledTimes(2);
    limpiador.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(INTERVALO_LIMPIEZA_VISTAS_PREVIAS_MS * 3);
    expect(limpiar.ejecutar).toHaveBeenCalledTimes(2);
  });

  it('un fallo del almacenamiento no tumba el worker: se reintenta en la siguiente vuelta', async () => {
    const limpiar = { ejecutar: jest.fn().mockRejectedValueOnce(new Error('MinIO caído')).mockResolvedValue(0) };
    const limpiador = new LimpiadorVistasPrevias(limpiar as unknown as LimpiarVistasPreviasUseCase);
    await expect(limpiador.limpiar()).resolves.toBeNull();
    await expect(limpiador.limpiar()).resolves.toBe(0);
  });
});
