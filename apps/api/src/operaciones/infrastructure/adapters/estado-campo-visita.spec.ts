import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { ESTADO_CAMPO_DERIVADO } from './estado-campo-visita';

const db = new Kysely<GaferDatabase>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (k) => new PostgresIntrospector(k),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

describe('ESTADO_CAMPO_DERIVADO', () => {
  const sqlGenerado = db.selectFrom('visitas').select(ESTADO_CAMPO_DERIVADO.as('estado_campo')).compile().sql;

  it('se lee con el alias estado_campo y cae a la columna si no hay inspección vinculada', () => {
    expect(sqlGenerado).toContain('as "estado_campo"');
    expect(sqlGenerado).toContain('ELSE visitas.estado_campo');
  });

  it('EN_REVISION para lo cerrado, enviado a revisión o aprobado, sin una abierta posterior', () => {
    expect(sqlGenerado).toMatch(/IN \('CERRADO', 'ENVIADO_A_REVISION', 'APROBADO'\)/);
    expect(sqlGenerado).toContain('abierta.created_at > cerrada.created_at');
    expect(sqlGenerado).toContain("THEN 'EN_REVISION'");
  });

  it('EN_CURSO para un borrador o una inspección devuelta (OBSERVADO)', () => {
    expect(sqlGenerado).toMatch(/IN \('BORRADOR', 'OBSERVADO'\)/);
    expect(sqlGenerado).toContain("THEN 'EN_CURSO'");
  });

  it('usa solo el vínculo por visita_id (índice idx_inspecciones_visita_id)', () => {
    expect(sqlGenerado).toContain('.visita_id = visitas.id');
  });
});
