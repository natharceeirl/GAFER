import {
  redactarCamposSensibles,
  resumirPayloadAuditoria,
  VALOR_REDACTADO,
} from './redactar-sensibles';
import { AuditoriaService } from './auditoria.service';

describe('redactarCamposSensibles', () => {
  it('redacta clave, password, token, firmas, fotos y PII a cualquier profundidad sin mutar el original', () => {
    const dataUrl = 'data:image/png;base64,' + 'A'.repeat(400);
    const base64Largo = 'B'.repeat(300);
    const original = {
      usuario: 'demo.tecnico1',
      clave: 'tecnico12345',
      firmaCliente: dataUrl,
      evidencia: base64Largo,
      telefono: '999888777',
      correo: 'cliente@gafer.pe',
      dni: '12345678',
      headers: { Authorization: 'Bearer xyz', cookie: 'sid=123' },
      anidado: { Password: 'x', refreshToken: 'r', accessToken: 'a', fotoUrl: 'x', imagenBase64: 'y', otro: 1, lista: [{ contrasena: 'c', ok: true }] },
      apiSecret: 's',
      contraseña: 'ñ',
    };
    const copia = JSON.parse(JSON.stringify(original));
    const r = redactarCamposSensibles(original) as any;
    expect(r.usuario).toBe('demo.tecnico1');
    expect(r.clave).toBe(VALOR_REDACTADO);
    expect(r.firmaCliente).toBe(VALOR_REDACTADO);
    expect(r.evidencia).toBe(VALOR_REDACTADO);
    expect(r.telefono).toBe('999888777');
    expect(r.correo).toBe('cliente@gafer.pe');
    expect(r.dni).toBe('12345678');
    expect(r.headers.Authorization).toBe(VALOR_REDACTADO);
    expect(r.headers.cookie).toBe(VALOR_REDACTADO);
    expect(r.anidado.Password).toBe(VALOR_REDACTADO);
    expect(r.anidado.refreshToken).toBe(VALOR_REDACTADO);
    expect(r.anidado.accessToken).toBe(VALOR_REDACTADO);
    expect(r.anidado.fotoUrl).toBe(VALOR_REDACTADO);
    expect(r.anidado.imagenBase64).toBe(VALOR_REDACTADO);
    expect(r.anidado.otro).toBe(1);
    expect(r.anidado.lista[0]).toEqual({ contrasena: VALOR_REDACTADO, ok: true });
    expect(r.apiSecret).toBe(VALOR_REDACTADO);
    expect(r['contraseña']).toBe(VALOR_REDACTADO);
    expect(original).toEqual(copia);
  });

  it('deja intactos null, primitivos y arreglos sin campos sensibles', () => {
    expect(redactarCamposSensibles(null)).toBeNull();
    expect(redactarCamposSensibles('texto')).toBe('texto');
    expect(redactarCamposSensibles([1, { a: 2 }])).toEqual([1, { a: 2 }]);
  });

  it('resumirPayloadAuditoria solo conserva metadatos compactos', () => {
    const grande = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, 'X'.repeat(500)]));
    expect(resumirPayloadAuditoria(grande)).toEqual({
      tipo: 'object',
      totalClaves: 30,
      claves: Array.from({ length: 20 }, (_, i) => `k${i}`),
    });
    expect(resumirPayloadAuditoria([1, 2, 3])).toEqual({ tipo: 'array', cantidad: 3 });
    expect(resumirPayloadAuditoria(null)).toBeNull();
  });
});

describe('AuditoriaService.registrar', () => {
  const originalEnv = process.env.AUDITORIA_MEMORIA_MAX;
  afterEach(() => {
    if (originalEnv === undefined) delete process.env.AUDITORIA_MEMORIA_MAX;
    else process.env.AUDITORIA_MEMORIA_MAX = originalEnv;
  });

  it('no guarda la clave del login en memoria ni en el log', async () => {
    const service = new AuditoriaService();
    const log = jest.spyOn((service as any).logger, 'log').mockImplementation(() => undefined);
    await service.registrar({
      actor: 'desconocido',
      handler: 'login',
      timestamp: '2026-12-04T00:00:00Z',
      camposModificados: { usuario: 'demo.tecnico1', clave: 'tecnico12345' },
    });
    expect(service.obtenerEventosMemoria()[0].camposModificados).toEqual({ usuario: 'demo.tecnico1', clave: VALOR_REDACTADO });
    expect(JSON.stringify(log.mock.calls)).not.toContain('tecnico12345');
    expect(JSON.stringify(log.mock.calls)).toContain(VALOR_REDACTADO);
  });

  it('acota la memoria en RAM aunque se registren 2000 eventos', async () => {
    process.env.AUDITORIA_MEMORIA_MAX = '50';
    const service = new AuditoriaService();
    jest.spyOn((service as any).logger, 'log').mockImplementation(() => undefined);
    for (let i = 0; i < 2000; i++) {
      await service.registrar({
        actor: `tec-${i}`,
        handler: 'cerrar',
        timestamp: '2026-12-28T00:00:00Z',
        camposModificados: { tipo: 'object', totalClaves: 2, claves: ['a', 'b'] },
      });
    }
    const eventos = service.obtenerEventosMemoria();
    expect(eventos).toHaveLength(50);
    expect(eventos[0].actor).toBe('tec-1950');
    expect(eventos[49].actor).toBe('tec-1999');
  });

  it('permite desactivar por completo el buffer en memoria (modo producción)', async () => {
    process.env.AUDITORIA_MEMORIA_MAX = '0';
    const service = new AuditoriaService();
    jest.spyOn((service as any).logger, 'log').mockImplementation(() => undefined);
    await service.registrar({
      actor: 'tec-1',
      handler: 'cerrar',
      timestamp: '2026-12-28T00:00:00Z',
      camposModificados: { ok: true },
    });
    expect(service.obtenerEventosMemoria()).toHaveLength(0);
  });

  it('conserva el payload operativo en inspecciones_auditoria y redacta detalles en auditoria_eventos', async () => {
    const values = jest.fn().mockReturnThis();
    const db: any = {
      insertInto: jest.fn().mockReturnThis(),
      values,
      execute: jest.fn().mockResolvedValue(undefined),
      returningAll: jest.fn().mockReturnThis(),
      executeTakeFirstOrThrow: jest.fn().mockResolvedValue({
        id: 'e-1',
        actor_id: null,
        actor_usuario: 'ADMIN',
        actor_rol: 'ADMINISTRADOR',
        modulo: 'MANTENIMIENTO',
        accion: 'EDITAR',
        entidad: 'personal',
        entidad_id: 'p-1',
        payload_anterior: null,
        payload_nuevo: null,
        detalles: {},
        created_at: new Date('2026-12-28T00:00:00Z'),
      }),
    };
    const service = new AuditoriaService(db);
    await service.persistirInspeccionAuditoria({
      inspeccionId: 'i',
      actorId: 'a',
      accion: 'X',
      payloadNuevo: { firmaCliente: { nombre: 'Ana Ruiz', cargo: 'Jefa' }, n: 1 },
    });
    expect(values.mock.calls[0][0].payload_nuevo).toBe(
      JSON.stringify({ firmaCliente: { nombre: 'Ana Ruiz', cargo: 'Jefa' }, n: 1 }),
    );

    await service.registrarEvento({
      actorUsuario: 'admin',
      actorRol: 'ADMINISTRADOR',
      modulo: 'MANTENIMIENTO',
      accion: 'EDITAR',
      entidad: 'personal',
      entidadId: 'p-1',
      detalles: { firma: 'data:image/png;base64,' + 'A'.repeat(300), motivo: 'ok' },
    });
    expect(values.mock.calls[1][0].detalles).toBe(JSON.stringify({ firma: VALOR_REDACTADO, motivo: 'ok' }));
  });
});
