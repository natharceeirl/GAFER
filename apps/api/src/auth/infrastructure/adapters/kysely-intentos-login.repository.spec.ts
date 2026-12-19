import type { Pool } from 'pg';
import { createKyselyDatabase } from '../../../database/connection';
import { hashUsuarioLogin } from '../../domain/intentos-login';
import { KyselyIntentosLoginRepository } from './kysely-intentos-login.repository';

describe('Limpieza de intentos de inicio de sesión', () => {
  const ahora = new Date('2026-01-02T12:00:00Z');

  beforeEach(() => jest.useFakeTimers().setSystemTime(ahora));
  afterEach(() => jest.useRealTimers());

  it('actualiza el fallo actual y borra por lotes solo filas antiguas sin bloqueo vigente', async () => {
    const query = jest.fn(async (texto: string, _parametros: readonly unknown[]) => ({
      rows: texto.startsWith('insert') ? [{ fallos: 3, bloqueado_hasta: null }] : [],
    }));
    const db = createKyselyDatabase({
      connect: async () => ({ query, release: jest.fn() }),
      end: jest.fn(),
    } as unknown as Pool);
    const repo = new KyselyIntentosLoginRepository(db);

    await expect(repo.registrarIntento('usuario.prueba', false)).resolves.toEqual({
      bloqueadoHasta: null,
      bloqueoNuevo: false,
    });
    const consultas = query.mock.calls.map(([texto, parametros]) => ({
      texto: texto.trim().replace(/\s+/g, ' '),
      parametros,
    }));
    expect(consultas.map(({ texto }) => texto.split(' ')[0].toLowerCase())).toEqual([
      'begin', 'insert', 'update', 'delete', 'commit',
    ]);
    expect(consultas[2].parametros).toEqual([4, null, ahora, hashUsuarioLogin('usuario.prueba')]);
    expect(consultas[3]).toEqual({
      texto: 'DELETE FROM auth_intentos_login WHERE usuario_hash IN ( SELECT usuario_hash FROM auth_intentos_login WHERE ultimo_intento_en < $1 AND (bloqueado_hasta IS NULL OR bloqueado_hasta <= $2) ORDER BY ultimo_intento_en LIMIT $3 FOR UPDATE SKIP LOCKED )',
      parametros: [new Date('2026-01-01T12:00:00Z'), ahora, 10],
    });
    await db.destroy();
  });
});
