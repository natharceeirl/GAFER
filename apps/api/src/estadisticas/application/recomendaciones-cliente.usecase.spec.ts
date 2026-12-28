import { NotFoundException } from '@nestjs/common';
import { RecomendacionesClienteUseCase } from './recomendaciones-cliente.usecase';
import { RecomendacionesClienteRepository } from '../domain/ports/recomendaciones-cliente.repository';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const ACTOR = { id: '22222222-2222-4222-8222-222222222222', usuario: 'SUPERVISOR1', cargo: 'SUPERVISOR' };

function crearRepo(): jest.Mocked<RecomendacionesClienteRepository> {
  return {
    cliente: jest.fn().mockResolvedValue({
      cumplimientos: {
        'sellar almacen': { cumplida: true, fechaCumplimiento: '2026-12-25', marcadoPor: 'ADMIN1' },
        'retirar cajas': { cumplida: false, fechaCumplimiento: null, marcadoPor: null },
        'fuera del historial': { cumplida: true, fechaCumplimiento: '2026-12-25', marcadoPor: 'ADMIN1' },
      },
    }),
    registros: jest.fn().mockResolvedValue([
      { inspeccionId: 'A', fecha: '2026-12-10', textos: ['  SELLAR ALMACÉN ', null, 42] },
      { inspeccionId: 'B', fecha: '2026-12-20', textos: ['Sellar almacén', 'Retirar cajas', '  '] },
      { inspeccionId: 'B', fecha: '2026-12-20', textos: 'sellar almace\u0301n' },
      { inspeccionId: 'C', fecha: '2026-12-21', textos: 'Limpiar zócalos' },
    ]),
    guardarCumplimiento: jest.fn().mockResolvedValue(true),
  };
}

describe('RecomendacionesClienteUseCase', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('agrupa por texto normalizado, cuenta una vez por inspección y aplica el cumplimiento guardado', async () => {
    const repo = crearRepo();
    const resultado = await new RecomendacionesClienteUseCase(repo).listar(CLIENTE);

    expect(repo.registros).toHaveBeenCalledWith(CLIENTE);
    expect(resultado.items).toHaveLength(3);
    expect(resultado.items).toContainEqual({
      texto: 'Sellar almacén', veces: 2, ultimaFecha: '2026-12-20',
      cumplida: true, fechaCumplimiento: '2026-12-25', marcadoPor: 'ADMIN1',
    });
    expect(resultado.items).toContainEqual({
      texto: 'Retirar cajas', veces: 1, ultimaFecha: '2026-12-20',
      cumplida: false, fechaCumplimiento: null, marcadoPor: null,
    });
    expect(resultado.items).toContainEqual({
      texto: 'Limpiar zócalos', veces: 1, ultimaFecha: '2026-12-21',
      cumplida: false, fechaCumplimiento: null, marcadoPor: null,
    });
  });

  it('devuelve una lista vacía para un cliente sin recomendaciones', async () => {
    const repo = crearRepo();
    repo.registros.mockResolvedValue([]);
    await expect(new RecomendacionesClienteUseCase(repo).listar(CLIENTE)).resolves.toEqual({ items: [] });
  });

  it('marca la recomendación con la fecha de Lima y el usuario autenticado', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-28T02:00:00Z'));
    const repo = crearRepo();
    const cumplimiento = { cumplida: true, fechaCumplimiento: '2026-12-27', marcadoPor: ACTOR.usuario };

    await expect(new RecomendacionesClienteUseCase(repo).actualizarCumplimiento(
      CLIENTE, { texto: '  SELLAR ALMACEN ', cumplida: true }, ACTOR,
    )).resolves.toEqual({ texto: 'Sellar almacén', veces: 2, ultimaFecha: '2026-12-20', ...cumplimiento });
    expect(repo.guardarCumplimiento).toHaveBeenCalledWith(CLIENTE, 'sellar almacen', cumplimiento);
  });

  it('borra la fecha y el usuario al desmarcar una recomendación', async () => {
    const repo = crearRepo();
    const cumplimiento = { cumplida: false, fechaCumplimiento: null, marcadoPor: null };

    await expect(new RecomendacionesClienteUseCase(repo).actualizarCumplimiento(
      CLIENTE, { texto: 'Sellar almacén', cumplida: false }, ACTOR,
    )).resolves.toMatchObject(cumplimiento);
    expect(repo.guardarCumplimiento).toHaveBeenCalledWith(CLIENTE, 'sellar almacen', cumplimiento);
  });

  it('deja en la auditoría quién marcó o reabrió la recomendación, con el valor anterior y el nuevo (spec §8.4)', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-28T02:00:00Z'));
    const auditoria = { registrarEvento: jest.fn().mockResolvedValue(null) };
    const caso = new RecomendacionesClienteUseCase(crearRepo(), auditoria as never);
    await caso.actualizarCumplimiento(CLIENTE, { texto: 'Retirar cajas', cumplida: true }, ACTOR);
    await caso.actualizarCumplimiento(CLIENTE, { texto: 'Sellar almacén', cumplida: false }, ACTOR);

    const comun = {
      actorId: ACTOR.id, actorUsuario: ACTOR.usuario, actorRol: ACTOR.cargo, modulo: 'MANTENIMIENTO', entidad: 'cliente', entidadId: CLIENTE,
    };
    expect(auditoria.registrarEvento.mock.calls.map(([evento]) => evento)).toEqual([
      {
        ...comun,
        accion: 'MARCAR_RECOMENDACION_CUMPLIDA',
        payloadAnterior: { cumplida: false, fechaCumplimiento: null, marcadoPor: null },
        payloadNuevo: { cumplida: true, fechaCumplimiento: '2026-12-27', marcadoPor: ACTOR.usuario },
        detalles: { recomendacion: 'Retirar cajas' },
      },
      {
        ...comun,
        accion: 'REABRIR_RECOMENDACION',
        payloadAnterior: { cumplida: true, fechaCumplimiento: '2026-12-25', marcadoPor: 'ADMIN1' },
        payloadNuevo: { cumplida: false, fechaCumplimiento: null, marcadoPor: null },
        detalles: { recomendacion: 'Sellar almacén' },
      },
    ]);
  });

  it('responde 404 en ambas operaciones si el cliente no existe', async () => {
    const repo = crearRepo();
    repo.cliente.mockResolvedValue(null);
    const caso = new RecomendacionesClienteUseCase(repo);

    await expect(caso.listar(CLIENTE)).rejects.toBeInstanceOf(NotFoundException);
    await expect(caso.actualizarCumplimiento(
      CLIENTE, { texto: 'Sellar almacén', cumplida: true }, ACTOR,
    )).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.registros).not.toHaveBeenCalled();
    expect(repo.guardarCumplimiento).not.toHaveBeenCalled();
  });

  it('responde 404 si la recomendación no consta en el historial del cliente', async () => {
    const repo = crearRepo();
    await expect(new RecomendacionesClienteUseCase(repo).actualizarCumplimiento(
      CLIENTE, { texto: 'Fuera del historial', cumplida: true }, ACTOR,
    )).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.guardarCumplimiento).not.toHaveBeenCalled();
  });
});
