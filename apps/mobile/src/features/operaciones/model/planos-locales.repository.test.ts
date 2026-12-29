import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, ejecutarMigraciones, MemorySqliteAdapter, type SqliteDatabasePort } from '../../../shared/db/sqlite';
import { PlanosLocalesRepository } from './planos-locales.repository';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { useSincronizacionStore } from './use-sincronizacion-store';
import { MIGRACIONES } from '../../../shared/db/sqlite/migrations';

const USUARIO = 'tecnico';
const PROYECTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const nuevo = (id: string) => ({ id, proyectoId: PROYECTO, nombre: id, imagenRuta: `planos/${id}.jpg`, ancho: 10, alto: 10 });

describe('PlanosLocalesRepository.contarPendientesYErrores (barra de estado de envío)', () => {
  let db: SqliteDatabasePort;
  let repo: PlanosLocalesRepository;

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    db = await inicializarBaseDeDatos();
    repo = new PlanosLocalesRepository(USUARIO, db);
  });
  afterEach(async () => {
    useAuthStore.setState({ usuario: null, token: null });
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
    useAuthStore.setState({ usuario: { id: USUARIO, nombres: 'Ana', apellidos: 'Vega', usuario: 'ana', dni: '12345678', cargo: 'TECNICO_OPERADOR' } });
    await useSincronizacionStore.getState().refrescarPlanos();
    expect(useSincronizacionStore.getState().planosPendientes).toBe(1);
    expect(useSincronizacionStore.getState().planosConError).toBe(0);
  });

  it('migra desde v12, conserva la fila sin dueño y aísla lecturas, conteos y cambios entre usuarios', async () => {
    const anterior = new MemorySqliteAdapter();
    try {
      for (const migracion of MIGRACIONES.filter(({ version }) => version <= 12)) await migracion.ejecutar(anterior);
      await anterior.execAsync('PRAGMA user_version = 12;');
      const fecha = '2026-12-01T00:00:00.000Z';
      await anterior.runAsync(`INSERT INTO planos_locales (id, proyecto_id, nombre, imagen_ruta, creado_en, actualizado_en)
        VALUES ('heredado', ?, 'Anterior', 'anterior.jpg', ?, ?);`, [PROYECTO, fecha, fecha]);

      expect(await ejecutarMigraciones(anterior)).toBe(13);
      expect(await anterior.getFirstAsync("SELECT usuario_id FROM planos_locales WHERE id = 'heredado';")).toEqual({ usuario_id: null });
      expect(await anterior.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'idx_planos_locales_usuario';"))
        .toEqual({ name: 'idx_planos_locales_usuario' });

      const ana = new PlanosLocalesRepository('ana', anterior);
      const luis = new PlanosLocalesRepository('luis', anterior);
      await ana.crear(nuevo('a'));
      await luis.crear(nuevo('l'));
      await luis.marcarListo('a');
      await ana.reintentarConNombre('heredado', 'Otro nombre');
      expect(await luis.obtener('a')).toBeNull();
      expect(await ana.obtener('heredado')).toBeNull();
      expect((await ana.listarPorProyecto(PROYECTO)).map(p => p.id)).toEqual(['a']);
      expect((await luis.listarParaReintentar()).map(p => p.id)).toEqual(['l']);
      expect(await ana.contarPendientesYErrores()).toEqual({ pendientes: 1, errores: 0 });
      expect(await anterior.getFirstAsync("SELECT nombre FROM planos_locales WHERE id = 'heredado';")).toEqual({ nombre: 'Anterior' });
    } finally {
      await anterior.closeAsync();
    }
  });
});
