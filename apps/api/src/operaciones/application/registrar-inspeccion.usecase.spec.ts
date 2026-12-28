import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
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
  describe('permisos del técnico: solo abre o se suma a lo que le corresponde (GAF-104)', () => {
    const V1 = '44444444-4444-4444-8444-444444444441';
    const TERCERO = { id: '33333333-3333-4333-8333-333333333337', nombre: 'Luis Soto' };

    beforeEach(() => {
      repo.visitas.set(V1, SERVICIO);
    });

    it('el titular de la visita abre su inspección', async () => {
      repo.titulares.set(V1, TECNICO.id);
      const creada = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TECNICO });
      expect(creada.tecnicosParticipantes).toEqual([TECNICO]);
    });

    it('una visita sin titular la atiende cualquier técnico, y otro técnico se suma', async () => {
      const creada = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TECNICO });
      const unida = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: OTRO });
      expect(unida.id).toBe(creada.id);
      expect(unida.tecnicosParticipantes).toEqual([TECNICO, OTRO]);
    });

    it('un técnico que no es titular de la visita recibe 403 y no se suma a la inspección', async () => {
      repo.titulares.set(V1, TECNICO.id);
      const creada = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TECNICO });
      await expect(usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TERCERO })).rejects.toThrow(
        ForbiddenException,
      );
      expect((await repo.buscarPorId(creada.id))!.tecnicosParticipantes).toEqual([TECNICO]);
    });

    it('un técnico no titular tampoco abre una visita ajena que aún no tiene inspección (403)', async () => {
      repo.titulares.set(V1, TECNICO.id);
      await expect(usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TERCERO })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('quien ya participa sigue sincronizando aunque no sea el titular (idempotente)', async () => {
      repo.titulares.set(V1, TECNICO.id);
      const creada = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TECNICO });
      await repo.agregarParticipante(creada.id, OTRO);
      const otra = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: OTRO });
      expect(otra.id).toBe(creada.id);
    });

    it('la atención en sede (visita creada por el servidor) admite a cualquier técnico', async () => {
      repo.titulares.set(V1, TECNICO.id);
      repo.origenes.set(V1, 'ATENCION_EN_SEDE');
      const creada = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TECNICO });
      const unida = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TERCERO });
      expect(unida.id).toBe(creada.id);
    });

    it('sin visita, un técnico no se suma al borrador de una visita asignada a otro: 409, nunca la ve', async () => {
      repo.titulares.set(V1, TECNICO.id);
      const creada = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TECNICO });
      await expect(usecase.ejecutar(SERVICIO, { participante: TERCERO })).rejects.toThrow(ConflictException);
      expect((await repo.buscarPorId(creada.id))!.tecnicosParticipantes).toEqual([TECNICO]);
    });

    it('sin visita, si otro abre a la vez el borrador de una visita ajena (23505), vuelve a verificar el acceso: 409 y no se suma', async () => {
      repo.titulares.set(V1, TECNICO.id);
      const guardarOriginal = repo.guardar.bind(repo);
      let creadaPorOtro: Inspeccion | undefined;
      jest.spyOn(repo, 'guardar').mockImplementationOnce(async () => {
        // El titular abre su visita justo entre la verificación y el INSERT del tercero.
        creadaPorOtro = new Inspeccion('55555555-5555-4555-8555-555555555551', SERVICIO);
        creadaPorOtro.vincularVisita(V1);
        creadaPorOtro.agregarParticipante(TECNICO);
        await guardarOriginal(creadaPorOtro);
        throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' });
      });

      await expect(usecase.ejecutar(SERVICIO, { participante: TERCERO })).rejects.toThrow(ConflictException);
      expect((await repo.buscarPorId(creadaPorOtro!.id))!.tecnicosParticipantes).toEqual([TECNICO]);
    });

    it('sin visita (atención en sede) en un servicio inactivo el técnico recibe 403', async () => {
      repo.serviciosInactivos.add(SERVICIO);
      await expect(usecase.ejecutar(SERVICIO, { participante: TECNICO })).rejects.toThrow(ForbiddenException);
    });

    it('administrador o supervisor (sin participante) no tienen estas restricciones', async () => {
      repo.titulares.set(V1, TECNICO.id);
      repo.serviciosInactivos.add(SERVICIO);
      await expect(usecase.ejecutar(SERVICIO, { visitaId: V1 })).resolves.toBeDefined();
    });

    it('el 409 de una visita ya cerrada lleva el código INSPECCION_CERRADA', async () => {
      const primera = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TECNICO });
      primera.cerrar();
      const error = await usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TECNICO }).catch((e) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({ codigo: 'INSPECCION_CERRADA' });
    });

    it('D1: cada rechazo lleva un código estable que la app traduce, además del mensaje de siempre', async () => {
      const codigo = async (promesa: Promise<unknown>) => ((await promesa.catch((e) => e)) as { getResponse(): unknown }).getResponse();

      expect(await codigo(usecase.ejecutar(SERVICIO, { visitaId: '44444444-4444-4444-8444-444444444449' })))
        .toMatchObject({ statusCode: 400, codigo: 'VISITA_INEXISTENTE', message: expect.any(String) });

      repo.titulares.set(V1, TECNICO.id);
      expect(await codigo(usecase.ejecutar(SERVICIO, { visitaId: V1, participante: TERCERO })))
        .toMatchObject({ statusCode: 403, codigo: 'VISITA_DE_OTRO_TECNICO' });

      repo.serviciosInactivos.add(SERVICIO);
      expect(await codigo(usecase.ejecutar(SERVICIO, { participante: TECNICO })))
        .toMatchObject({ statusCode: 403, codigo: 'SERVICIO_INACTIVO' });
    });
  });
});
