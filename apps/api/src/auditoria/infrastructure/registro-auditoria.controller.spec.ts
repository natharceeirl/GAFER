import type { Response } from 'express';
import type { TokenPayload } from '../../auth/domain/ports/token.service.port';
import type { ConsultarRegistroAuditoriaUseCase } from '../application/consultar-registro-auditoria.usecase';
import type { ExportarRegistroAuditoriaUseCase } from '../application/exportar-registro-auditoria.usecase';
import { RegistroAuditoriaController } from './registro-auditoria.controller';

const usuario: TokenPayload = {
  id: 'u-1',
  dni: '12345678',
  usuario: 'ADMIN.UNO',
  cargo: 'ADMINISTRADOR',
  nombreCompleto: 'Admin Uno',
  exp: 0,
};

describe('RegistroAuditoriaController (GAF-75)', () => {
  const consultar = { ejecutar: jest.fn() };
  const exportar = { ejecutar: jest.fn() };
  const controller = new RegistroAuditoriaController(
    consultar as unknown as ConsultarRegistroAuditoriaUseCase,
    exportar as unknown as ExportarRegistroAuditoriaUseCase,
  );

  beforeEach(() => jest.resetAllMocks());

  it('consulta con los filtros y el actor de la sesión', async () => {
    const pagina = { total: 0, limit: 20, offset: 0, items: [] };
    consultar.ejecutar.mockResolvedValue(pagina);

    await expect(controller.consultar({ actorRol: 'SUPERVISOR', limit: 20, offset: 0 }, usuario)).resolves.toBe(pagina);
    expect(consultar.ejecutar).toHaveBeenCalledWith(
      { actorRol: 'SUPERVISOR', limit: 20, offset: 0 },
      { id: 'u-1', usuario: 'ADMIN.UNO', rol: 'ADMINISTRADOR' },
    );
  });

  it('entrega el CSV como descarga UTF-8 que no se guarda en caché', async () => {
    exportar.ejecutar.mockResolvedValue({ nombreArchivo: 'auditoria-20260501-233009.csv', contenido: '﻿á;b\r\n', filas: 0 });
    const res = { status: jest.fn().mockReturnThis(), set: jest.fn().mockReturnThis(), end: jest.fn() };

    await controller.exportar({ modulo: 'DOCUMENTOS' }, usuario, res as unknown as Response);

    expect(exportar.ejecutar).toHaveBeenCalledWith({ modulo: 'DOCUMENTOS' }, { id: 'u-1', usuario: 'ADMIN.UNO', rol: 'ADMINISTRADOR' });
    expect(res.status).toHaveBeenCalledWith(200);
    const cuerpo = res.end.mock.calls[0][0] as Buffer;
    expect(cuerpo.toString('utf-8')).toBe('﻿á;b\r\n');
    expect(res.set).toHaveBeenCalledWith({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="auditoria-20260501-233009.csv"',
      'Content-Length': String(cuerpo.length),
      'Cache-Control': 'private, no-store',
    });
  });
});
