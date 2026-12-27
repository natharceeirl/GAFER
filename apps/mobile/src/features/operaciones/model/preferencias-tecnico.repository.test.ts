import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, type SqliteDatabasePort } from '../../../shared/db/sqlite';
import { PreferenciasTecnicoRepository } from './preferencias-tecnico.repository';
import { FIRMA_PNG_PRUEBA } from '../../../test-utils/firmas';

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
    await repo.guardarFirmaHabitual(USUARIO, FIRMA_PNG_PRUEBA);
    await repo.guardar(OTRO, { dni: '33333333' });
    expect(await repo.obtener(USUARIO)).toEqual({
      dni: '12345678',
      cargo: 'Técnico',
      firmaDataUri: FIRMA_PNG_PRUEBA,
    });
    expect(await repo.obtener(OTRO)).toEqual({ dni: '33333333' });
  });

  it('una firma inválida no reemplaza la firma habitual', async () => {
    await repo.guardarFirmaHabitual(USUARIO, FIRMA_PNG_PRUEBA);
    await expect(repo.guardarFirmaHabitual(USUARIO, 'firma inválida')).rejects.toThrow('imagen válida');
    expect((await repo.obtener(USUARIO)).firmaDataUri).toBe(FIRMA_PNG_PRUEBA);
  });

  it('elimina solo la firma habitual del técnico y conserva su DNI y cargo', async () => {
    await repo.guardar(USUARIO, { dni: '12345678', cargo: 'Técnico' });
    await repo.guardarFirmaHabitual(USUARIO, FIRMA_PNG_PRUEBA);
    await repo.guardarFirmaHabitual(OTRO, FIRMA_PNG_PRUEBA);

    await repo.eliminarFirmaHabitual(USUARIO);

    expect(await repo.obtener(USUARIO)).toEqual({ dni: '12345678', cargo: 'Técnico' });
    expect((await repo.obtener(OTRO)).firmaDataUri).toBe(FIRMA_PNG_PRUEBA);
  });

  it('actualiza el DNI y mantiene lo demás; cada usuario tiene lo suyo', async () => {
    await repo.guardar(USUARIO, { dni: '11111111', cargo: 'Técnico' });
    await repo.guardar(USUARIO, { dni: '22222222' });
    await repo.guardar(OTRO, { dni: '33333333' });
    expect(await repo.obtener(USUARIO)).toEqual({ dni: '22222222', cargo: 'Técnico' });
    expect(await repo.obtener(OTRO)).toEqual({ dni: '33333333' });
  });
});
