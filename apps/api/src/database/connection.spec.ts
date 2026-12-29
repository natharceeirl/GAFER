import { Logger } from '@nestjs/common';
import { createDatabasePool } from './connection';

describe('createDatabasePool', () => {
  afterEach(() => jest.restoreAllMocks());

  it('registra el corte de una conexión inactiva sin derribar el proceso ni exponer la conexión', async () => {
    const registro = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const pool = createDatabasePool();
    // Sin un oyente de 'error', Node lanza la excepción y el proceso termina.
    const corte = Object.assign(new Error('terminating connection due to administrator command'), { client: { secretKey: 123 } });
    expect(() => pool.emit('error', corte, {} as never)).not.toThrow();
    expect(registro).toHaveBeenCalledTimes(1);
    expect(registro.mock.calls[0]).toEqual([expect.stringContaining('terminating connection')]);
    await pool.end();
  });
});
