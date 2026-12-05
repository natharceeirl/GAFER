import { ConflictoMapaError } from '../domain/registro-visita';
import { traducirErrorDeBase } from './kysely-mapa.repository';

describe('traducirErrorDeBase', () => {
  it('traduce la clave foránea estación-plano (23503) a un conflicto del mapa', () => {
    const error = Object.assign(new Error('insert or update violates foreign key constraint'), {
      code: '23503',
      constraint: 'fk_mapa_visita_estacion',
    });
    const traducido = traducirErrorDeBase(error);
    expect(traducido).toBeInstanceOf(ConflictoMapaError);
    expect((traducido as Error).message).toContain('otro plano');
  });

  it('traduce la clave primaria planos_pkey (23505) a un conflicto del mapa', () => {
    const error = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
      constraint: 'planos_pkey',
    });
    const traducido = traducirErrorDeBase(error);
    expect(traducido).toBeInstanceOf(ConflictoMapaError);
    expect((traducido as Error).message).toContain('identificador');
  });

  it('deja pasar los errores que no reconoce', () => {
    const error = Object.assign(new Error('otro'), { code: '23503', constraint: 'visitas_cliente_id_fkey' });
    expect(traducirErrorDeBase(error)).toBe(error);
  });
});
