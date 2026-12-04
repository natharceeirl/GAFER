import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, type SqliteDatabasePort } from '../../../shared/db/sqlite';
import { PlanosLocalesRepository } from './planos-locales.repository';
import { useSincronizacionStore } from './use-sincronizacion-store';

const PROYECTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const nuevo = (id: string) => ({ id, proyectoId: PROYECTO, nombre: id, imagenRuta: `planos/${id}.jpg`, ancho: 10, alto: 10 });

describe('PlanosLocalesRepository.contarPendientesYErrores (barra de estado de envío)', () => {
  let db: SqliteDatabasePort;
  let repo: PlanosLocalesRepository;

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    db = await inicializarBaseDeDatos();
    repo = new PlanosLocalesRepository(db);
  });
  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  it('cuenta PENDIENTE_CREAR y PENDIENTE_IMAGEN como pendientes y ERROR_DEFINITIVO como error; LISTO no cuenta', async () => {
    expect(await repo.contarPendientesYErrores()).toEqual({ pendientes: 0, errores: 0 });
    await repo.crear(nuevo('a')); // PENDIENTE_CREAR
    await repo.crear(nuevo('b'));
    await repo.marcarCreado('b'); // PENDIENTE_IMAGEN
    await repo.crear(nuevo('c'));
    await repo.marcarListo('c');
    await repo.crear(nuevo('d'));
    await repo.marcarErrorDefinitivo('d', 'rechazado');
    expect(await repo.contarPendientesYErrores()).toEqual({ pendientes: 2, errores: 1 });
  });

  it('el store de sincronización publica esos conteos al refrescar', async () => {
    await repo.crear(nuevo('a'));
    await useSincronizacionStore.getState().refrescarPlanos();
    expect(useSincronizacionStore.getState().planosPendientes).toBe(1);
    expect(useSincronizacionStore.getState().planosConError).toBe(0);
  });
});
