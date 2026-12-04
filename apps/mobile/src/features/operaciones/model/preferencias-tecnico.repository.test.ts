import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, type SqliteDatabasePort } from '../../../shared/db/sqlite';
import { PreferenciasTecnicoRepository } from './preferencias-tecnico.repository';

const USUARIO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTRO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('PreferenciasTecnicoRepository', () => {
  let db: SqliteDatabasePort;
  let repo: PreferenciasTecnicoRepository;

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    db = await inicializarBaseDeDatos();
    repo = new PreferenciasTecnicoRepository(db);
  });
  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  it('sin nada guardado devuelve un objeto vacío', async () => {
    expect(await repo.obtener(USUARIO)).toEqual({});
  });

  it('guarda DNI y cargo y luego la firma sin perder lo anterior', async () => {
    await repo.guardar(USUARIO, { dni: '12345678', cargo: 'Técnico' });
    await repo.guardar(USUARIO, { firmaDataUri: 'data:image/png;base64,AAAA' });
    expect(await repo.obtener(USUARIO)).toEqual({
      dni: '12345678',
      cargo: 'Técnico',
      firmaDataUri: 'data:image/png;base64,AAAA',
    });
  });

  it('actualiza el DNI y mantiene lo demás; cada usuario tiene lo suyo', async () => {
    await repo.guardar(USUARIO, { dni: '11111111', cargo: 'Técnico' });
    await repo.guardar(USUARIO, { dni: '22222222' });
    await repo.guardar(OTRO, { dni: '33333333' });
    expect(await repo.obtener(USUARIO)).toEqual({ dni: '22222222', cargo: 'Técnico' });
    expect(await repo.obtener(OTRO)).toEqual({ dni: '33333333' });
  });
});
