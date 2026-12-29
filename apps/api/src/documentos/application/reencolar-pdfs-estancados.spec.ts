import { Kysely, PostgresDialect } from 'kysely';
import type { GaferDatabase } from '../../database/types';
import { reencolarPdfsEstancados } from './reencolar-pdfs-estancados';

describe('reencolarPdfsEstancados', () => {
  const ahora = new Date('2026-12-28T15:00:00.000Z');
  const query = jest.fn();
  const cola = { encolar: jest.fn() };
  const db = new Kysely<GaferDatabase>({
    dialect: new PostgresDialect({
      pool: {
        connect: async () => ({ query, release: jest.fn() }),
        end: async () => undefined,
        options: {},
      },
    }),
  });

  function devolverCandidatos(...ids: string[]): void {
    query.mockResolvedValueOnce({ command: 'SELECT', rowCount: ids.length, rows: ids.map((id) => ({ id })) });
  }

  beforeEach(() => jest.resetAllMocks());
  afterAll(() => db.destroy());

  it('cuenta los candidatos sin encolarlos en modo dry-run', async () => {
    devolverCandidatos('pendiente');

    await expect(reencolarPdfsEstancados({ db, cola, ahora, dryRun: true })).resolves.toEqual({
      candidatos: 1, encolados: 0, fallidos: [],
    });
    expect(cola.encolar).not.toHaveBeenCalled();
  });

  it('selecciona por estado y antigüedad, y encola los candidatos devueltos por PostgreSQL', async () => {
    devolverCandidatos('pendiente', 'con-error', 'generacion-interrumpida');

    await expect(reencolarPdfsEstancados({ db, cola, ahora, minutos: 30 })).resolves.toEqual({
      candidatos: 3, encolados: 3, fallidos: [],
    });
    expect(query).toHaveBeenCalledWith(
      'select "id" from "documentos" where "estado" in ($1, $2) and "pdf_estado" in ($3, $4, $5) and "pdf_storage_key" is null and "updated_at" < $6',
      ['APROBADO', 'ENVIADO', 'PENDIENTE', 'ERROR', 'GENERANDO', new Date('2026-12-28T14:30:00.000Z')],
    );
    expect(query).toHaveBeenCalledTimes(1);
    expect(cola.encolar.mock.calls).toEqual([['pendiente'], ['con-error'], ['generacion-interrumpida']]);
  });

  it('excluye PDFs generados y documentos con clave final, con un umbral predeterminado de 15 minutos', async () => {
    devolverCandidatos();

    await reencolarPdfsEstancados({ db, cola, ahora });

    const [[consulta, parametros]] = query.mock.calls;
    expect(consulta).toContain('"pdf_estado" in ($3, $4, $5) and "pdf_storage_key" is null');
    expect(parametros.slice(2)).toEqual(['PENDIENTE', 'ERROR', 'GENERANDO', new Date('2026-12-28T14:45:00.000Z')]);
    expect(cola.encolar).not.toHaveBeenCalled();
  });

  it('reporta el documento fallido y continúa con el resto de candidatos', async () => {
    devolverCandidatos('fallido', 'encolado');
    cola.encolar.mockRejectedValueOnce(new Error('Redis no disponible'));

    await expect(reencolarPdfsEstancados({ db, cola, ahora })).resolves.toEqual({
      candidatos: 2, encolados: 1, fallidos: ['fallido'],
    });
    expect(cola.encolar.mock.calls).toEqual([['fallido'], ['encolado']]);
  });
});
