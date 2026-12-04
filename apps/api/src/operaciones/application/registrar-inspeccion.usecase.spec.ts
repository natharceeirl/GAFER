import { BadRequestException, ConflictException } from '@nestjs/common';
import { RegistrarInspeccionUseCase } from './registrar-inspeccion.usecase';
import { InspeccionRepositoryMemory } from '../infrastructure/inspeccion.repository.memory';
import { Inspeccion } from '../domain/inspeccion';

const SERVICIO = '22222222-2222-4222-8222-222222222221';
const TECNICO = { id: '33333333-3333-4333-8333-333333333331', nombre: 'Juan Perez' };
const OTRO = { id: '33333333-3333-4333-8333-333333333339', nombre: 'Ana Ruiz' };

describe('RegistrarInspeccionUseCase', () => {
  let repo: InspeccionRepositoryMemory;
  let usecase: RegistrarInspeccionUseCase;

  beforeEach(() => {
    repo = new InspeccionRepositoryMemory();
    usecase = new RegistrarInspeccionUseCase(repo);
  });

  it('registra al técnico que abre la inspección como participante', async () => {
    const creada = await usecase.ejecutar(SERVICIO, { participante: TECNICO });
    expect(creada.tecnicosParticipantes).toEqual([TECNICO]);
    expect((await repo.buscarPorId(creada.id))!.tecnicosParticipantes).toEqual([TECNICO]);
  });

  it('sin participante (Administrador o Supervisor) la abre sin técnicos', async () => {
    const creada = await usecase.ejecutar(SERVICIO);
    expect(creada.tecnicosParticipantes).toEqual([]);
  });

  it('un segundo técnico que abre el mismo borrador se suma como participante', async () => {
    const primera = await usecase.ejecutar(SERVICIO, { participante: TECNICO });
    const segunda = await usecase.ejecutar(SERVICIO, { participante: OTRO });
    expect(segunda.id).toBe(primera.id);
    expect((await repo.buscarPorId(primera.id))!.tecnicosParticipantes).toEqual([TECNICO, OTRO]);
  });

  it('un servicio activo se atiende en cada visita: tras cerrar la inspección sin visita, la siguiente atención abre otra', async () => {
    const primera = await usecase.ejecutar(SERVICIO, { participante: TECNICO });
    primera.cerrar();
    const segunda = await usecase.ejecutar(SERVICIO, { participante: TECNICO });
    expect(segunda.id).not.toBe(primera.id);
    expect(segunda.getEstado()).toBe('BORRADOR');
  });

  it('no duplica la misma atención: con la inspección abierta devuelve la misma', async () => {
    const primera = await usecase.ejecutar(SERVICIO, { participante: TECNICO });
    expect((await usecase.ejecutar(SERVICIO, { participante: TECNICO })).id).toBe(primera.id);
  });

  describe('visita programada', () => {
    const V1 = '44444444-4444-4444-8444-444444444441';
    const V2 = '44444444-4444-4444-8444-444444444442';

    beforeEach(() => {
      repo.visitas.set(V1, SERVICIO);
      repo.visitas.set(V2, SERVICIO);
    });

    it('vincula la inspección nueva a la visita', async () => {
      const creada = await usecase.ejecutar(SERVICIO, { visitaId: V1 });
      expect(creada.visitaId).toBe(V1);
    });

    it('rechaza una visita que no es del servicio', async () => {
      await expect(usecase.ejecutar(SERVICIO, { visitaId: '44444444-4444-4444-8444-444444444449' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('la visita con inspección cerrada no abre otra (409); la visita siguiente abre la suya', async () => {
      const primera = await usecase.ejecutar(SERVICIO, { visitaId: V1 });
      primera.cerrar();
      await expect(usecase.ejecutar(SERVICIO, { visitaId: V1 })).rejects.toThrow(ConflictException);
      const segunda = await usecase.ejecutar(SERVICIO, { visitaId: V2 });
      expect(segunda.id).not.toBe(primera.id);
      expect(segunda.visitaId).toBe(V2);
    });

    it('la visita cuya inspección se devolvió al técnico (OBSERVADO, GAF-48) la retoma: misma inspección, sin abrir otra', async () => {
      const primera = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TECNICO });
      await repo.guardar(
        new Inspeccion({
          id: primera.id,
          servicioId: SERVICIO,
          visitaId: V1,
          codigoInspeccion: primera.codigoInspeccion,
          fechaEjecucion: primera.fechaEjecucion,
          estado: 'OBSERVADO',
          tecnicosParticipantes: [TECNICO],
        }),
      );

      const retomada = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: OTRO });

      expect(retomada.id).toBe(primera.id);
      expect(retomada.getEstado()).toBe('OBSERVADO');
      expect((await repo.buscarPorId(primera.id))!.tecnicosParticipantes).toEqual([TECNICO, OTRO]);
    });

    it('vincula a la visita un borrador abierto sin visita', async () => {
      const sinVisita = await usecase.ejecutar(SERVICIO);
      const vinculada = await usecase.ejecutar(SERVICIO, { visitaId: V1 });
      expect(vinculada.id).toBe(sinVisita.id);
      expect(vinculada.visitaId).toBe(V1);
    });

    it('rechaza 409 otra visita mientras hay abierta la inspección de una visita distinta', async () => {
      await usecase.ejecutar(SERVICIO, { visitaId: V1 });
      await expect(usecase.ejecutar(SERVICIO, { visitaId: V2 })).rejects.toThrow(ConflictException);
    });
  });
});
