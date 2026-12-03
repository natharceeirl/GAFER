import { AuditoriaService } from './auditoria.service';

describe('AuditoriaService', () => {
  let service: AuditoriaService;
  let mockDb: any;
  let mockPersonalRepo: any;

  beforeEach(() => {
    mockDb = {
      insertInto: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue(undefined),
      selectFrom: jest.fn().mockReturnThis(),
      selectAll: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
    };

    mockPersonalRepo = {
      buscarPorId: jest.fn(),
      buscarPorUsuario: jest.fn(),
    };

    service = new AuditoriaService(mockDb, mockPersonalRepo);
  });

  it('debe registrar un evento en memoria', async () => {
    await service.registrar({
      actor: 'tec-1',
      handler: 'cerrar',
      timestamp: '2026-09-20T18:00:00Z',
      camposModificados: { test: true },
    });

    const eventos = service.obtenerEventosMemoria();
    expect(eventos).toHaveLength(1);
    expect(eventos[0].actor).toBe('tec-1');
  });

  it('debe persistir auditoria en inspecciones_auditoria', async () => {
    await service.persistirInspeccionAuditoria({
      inspeccionId: '00000000-0000-0000-0000-000000000001',
      actorId: '00000000-0000-0000-0000-000000000002',
      accion: 'CIERRE',
      payloadNuevo: { consumos: [] },
    });

    expect(mockDb.insertInto).toHaveBeenCalledWith('inspecciones_auditoria');
    expect(mockDb.values).toHaveBeenCalledWith(
      expect.objectContaining({
        inspeccion_id: '00000000-0000-0000-0000-000000000001',
        actor_id: '00000000-0000-0000-0000-000000000002',
        accion: 'CIERRE',
        payload_nuevo: JSON.stringify({ consumos: [] }),
      }),
    );
  });

  describe('registrarEvento (GAF-75)', () => {
    const filaInsertada = {
      id: 'e-1',
      actor_id: null,
      actor_usuario: 'ADMIN',
      actor_rol: 'ADMINISTRADOR',
      modulo: 'MANTENIMIENTO',
      accion: 'CREAR_CLIENTE',
      entidad: 'cliente',
      entidad_id: 'c-1',
      payload_anterior: null,
      payload_nuevo: null,
      detalles: {},
      created_at: new Date('2026-05-02T15:00:00Z'),
    };
    const base = {
      actorUsuario: 'admin',
      actorRol: 'ADMINISTRADOR',
      modulo: 'MANTENIMIENTO',
      accion: 'CREAR_CLIENTE',
      entidad: 'cliente',
      entidadId: 'c-1',
    };

    beforeEach(() => {
      mockDb.returningAll = jest.fn().mockReturnThis();
      mockDb.executeTakeFirstOrThrow = jest.fn().mockResolvedValue(filaInsertada);
    });

    it('vincula el actor solo si existe en personal: el ID se resuelve en la misma inserción, no se copia tal cual', async () => {
      await service.registrarEvento({ ...base, actorId: '11111111-1111-4111-8111-111111111111' });

      const valores = mockDb.values.mock.calls[0][0];
      expect(valores.actor_id).toBeDefined();
      expect(valores.actor_id).not.toBe('11111111-1111-4111-8111-111111111111');
      expect(valores.actor_usuario).toBe('ADMIN');
    });

    it('un ID que no es UUID (o ausente) deja el evento sin actor_id, pero con usuario y rol', async () => {
      await service.registrarEvento({ ...base, actorId: 'no-es-uuid' });
      await service.registrarEvento({ ...base });

      expect(mockDb.values.mock.calls.map((c: any[]) => c[0].actor_id)).toEqual([null, null]);
    });
  });

  it('debe resolver actorId por UUID o por usuario', async () => {
    mockPersonalRepo.buscarPorId.mockResolvedValueOnce({ id: 'uuid-personal' });
    const resId = await service.resolverActorId('11111111-1111-1111-1111-111111111111');
    expect(resId).toBe('uuid-personal');

    mockPersonalRepo.buscarPorUsuario.mockResolvedValueOnce({ id: 'uuid-por-usuario' });
    const resUser = await service.resolverActorId('JPEREZ');
    expect(resUser).toBe('uuid-por-usuario');
  });
});
