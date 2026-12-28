import type { Kysely } from 'kysely';
import type { GaferDatabase } from '../../../database/types';
import { ServicioContratado } from '../../domain/servicio-contratado';
import { KyselyServicioContratadoRepository } from './kysely-servicio-contratado.repository';

describe('KyselyServicioContratadoRepository', () => {
  it('escribe áreas nulas al insertar o actualizar y las conserva al leer', async () => {
    const areasNulas = { areaTotalM2: null, areaTratarM2: null };
    const columnasNulas = { area_total_m2: null, area_tratar_m2: null };
    const fila = {
      id: 's1', proyecto_id: 'p1', tipo_servicio: 'DSF', frecuencia: 'MENSUAL',
      ...columnasNulas,
    };
    const actualizar = jest.fn().mockReturnValue({ execute: jest.fn().mockResolvedValue([]) });
    const conflicto = { column: () => ({ doUpdateSet: actualizar }) };
    const insertar = jest.fn().mockReturnValue({
      onConflict: (configurar: (consulta: typeof conflicto) => unknown) => configurar(conflicto),
    });
    const consulta = {
      selectAll: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      executeTakeFirst: jest.fn().mockResolvedValue(fila),
      execute: jest.fn().mockResolvedValue([fila]),
    };
    const db = {
      insertInto: jest.fn().mockReturnValue({ values: insertar }),
      selectFrom: jest.fn().mockReturnValue(consulta),
    } as unknown as Kysely<GaferDatabase>;
    const repo = new KyselyServicioContratadoRepository(db);
    const servicio = new ServicioContratado({
      id: 's1', proyectoId: 'p1', tipoServicio: 'DSF', frecuencia: 'MENSUAL', ...areasNulas,
    });

    await repo.guardar(servicio);
    expect(insertar).toHaveBeenCalledWith(expect.objectContaining(columnasNulas));

    servicio.actualizarDatos({ areaTotalM2: 100, areaTratarM2: 50 });
    await repo.guardar(servicio);
    expect(actualizar).toHaveBeenLastCalledWith(expect.objectContaining({ area_total_m2: 100, area_tratar_m2: 50 }));

    servicio.actualizarDatos(areasNulas);
    await repo.guardar(servicio);
    expect(actualizar).toHaveBeenLastCalledWith(expect.objectContaining(columnasNulas));
    expect(await repo.buscarPorId('s1')).toMatchObject(areasNulas);
    expect(await repo.buscarPorProyectoId('p1')).toEqual([expect.objectContaining(areasNulas)]);
  });
});
