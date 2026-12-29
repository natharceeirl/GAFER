import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Proveedor } from '@gafer/contracts';
import type { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import type { ProveedorRepository } from '../domain/ports/proveedor.repository';
import { ProveedoresUseCase } from './proveedores.usecase';

const actor = { actorId: 'a1', actorUsuario: 'admin', actorRol: 'ADMINISTRADOR' };
const demo: Proveedor = { id: 'p1', razonSocial: 'Agro Demo', ruc: null, contactoNombre: null, contactoTelefono: null, contactoCorreo: null, estado: 'ACTIVO' };

function preparar(existentes: Proveedor[] = [demo]) {
  const repository: jest.Mocked<ProveedorRepository> = {
    listar: jest.fn(async () => existentes),
    buscarPorId: jest.fn(async (id) => existentes.find((p) => p.id === id) ?? null),
    buscarPorRazonSocial: jest.fn(async (nombre) => existentes.find((p) => p.razonSocial.toLowerCase() === nombre.toLowerCase()) ?? null),
    crear: jest.fn(async (datos) => ({ ...demo, ...datos, id: 'p2' })),
    actualizar: jest.fn(async (proveedor) => proveedor),
  };
  const registrarEvento = jest.fn();
  return { uc: new ProveedoresUseCase(repository, { registrarEvento } as unknown as AuditoriaService), repository, registrarEvento };
}

describe('ProveedoresUseCase', () => {
  it('registra y audita un proveedor nuevo', async () => {
    const { uc, registrarEvento } = preparar();
    await expect(uc.registrar({ razonSocial: 'Química Demo' }, actor)).resolves.toMatchObject({ id: 'p2', razonSocial: 'Química Demo' });
    expect(registrarEvento).toHaveBeenCalledWith(
      expect.objectContaining({ ...actor, modulo: 'MANTENIMIENTO', accion: 'CREAR_PROVEEDOR', entidad: 'proveedor', entidadId: 'p2', payloadAnterior: null }),
    );
  });

  it('rechaza una razón social repetida y avisa si la existente está inactiva', async () => {
    const activo = preparar();
    await expect(activo.uc.registrar({ razonSocial: 'AGRO DEMO' }, actor)).rejects.toThrow(ConflictException);
    expect(activo.repository.crear).not.toHaveBeenCalled();
    const inactivo = preparar([{ ...demo, estado: 'INACTIVO' }]);
    await expect(inactivo.uc.registrar({ razonSocial: 'agro demo' }, actor)).rejects.toThrow(/está inactivo/);
  });

  it('corrige sin chocar consigo mismo y conserva los datos que no cambian', async () => {
    const { uc, repository, registrarEvento } = preparar();
    await uc.actualizar('p1', { razonSocial: 'AGRO DEMO' }, actor);
    expect(repository.actualizar).toHaveBeenCalledWith({ ...demo, razonSocial: 'AGRO DEMO' }, 'Agro Demo');
    expect(registrarEvento).toHaveBeenCalledWith(expect.objectContaining({ accion: 'ACTUALIZAR_PROVEEDOR', payloadAnterior: demo }));
  });

  it('desactiva y activa con su propia acción de auditoría', async () => {
    const { uc, registrarEvento } = preparar();
    await uc.actualizar('p1', { estado: 'INACTIVO' }, actor);
    expect(registrarEvento).toHaveBeenLastCalledWith(expect.objectContaining({ accion: 'DESACTIVAR_PROVEEDOR' }));
  });

  it('un proveedor inexistente es 404 y no se audita', async () => {
    const { uc, registrarEvento } = preparar();
    await expect(uc.actualizar('otro', { estado: 'INACTIVO' }, actor)).rejects.toThrow(NotFoundException);
    expect(registrarEvento).not.toHaveBeenCalled();
  });
});
