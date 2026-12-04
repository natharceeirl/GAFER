import { redactarCamposSensibles, VALOR_REDACTADO } from './redactar-sensibles';
import { AuditoriaService } from './auditoria.service';

describe('redactarCamposSensibles', () => {
  it('redacta clave, password, token y variantes a cualquier profundidad sin mutar el original', () => {
    const original = {
      usuario: 'demo.tecnico1',
      clave: 'tecnico12345',
      anidado: { Password: 'x', refreshToken: 'r', accessToken: 'a', otro: 1, lista: [{ contrasena: 'c', ok: true }] },
      apiSecret: 's',
      contraseña: 'ñ',
    };
    const copia = JSON.parse(JSON.stringify(original));
    const r = redactarCamposSensibles(original) as any;
    expect(r.usuario).toBe('demo.tecnico1');
    expect(r.clave).toBe(VALOR_REDACTADO);
    expect(r.anidado.Password).toBe(VALOR_REDACTADO);
    expect(r.anidado.refreshToken).toBe(VALOR_REDACTADO);
    expect(r.anidado.accessToken).toBe(VALOR_REDACTADO);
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
});

describe('AuditoriaService.registrar', () => {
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

  it('redacta también el payload persistido en inspecciones_auditoria', async () => {
    const values = jest.fn().mockReturnThis();
    const db: any = { insertInto: jest.fn().mockReturnThis(), values, execute: jest.fn().mockResolvedValue(undefined) };
    const service = new AuditoriaService(db);
    await service.persistirInspeccionAuditoria({
      inspeccionId: 'i', actorId: 'a', accion: 'X', payloadNuevo: { token: 'abc', n: 1 },
    });
    expect(values.mock.calls[0][0].payload_nuevo).toBe(JSON.stringify({ token: VALOR_REDACTADO, n: 1 }));
  });
});
