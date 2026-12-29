import { Kysely, PostgresDialect } from 'kysely';
import type { Pool } from 'pg';
import type { GaferDatabase } from '../database/types';
import { inicializarCorrelativo } from './inicializar-correlativos';

const CLIENTE_ID = '22141b67-5cff-4845-b79a-1974d4a2041a';

function montar({ actual, guardado }: { actual?: number; guardado?: number } = {}) {
  // Se simula la respuesta de PostgreSQL y se inspecciona el SQL que ejecutaría Kysely.
  const query = jest.fn(async (consulta: string, _parametros?: readonly unknown[]) => {
    if (consulta.startsWith('select') && actual !== undefined) return { rows: [{ ultimo_numero: actual }] };
    if (consulta.startsWith('insert') && guardado !== undefined) return { rows: [{ ultimo_numero: guardado }] };
    return { rows: [] };
  });
  const pool = {
    connect: async () => ({ query, release: jest.fn() }),
    end: async () => {},
  } as unknown as Pool;
  const db = new Kysely<GaferDatabase>({ dialect: new PostgresDialect({ pool }) });
  return { db, query };
}

describe('inicializarCorrelativo', () => {
  it.each([{ actual: undefined, estado: 'insertaria' }, { actual: 4, estado: 'avanzaria' }])(
    'simula $estado con una sola lectura',
    async ({ actual, estado }) => {
      const { db, query } = montar({ actual });

      await expect(inicializarCorrelativo({ db, tipo: 'CERTIFICADO', anio: 2026, ultimo: 5, dryRun: true })).resolves.toBe(estado);
      expect(query).toHaveBeenCalledTimes(1);
      expect(query).toHaveBeenCalledWith('select "ultimo_numero" from "correlativos_globales" where "tipo" = $1', ['CERTIFICADO']);
    },
  );

  it('inserta un informe con la clave de cliente y tipo', async () => {
    const { db, query } = montar({ guardado: 50 });

    await expect(inicializarCorrelativo({ db, tipo: 'INFORME', anio: 2026, ultimo: 50, clienteId: CLIENTE_ID })).resolves.toBe('aplicado');
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('insert into "correlativos" ("cliente_id", "tipo", "ultimo_numero") values ($1, $2, $3) on conflict ("cliente_id", "tipo")'),
      [CLIENTE_ID, 'INFORME', 50],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where "correlativos"."ultimo_numero" < "excluded"."ultimo_numero" returning "ultimo_numero"'),
      [CLIENTE_ID, 'INFORME', 50],
    );
  });

  it('avanza el certificado global con una condición atómica y sin clave anual', async () => {
    const { db, query } = montar({ actual: 49, guardado: 50 });

    await expect(inicializarCorrelativo({ db, tipo: 'CERTIFICADO', anio: 2027, ultimo: 50 })).resolves.toBe('aplicado');
    expect(query).toHaveBeenCalledWith(
      'insert into "correlativos_globales" ("tipo", "ultimo_numero") values ($1, $2) on conflict ("tipo") ' +
      'do update set "ultimo_numero" = "excluded"."ultimo_numero", "updated_at" = now() ' +
      'where "correlativos_globales"."ultimo_numero" < "excluded"."ultimo_numero" returning "ultimo_numero"',
      ['CERTIFICADO', 50],
    );
  });

  it('es idempotente con el mismo número', async () => {
    const { db } = montar({ actual: 50 });
    await expect(inicializarCorrelativo({ db, tipo: 'CERTIFICADO', anio: 2026, ultimo: 50 })).resolves.toBe('sin-cambios');
  });

  it.each([true, false])('rechaza una reducción con dryRun=%s', async (dryRun) => {
    const { db } = montar({ actual: 51 });
    await expect(inicializarCorrelativo({ db, tipo: 'CERTIFICADO', anio: 2026, ultimo: 50, dryRun }))
      .rejects.toThrow('No se puede reducir el correlativo de 51 a 50.');
  });

  it.each([-1, 1.5, NaN, 2_147_483_648])('rechaza el número inválido %s antes de consultar la base', async (ultimo) => {
    const { db, query } = montar();
    await expect(inicializarCorrelativo({ db, tipo: 'CERTIFICADO', anio: 2026, ultimo })).rejects.toThrow('debe ser un entero');
    expect(query).not.toHaveBeenCalled();
  });

  it('exige identificar el cliente cuando el tipo tiene numeración por cliente', async () => {
    const { db, query } = montar();
    await expect(inicializarCorrelativo({ db, tipo: 'REPORTE', anio: 2026, ultimo: 50 })).rejects.toThrow('--cliente-id');
    expect(query).not.toHaveBeenCalled();
  });
});
