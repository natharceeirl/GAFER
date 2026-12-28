import { SincronizarInspeccionUseCase } from './sincronizar-inspeccion.usecase';
import { Inspeccion } from '../domain/inspeccion';
import { OperacionSync } from '@gafer/contracts';

describe('SincronizarInspeccionUseCase (GAP-02)', () => {
  let useCase: SincronizarInspeccionUseCase;
  let mockInspeccionRepo: any;
  let mockPersonalRepo: any;
  let mockAuditoriaService: any;
  let mockDb: any;

  beforeEach(() => {
    mockInspeccionRepo = {
      buscarPorId: jest.fn(),
    };
    mockPersonalRepo = {
      buscarPorId: jest.fn().mockResolvedValue({ id: 'tec-1' }),
    };
    mockAuditoriaService = {
      persistirInspeccionAuditoria: jest.fn().mockResolvedValue(undefined),
      listarPorInspeccion: jest.fn().mockResolvedValue([]),
    };
    mockDb = {
      selectFrom: jest.fn().mockReturnThis(),
      selectAll: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue([]),
    };

    useCase = new SincronizarInspeccionUseCase(
      mockInspeccionRepo,
      mockPersonalRepo,
      mockAuditoriaService,
      mockDb,
    );
  });

  const dummyOp: OperacionSync = {
    operationId: '11111111-1111-1111-1111-111111111111',
    tipo: 'REGISTRO_ESTACION',
    agregadoId: 'insp-1',
    actorId: 'tec-1',
    clienteTimestamp: '2026-09-20T18:00:00.000Z',
    payload: { numeroEstacion: 1, huboConsumo: true },
  };

  it('procesa operaciones correctamente en una inspeccion en borrador', async () => {
    const inspeccion = new Inspeccion('insp-1', 'srv-1');
    mockInspeccionRepo.buscarPorId.mockResolvedValue(inspeccion);

    const res = await useCase.ejecutar('insp-1', [dummyOp]);

    expect(res.procesadas).toContain(dummyOp.operationId);
    expect(res.omitidasIdempotentes).toHaveLength(0);
    expect(mockAuditoriaService.persistirInspeccionAuditoria).toHaveBeenCalled();
  });

  it('rechaza con ConflictException si la inspeccion esta cerrada', async () => {
    const inspeccion = new Inspeccion('insp-1', 'srv-1');
    inspeccion.cerrar({});
    mockInspeccionRepo.buscarPorId.mockResolvedValue(inspeccion);

    await expect(useCase.ejecutar('insp-1', [dummyOp])).rejects.toThrow(
      'La inspección está cerrada y no acepta más sincronizaciones',
    );
  });

  it('D1: los rechazos llevan código estable (cerrada, técnico no registrado)', async () => {
    const respuesta = async (p: Promise<unknown>) => ((await p.catch((e) => e)) as { getResponse(): unknown }).getResponse();
    const cerrada = new Inspeccion('insp-1', 'srv-1');
    cerrada.cerrar({});
    mockInspeccionRepo.buscarPorId.mockResolvedValue(cerrada);
    expect(await respuesta(useCase.ejecutar('insp-1', [dummyOp]))).toMatchObject({ statusCode: 409, codigo: 'INSPECCION_CERRADA' });

    mockInspeccionRepo.buscarPorId.mockResolvedValue(new Inspeccion('insp-1', 'srv-1'));
    mockPersonalRepo.buscarPorId.mockResolvedValue(null);
    expect(await respuesta(useCase.ejecutar('insp-1', [dummyOp], { id: 'tec-x' }))).toMatchObject({ statusCode: 400, codigo: 'TECNICO_NO_REGISTRADO' });
    expect(await respuesta(useCase.ejecutar('insp-1', [dummyOp]))).toMatchObject({ statusCode: 400, codigo: 'TECNICO_NO_REGISTRADO' });

    mockInspeccionRepo.buscarPorId.mockResolvedValue(null);
    expect(await respuesta(useCase.ejecutar('insp-1', [dummyOp]))).toMatchObject({ statusCode: 404, codigo: 'INSPECCION_INEXISTENTE' });
  });

  const enEstado = (estado: 'OBSERVADO' | 'APROBADO' | 'ENVIADO_A_REVISION') =>
    new Inspeccion({ id: 'insp-1', servicioId: 'srv-1', codigoInspeccion: 'INSP-1', fechaEjecucion: '2026-12-01', estado });

  it('acepta lotes de una inspección devuelta al técnico (OBSERVADO, GAF-48)', async () => {
    mockInspeccionRepo.buscarPorId.mockResolvedValue(enEstado('OBSERVADO'));
    const res = await useCase.ejecutar('insp-1', [dummyOp]);
    expect(res.procesadas).toEqual([dummyOp.operationId]);
  });

  it.each(['APROBADO', 'ENVIADO_A_REVISION'] as const)('rechaza lotes de una inspección en %s (no editable)', async (estado) => {
    mockInspeccionRepo.buscarPorId.mockResolvedValue(enEstado(estado));
    await expect(useCase.ejecutar('insp-1', [dummyOp])).rejects.toThrow('no acepta más sincronizaciones');
    expect(mockAuditoriaService.persistirInspeccionAuditoria).not.toHaveBeenCalled();
  });

  it('ignora de forma idempotente operaciones ya procesadas', async () => {
    const inspeccion = new Inspeccion('insp-1', 'srv-1');
    mockInspeccionRepo.buscarPorId.mockResolvedValue(inspeccion);

    // Simulamos que la operacion ya estaba en la auditoria previa
    mockAuditoriaService.listarPorInspeccion.mockResolvedValueOnce([
      {
        inspeccion_id: 'insp-1',
        actor_id: 'tec-1',
        accion: 'REGISTRO_ESTACION',
        payload_nuevo: JSON.stringify({ operationId: dummyOp.operationId, numeroEstacion: 1 }),
      },
    ]);

    const res = await useCase.ejecutar('insp-1', [dummyOp]);

    expect(res.omitidasIdempotentes).toContain(dummyOp.operationId);
    expect(res.procesadas).toHaveLength(0);
  });

  it('detecta colisiones sobre la misma estacion y archiva el valor desplazado', async () => {
    const inspeccion = new Inspeccion('insp-1', 'srv-1');
    mockInspeccionRepo.buscarPorId.mockResolvedValue(inspeccion);

    const opTecnicoA: OperacionSync = {
      ...dummyOp,
      operationId: '22222222-2222-2222-2222-222222222222',
      payload: { numeroEstacion: 5, colorAura: 'VERDE' },
    };

    const opTecnicoB: OperacionSync = {
      ...dummyOp,
      operationId: '33333333-3333-3333-3333-333333333333',
      payload: { numeroEstacion: 5, colorAura: 'ROJO' },
    };

    const res = await useCase.ejecutar('insp-1', [opTecnicoA, opTecnicoB]);

    expect(res.procesadas).toHaveLength(2);
    expect(res.conflictos).toHaveLength(1);
    expect(res.conflictos[0].operationId).toBe(opTecnicoB.operationId);
    expect(res.conflictos[0].valorDesplazado).toEqual({ numeroEstacion: 5, colorAura: 'VERDE' });
  });

  it('no hay colision entre el mismo numero de estacion en planos distintos', async () => {
    const inspeccion = new Inspeccion('insp-1', 'srv-1');
    mockInspeccionRepo.buscarPorId.mockResolvedValue(inspeccion);
    const plano = (n: string) => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${n.repeat(12)}`;
    const opP1: OperacionSync = { ...dummyOp, operationId: '22222222-2222-2222-2222-222222222222', payload: { numeroEstacion: 1, planoId: plano('1') } };
    const opP2: OperacionSync = { ...dummyOp, operationId: '33333333-3333-3333-3333-333333333333', payload: { numeroEstacion: 1, planoId: plano('2') } };
    const opP1Otra: OperacionSync = { ...dummyOp, operationId: '44444444-4444-4444-4444-444444444444', payload: { numeroEstacion: 1, planoId: plano('1') } };

    const res = await useCase.ejecutar('insp-1', [opP1, opP2]);
    expect(res.procesadas).toHaveLength(2);
    expect(res.conflictos).toHaveLength(0);

    const colision = await useCase.ejecutar('insp-1', [opP1, opP1Otra]);
    expect(colision.conflictos).toHaveLength(1);
  });

  describe('puente al Mapa Murino (GAF-62)', () => {
    const opEstacion = (operationId: string, numeroEstacion: number, tipo: OperacionSync['tipo'] = 'REGISTRO_ESTACION'): OperacionSync => ({
      ...dummyOp,
      operationId,
      tipo,
      payload: { numeroEstacion, huboConsumo: false },
    });
    const OP_A = '22222222-2222-4222-8222-222222222222';
    const OP_B = '33333333-3333-4333-8333-333333333333';
    let mapaSync: { ejecutar: jest.Mock };

    beforeEach(() => {
      mockInspeccionRepo.buscarPorId.mockResolvedValue(new Inspeccion('insp-1', 'srv-1'));
      mapaSync = { ejecutar: jest.fn().mockResolvedValue({ estado: 'ACTUALIZADO', visitaId: 'v1', planos: ['p1'], motivos: [] }) };
      useCase = new SincronizarInspeccionUseCase(mockInspeccionRepo, mockPersonalRepo, mockAuditoriaService, mockDb, mapaSync);
    });

    it('envía al mapa las operaciones de estación acumuladas (auditoría previa y lote) con su actor e informa el resultado', async () => {
      mockAuditoriaService.listarPorInspeccion.mockResolvedValue([
        { accion: 'REGISTRO_ESTACION', actor_id: 'tec-previo', payload_nuevo: { operationId: OP_A, numeroEstacion: 1, huboConsumo: true } },
        { accion: 'REGISTRO_OBSERVACIONES', actor_id: 'tec-1', payload_nuevo: { operationId: '44444444-4444-4444-8444-444444444444', texto: 'x' } },
      ]);

      const res = await useCase.ejecutar('insp-1', [opEstacion(OP_B, 2, 'ACTUALIZACION_ESTACION')]);

      expect(mapaSync.ejecutar).toHaveBeenCalledWith(
        'insp-1',
        [
          { tipo: 'REGISTRO_ESTACION', actorId: 'tec-previo', payload: expect.objectContaining({ numeroEstacion: 1, huboConsumo: true }) },
          { tipo: 'ACTUALIZACION_ESTACION', actorId: 'tec-1', payload: expect.objectContaining({ numeroEstacion: 2 }) },
        ],
        { hayCambios: true },
      );
      expect(res.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: 'v1', planos: ['p1'], motivos: [] });
    });

    it('un lote reenviado (todo idempotente) avisa al mapa que no hay cambios', async () => {
      mockAuditoriaService.listarPorInspeccion.mockResolvedValue([
        { accion: 'REGISTRO_ESTACION', actor_id: 'tec-1', payload_nuevo: { operationId: OP_A, numeroEstacion: 1 } },
      ]);
      const res = await useCase.ejecutar('insp-1', [opEstacion(OP_A, 1)]);
      expect(res.omitidasIdempotentes).toEqual([OP_A]);
      expect(mapaSync.ejecutar).toHaveBeenCalledWith('insp-1', [expect.objectContaining({ tipo: 'REGISTRO_ESTACION' })], { hayCambios: false });
    });

    it('si el mapa falla, el lote igual queda aceptado y el mapa se informa PENDIENTE', async () => {
      mapaSync.ejecutar.mockRejectedValue(new Error('caído'));
      const res = await useCase.ejecutar('insp-1', [opEstacion(OP_B, 2)]);
      expect(res.procesadas).toEqual([OP_B]);
      expect(mockAuditoriaService.persistirInspeccionAuditoria).toHaveBeenCalled();
      expect(res.mapa).toMatchObject({ estado: 'PENDIENTE', visitaId: null, planos: [] });
      expect(res.mapa?.motivos[0]).toContain('se reintentará');
    });

    it('sin el puente configurado la respuesta no informa mapa (compatible hacia atrás)', async () => {
      useCase = new SincronizarInspeccionUseCase(mockInspeccionRepo, mockPersonalRepo, mockAuditoriaService, mockDb);
      const res = await useCase.ejecutar('insp-1', [opEstacion(OP_B, 2)]);
      expect(res).not.toHaveProperty('mapa');
    });
  });

  describe('actor de la sesión', () => {
    it('registra la operación a nombre de quien sincroniza y conserva el actorId declarado si difiere', async () => {
      mockInspeccionRepo.buscarPorId.mockResolvedValue(new Inspeccion('insp-1', 'srv-1'));
      mockPersonalRepo.buscarPorId.mockResolvedValue({ id: 'tec-2' });

      const res = await useCase.ejecutar('insp-1', [{ ...dummyOp, actorId: 'titular' }], { id: 'tec-2' });

      expect(res.procesadas).toEqual([dummyOp.operationId]);
      expect(mockPersonalRepo.buscarPorId).toHaveBeenCalledWith('tec-2');
      expect(mockAuditoriaService.persistirInspeccionAuditoria).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'tec-2',
          payloadNuevo: expect.objectContaining({ actorIdDeclarado: 'titular' }),
        }),
      );
    });

    it('si el actorId declarado coincide con la sesión no agrega actorIdDeclarado', async () => {
      mockInspeccionRepo.buscarPorId.mockResolvedValue(new Inspeccion('insp-1', 'srv-1'));

      await useCase.ejecutar('insp-1', [dummyOp], { id: 'tec-1' });

      const registro = mockAuditoriaService.persistirInspeccionAuditoria.mock.calls[0][0];
      expect(registro.actorId).toBe('tec-1');
      expect(registro.payloadNuevo).not.toHaveProperty('actorIdDeclarado');
    });

    it('rechaza el lote si la persona de la sesión no existe en el personal', async () => {
      mockInspeccionRepo.buscarPorId.mockResolvedValue(new Inspeccion('insp-1', 'srv-1'));
      mockPersonalRepo.buscarPorId.mockResolvedValue(null);

      await expect(useCase.ejecutar('insp-1', [dummyOp], { id: 'fantasma' })).rejects.toThrow('no existe en el personal');
      expect(mockAuditoriaService.persistirInspeccionAuditoria).not.toHaveBeenCalled();
    });
  });

  describe('evidencias (REGISTRO_ARCHIVO)', () => {
    const INSP = '11111111-2222-4333-8444-555555555555';
    const FILE = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const archivo: OperacionSync = {
      operationId: '22222222-2222-4222-8222-222222222222',
      tipo: 'REGISTRO_ARCHIVO',
      agregadoId: INSP,
      actorId: 'tec-1',
      clienteTimestamp: '2026-11-30T10:00:00.000Z',
      payload: {
        fileId: FILE,
        fileType: 'SIGNATURE',
        localPathRelative: `inspections/INS_99999999-8888-4777-8666-555555555555/signatures/SIG_${FILE}.png`,
        sha256: 'a'.repeat(64),
        sizeBytes: 10,
        mimeType: 'image/png',
        pinned: true,
        capturedAt: '2026-11-30T09:59:00.000Z',
      },
    };

    it('registra la evidencia de la inspección antes de la auditoría', async () => {
      const evidencias = { registrar: jest.fn().mockResolvedValue(undefined) };
      useCase = new SincronizarInspeccionUseCase(mockInspeccionRepo, mockPersonalRepo, mockAuditoriaService, mockDb, undefined, evidencias);
      mockInspeccionRepo.buscarPorId.mockResolvedValue(new Inspeccion(INSP, 'srv-1'));

      const res = await useCase.ejecutar(INSP, [archivo], { id: 'tec-1' });

      expect(res.procesadas).toEqual([archivo.operationId]);
      expect(evidencias.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          id: FILE,
          inspeccionId: INSP,
          tipo: 'SIGNATURE',
          storageKey: `inspections/INS_${INSP}/signatures/SIG_${FILE}.png`,
          actorId: 'tec-1',
        }),
      );
    });

    it('si la evidencia no se puede registrar, la operación no queda aceptada (se reintenta con el próximo lote)', async () => {
      const evidencias = { registrar: jest.fn().mockRejectedValue(new Error('BD caída')) };
      useCase = new SincronizarInspeccionUseCase(mockInspeccionRepo, mockPersonalRepo, mockAuditoriaService, mockDb, undefined, evidencias);
      mockInspeccionRepo.buscarPorId.mockResolvedValue(new Inspeccion(INSP, 'srv-1'));

      await expect(useCase.ejecutar(INSP, [archivo], { id: 'tec-1' })).rejects.toThrow('BD caída');
      expect(mockAuditoriaService.persistirInspeccionAuditoria).not.toHaveBeenCalled();
    });
  });

  describe('el técnico que sincroniza un borrador queda como participante', () => {
    const tecnico = (id: string, cargo = 'TECNICO_OPERADOR') => ({
      id, cargo, nombres: `Tec ${id}`, apellidos: 'Demo', usuario: id,
    });

    beforeEach(() => {
      mockInspeccionRepo.agregarParticipante = jest.fn().mockResolvedValue(undefined);
    });

    it('lo agrega a un borrador sin participantes: él participa y otro técnico no', async () => {
      const inspeccion = new Inspeccion('insp-1', 'srv-1');
      mockInspeccionRepo.buscarPorId.mockResolvedValue(inspeccion);
      mockPersonalRepo.buscarPorId.mockResolvedValue(tecnico('tec-A'));

      await useCase.ejecutar('insp-1', [dummyOp], { id: 'tec-A' });

      expect(mockInspeccionRepo.agregarParticipante).toHaveBeenCalledWith('insp-1', { id: 'tec-A', nombre: 'Tec tec-A Demo' });
      expect(inspeccion.participa('tec-A')).toBe(true);
      expect(inspeccion.participa('tec-B')).toBe(false);
    });

    it('no lo duplica si ya participa', async () => {
      const inspeccion = new Inspeccion({
        id: 'insp-1', servicioId: 'srv-1', codigoInspeccion: 'INSP-1', fechaEjecucion: '2026-12-01',
        tecnicosParticipantes: [{ id: 'tec-A', nombre: 'A' }],
      });
      mockInspeccionRepo.buscarPorId.mockResolvedValue(inspeccion);
      mockPersonalRepo.buscarPorId.mockResolvedValue(tecnico('tec-A'));

      await useCase.ejecutar('insp-1', [dummyOp], { id: 'tec-A' });

      expect(mockInspeccionRepo.agregarParticipante).not.toHaveBeenCalled();
      expect(inspeccion.tecnicosParticipantes).toHaveLength(1);
    });

    it('conserva a los participantes previos y suma al nuevo', async () => {
      const inspeccion = new Inspeccion({
        id: 'insp-1', servicioId: 'srv-1', codigoInspeccion: 'INSP-1', fechaEjecucion: '2026-12-01',
        tecnicosParticipantes: [{ id: 'tec-B', nombre: 'B' }],
      });
      mockInspeccionRepo.buscarPorId.mockResolvedValue(inspeccion);
      mockPersonalRepo.buscarPorId.mockResolvedValue(tecnico('tec-A'));

      await useCase.ejecutar('insp-1', [dummyOp], { id: 'tec-A' });

      expect(inspeccion.tecnicosParticipantes.map((t) => t.id)).toEqual(['tec-B', 'tec-A']);
    });

    it('no anota a un administrador ni a un supervisor', async () => {
      const inspeccion = new Inspeccion('insp-1', 'srv-1');
      mockInspeccionRepo.buscarPorId.mockResolvedValue(inspeccion);
      mockPersonalRepo.buscarPorId.mockResolvedValue(tecnico('adm', 'ADMINISTRADOR'));

      await useCase.ejecutar('insp-1', [dummyOp], { id: 'adm' });

      expect(mockInspeccionRepo.agregarParticipante).not.toHaveBeenCalled();
      expect(inspeccion.tecnicosParticipantes).toHaveLength(0);
    });
  });

  describe('horas del servicio y datos que llegan después del cierre', () => {
    const registro = (tipo: string, payload: object, n = 2): OperacionSync => ({
      ...dummyOp, operationId: `22222222-2222-4222-8222-00000000000${n}`, tipo: tipo as OperacionSync['tipo'], payload: payload as Record<string, unknown>,
    });
    const campo = registro('REGISTRO_SERVICIO_CAMPO', { horaInicio: '09:55', horaFin: '10:29', firmanteNombre: 'Ana' });

    const conInforme = (admite: boolean) => new SincronizarInspeccionUseCase(
      mockInspeccionRepo, mockPersonalRepo, mockAuditoriaService, mockDb, undefined, undefined,
      { emitirParaInspeccionCerrada: jest.fn(), admiteDatosTardios: jest.fn().mockResolvedValue(admite) },
    );
    const cerradaSinRegistro = () => {
      const inspeccion = new Inspeccion('insp-1', 'srv-1');
      inspeccion.cerrar({ fechaCierre: '2026-12-20T15:30:00.000Z' });
      return inspeccion;
    };

    beforeEach(() => {
      mockInspeccionRepo.registrarHorario = jest.fn().mockResolvedValue(undefined);
    });

    it('el formulario de campo fija las horas de la inspección abierta; el acta DRT solo completa lo vacío', async () => {
      mockInspeccionRepo.buscarPorId.mockResolvedValue(new Inspeccion('insp-1', 'srv-1'));
      await useCase.ejecutar('insp-1', [campo, registro('REGISTRO_SERVICIO_DRT', { horaInicio: '08:00', horaTermino: '09:00' }, 3)]);
      expect(mockInspeccionRepo.registrarHorario.mock.calls).toEqual([
        ['insp-1', { horaInicio: '09:55', horaFin: '10:29' }, { soloSiVacio: false }],
        ['insp-1', { horaInicio: '08:00', horaFin: '09:00' }, { soloSiVacio: true }],
      ]);
    });

    it('cerrada sin su formulario y con el informe en revisión: lo acepta y solo completa las horas', async () => {
      mockInspeccionRepo.buscarPorId.mockResolvedValue(cerradaSinRegistro());
      const res = await conInforme(true).ejecutar('insp-1', [campo, dummyOp]);
      expect(res.procesadas).toEqual([campo.operationId]);
      expect(res.conflictos.map((c) => c.operationId)).toEqual([dummyOp.operationId]);
      expect(mockInspeccionRepo.registrarHorario).toHaveBeenCalledWith('insp-1', { horaInicio: '09:55', horaFin: '10:29' }, { soloSiVacio: true });
    });

    it('cerrada sin su formulario pero con un lote sin el registro del servicio (solo estaciones o fotos): 409', async () => {
      mockInspeccionRepo.buscarPorId.mockResolvedValue(cerradaSinRegistro());
      await expect(conInforme(true).ejecutar('insp-1', [dummyOp])).rejects.toThrow('no acepta más sincronizaciones');
      const foto = registro('REGISTRO_ARCHIVO', { fileId: 'f-1' }, 4);
      await expect(conInforme(true).ejecutar('insp-1', [foto])).rejects.toThrow('no acepta más sincronizaciones');
    });

    it('cerrada con su formulario, o con el informe aprobado: 409 como siempre', async () => {
      mockInspeccionRepo.buscarPorId.mockResolvedValue(cerradaSinRegistro());
      await expect(conInforme(false).ejecutar('insp-1', [campo])).rejects.toThrow('no acepta más sincronizaciones');
      mockAuditoriaService.listarPorInspeccion.mockResolvedValue([
        { accion: 'REGISTRO_SERVICIO_CAMPO', payload_nuevo: {}, server_received_at: new Date('2026-12-20T15:00:00.000Z') },
      ]);
      await expect(conInforme(true).ejecutar('insp-1', [campo])).rejects.toThrow('no acepta más sincronizaciones');
      expect(mockInspeccionRepo.registrarHorario).not.toHaveBeenCalled();
    });
  });
});
