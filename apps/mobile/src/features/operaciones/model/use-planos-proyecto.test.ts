import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { PlanosCacheRepository } from './planos-cache.repository';
import { cargarPlanosProyecto, FuentePlanos } from './use-planos-proyecto';

const PROYECTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const plano = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', proyectoId: PROYECTO, nombre: 'Planta baja', puntos: [{ x: 0, y: 0 }], cerrado: true };

describe('planos del proyecto (GAF-111)', () => {
  let cache: PlanosCacheRepository;
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    cache = new PlanosCacheRepository();
  });
  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  it('con conexión devuelve los planos y los guarda; sin conexión devuelve los guardados como desactualizados', async () => {
    const fuente: FuentePlanos = { obtener: vi.fn().mockResolvedValue([plano]), cache };
    expect(await cargarPlanosProyecto(PROYECTO, fuente)).toEqual({ planos: [plano], desactualizados: false });

    const caida: FuentePlanos = { obtener: vi.fn().mockRejectedValue(new Error('sin conexión')), cache };
    expect(await cargarPlanosProyecto(PROYECTO, caida)).toEqual({ planos: [plano], desactualizados: true });
  });

  it('sin conexión y sin copia devuelve lista vacía: no inventa planos', async () => {
    const caida: FuentePlanos = { obtener: vi.fn().mockRejectedValue(new Error('sin conexión')), cache };
    expect(await cargarPlanosProyecto(PROYECTO, caida)).toEqual({ planos: [], desactualizados: false });
  });

  it('un registro dañado en la copia se ignora', async () => {
    const { obtenerBaseDeDatos } = await import('../../../shared/db/sqlite');
    await obtenerBaseDeDatos().runAsync('INSERT INTO planos_cache VALUES (?, ?, ?)', [PROYECTO, '{roto', 'x']);
    expect(await cache.obtener(PROYECTO)).toBeNull();
  });
});
