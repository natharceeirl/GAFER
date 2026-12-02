import { ConflictException } from '@nestjs/common';
import { CerrarInspeccionUseCase } from './cerrar-inspeccion.usecase';
import { Inspeccion } from '../domain/inspeccion';
import { InspeccionRepositoryMemory } from '../infrastructure/inspeccion.repository.memory';
import { InformeInspeccionPort, TransaccionCierrePort } from '../domain/ports/informe-inspeccion.port';
import { InsumoRepository } from '../../mantenimiento/domain/ports/insumo.repository';

const ACTOR = { id: '22222222-2222-4222-8222-222222222222', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
const CONTEXTO = { trx: 'unica' };

const insumos = { buscarPorId: jest.fn(async () => null) } as unknown as InsumoRepository;

function montar(informe: InformeInspeccionPort) {
  const repo = new InspeccionRepositoryMemory();
  const guardar = jest.spyOn(repo, 'guardar');
  const transaccion: TransaccionCierrePort = { ejecutar: jest.fn((trabajo) => trabajo(CONTEXTO)) };
  const usecase = new CerrarInspeccionUseCase(repo, insumos, undefined, undefined, informe, transaccion);
  return { repo, guardar, transaccion, usecase };
}

async function inspeccionAbierta(repo: InspeccionRepositoryMemory): Promise<void> {
  await repo.guardar(new Inspeccion({ id: 'insp-1', servicioId: 'serv-1', codigoInspeccion: 'GAFER-2026-KALLPA-001', fechaEjecucion: '2026-11-30' }));
}

describe('CerrarInspeccionUseCase: el cierre emite el informe para revisión', () => {
  it('cierra la inspección y emite su informe en la misma transacción, a nombre de quien cierra', async () => {
    const informe: InformeInspeccionPort = { emitirParaInspeccionCerrada: jest.fn(async () => ({ id: 'doc-1', codigo: 'INFORME-KALLPA-001-2026' })) };
    const { repo, guardar, usecase } = montar(informe);
    await inspeccionAbierta(repo);
    guardar.mockClear();

    const cerrada = await usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR });

    expect(cerrada.getEstado()).toBe('CERRADO');
    expect(guardar).toHaveBeenCalledWith(cerrada, CONTEXTO);
    expect(informe.emitirParaInspeccionCerrada).toHaveBeenCalledWith('insp-1', ACTOR, CONTEXTO);
  });

  it('si el informe no se puede emitir, el error sube para que la transacción deshaga el cierre', async () => {
    const informe: InformeInspeccionPort = {
      emitirParaInspeccionCerrada: jest.fn(async () => {
        throw new Error('sin código de cliente');
      }),
    };
    const { repo, usecase } = montar(informe);
    await inspeccionAbierta(repo);

    await expect(usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR })).rejects.toThrow('sin código de cliente');
  });

  it('una inspección ya cerrada responde 409 y no vuelve a emitir', async () => {
    const informe: InformeInspeccionPort = { emitirParaInspeccionCerrada: jest.fn(async () => ({ id: 'doc-1', codigo: 'X' })) };
    const { repo, usecase } = montar(informe);
    await inspeccionAbierta(repo);
    await usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR });

    await expect(usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR })).rejects.toThrow(ConflictException);
    expect(informe.emitirParaInspeccionCerrada).toHaveBeenCalledTimes(1);
  });
});
