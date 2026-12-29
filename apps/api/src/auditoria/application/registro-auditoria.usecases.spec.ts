import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { LIMITE_EXPORTACION_AUDITORIA, type EventoAuditoriaListado } from '@gafer/contracts';
import type { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import type { RegistroAuditoriaRepository } from '../domain/ports/registro-auditoria.repository';
import { ConsultarRegistroAuditoriaUseCase } from './consultar-registro-auditoria.usecase';
import { ExportarRegistroAuditoriaUseCase } from './exportar-registro-auditoria.usecase';

const ADMIN = { id: 'u-1', usuario: 'ADMIN.UNO', rol: 'ADMINISTRADOR' };

const evento = (accion: string): EventoAuditoriaListado => ({
  id: '33333333-3333-4333-8333-333333333333',
  actorId: null,
  actorUsuario: 'SUP.UNO',
  actorRol: 'SUPERVISOR',
  modulo: 'DOCUMENTOS',
  accion,
  entidad: 'documento',
  entidadId: 'd-1',
  payloadAnterior: { estado: 'ENVIADO_A_REVISION' },
  payloadNuevo: { estado: 'APROBADO' },
  detalles: {},
  createdAt: '2026-05-02T15:04:05.000Z',
});

describe('Registro de auditoría: casos de uso (GAF-75)', () => {
  let repo: jest.Mocked<RegistroAuditoriaRepository>;
  let auditoria: { registrarEvento: jest.Mock };

  beforeEach(() => {
    repo = { buscar: jest.fn(), contar: jest.fn(), listar: jest.fn(), nombresDe: jest.fn().mockResolvedValue(new Map()) };
    auditoria = { registrarEvento: jest.fn().mockResolvedValue(null) };
  });

  describe('ConsultarRegistroAuditoriaUseCase', () => {
    const consultar = () => new ConsultarRegistroAuditoriaUseCase(repo);

    it('devuelve la página con los filtros pedidos', async () => {
      repo.buscar.mockResolvedValue({ total: 41, items: [evento('TRANSICION')] });

      const pagina = await consultar().ejecutar({ modulo: 'DOCUMENTOS', limit: 20, offset: 20 }, ADMIN);

      expect(repo.buscar).toHaveBeenCalledWith({ modulo: 'DOCUMENTOS' }, { limit: 20, offset: 20 });
      expect(pagina).toEqual({ total: 41, limit: 20, offset: 20, items: [{ ...evento('TRANSICION'), entidadNombre: null }] });
    });

    it('nombra las entidades con lo que trae el evento y busca el resto en una sola llamada', async () => {
      const cliente = { ...evento('CREAR_CLIENTE'), entidad: 'cliente', entidadId: 'c-1', payloadNuevo: { razonSocial: 'Kappa' } };
      const entrada = { ...evento('ENTRADA_STOCK'), entidad: 'INSUMO', entidadId: 'i-1', payloadNuevo: { lote: 'L' } };
      repo.buscar.mockResolvedValue({ total: 3, items: [cliente, entrada, evento('TRANSICION')] });
      repo.nombresDe.mockResolvedValue(new Map([['insumo:i-1', 'Klerat']]));

      const pagina = await consultar().ejecutar({ limit: 20, offset: 0 }, ADMIN);

      expect(pagina.items.map((e) => e.entidadNombre)).toEqual(['Kappa', 'Klerat', null]);
      expect(repo.nombresDe).toHaveBeenCalledTimes(1);
      expect(repo.nombresDe).toHaveBeenCalledWith([{ tipo: 'insumo', id: 'i-1' }, { tipo: 'documento', id: 'd-1' }]);
    });

    it.each(['SUPERVISOR', 'TECNICO_OPERADOR'])('rechaza a %s aunque llegue a la aplicación (decisión C6)', async (rol) => {
      await expect(consultar().ejecutar({ limit: 20, offset: 0 }, { ...ADMIN, rol })).rejects.toBeInstanceOf(ForbiddenException);
      expect(repo.buscar).not.toHaveBeenCalled();
    });
  });

  describe('ExportarRegistroAuditoriaUseCase', () => {
    const exportar = () => new ExportarRegistroAuditoriaUseCase(repo, auditoria as unknown as AuditoriaService);
    const ahora = new Date('2026-05-02T04:30:09Z');

    it('genera el CSV con los mismos filtros, del más reciente al más antiguo, y deja constancia de la exportación', async () => {
      repo.contar.mockResolvedValue(2);
      repo.listar.mockResolvedValue([evento('TRANSICION'), evento('DESCARGAR_PDF')]);

      const resultado = await exportar().ejecutar({ modulo: 'DOCUMENTOS', texto: 'APROBADO', accion: undefined }, ADMIN, ahora);

      expect(repo.contar).toHaveBeenCalledWith({ modulo: 'DOCUMENTOS', texto: 'APROBADO' });
      expect(repo.listar).toHaveBeenCalledWith({ modulo: 'DOCUMENTOS', texto: 'APROBADO' }, LIMITE_EXPORTACION_AUDITORIA);
      expect(resultado.nombreArchivo).toBe('auditoria-20260501-233009.csv');
      expect(resultado.filas).toBe(2);
      expect(resultado.contenido.slice(1).split('\r\n')).toHaveLength(4);
      expect(auditoria.registrarEvento).toHaveBeenCalledWith({
        actorId: 'u-1',
        actorUsuario: 'ADMIN.UNO',
        actorRol: 'ADMINISTRADOR',
        modulo: 'AUDITORIA',
        accion: 'EXPORTAR_AUDITORIA',
        entidad: 'auditoria_eventos',
        entidadId: 'exportacion',
        payloadNuevo: { filtros: { modulo: 'DOCUMENTOS', texto: 'APROBADO' }, filas: 2 },
      });
    });

    it('por encima del tope responde 422 con un mensaje claro, sin leer los eventos ni auditar', async () => {
      repo.contar.mockResolvedValue(LIMITE_EXPORTACION_AUDITORIA + 1);

      const error = await exportar()
        .ejecutar({}, ADMIN, ahora)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect((error as Error).message).toBe(
        'La exportación tiene 50001 eventos y el máximo es 50000. Acote los filtros (por ejemplo, el rango de fechas) e intente de nuevo.',
      );
      expect(repo.listar).not.toHaveBeenCalled();
      expect(auditoria.registrarEvento).not.toHaveBeenCalled();
    });

    it('exactamente en el tope sí exporta', async () => {
      repo.contar.mockResolvedValue(LIMITE_EXPORTACION_AUDITORIA);
      repo.listar.mockResolvedValue([]);

      await expect(exportar().ejecutar({}, ADMIN, ahora)).resolves.toEqual(expect.objectContaining({ filas: 0 }));
    });

    it('rechaza a quien no es Administrador', async () => {
      await expect(exportar().ejecutar({}, { ...ADMIN, rol: 'SUPERVISOR' }, ahora)).rejects.toBeInstanceOf(ForbiddenException);
      expect(repo.contar).not.toHaveBeenCalled();
    });
  });
});
