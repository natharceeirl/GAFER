import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { leerCatalogosPersonalizados, type CatalogosPersonalizados } from '../domain/catalogos-personalizados';
import { ConfiguracionSistema } from '../domain/configuracion-sistema';
import { ActualizarConfiguracionUseCase } from './actualizar-configuracion.usecase';
import { CatalogosPersonalizadosUseCase } from './catalogos-personalizados.usecase';

const actor = { actorUsuario: 'admin', actorRol: 'ADMINISTRADOR' };

function preparar() {
  const config = new ConfiguracionSistema();
  config.parametros = { etiquetasCatalogo: { PASTA: 'Pasta original' }, empresa: { razonSocial: 'Empresa' } };
  const auditoria = { registrarEvento: jest.fn() };
  const repository = {
    obtener: async () => config,
    guardar: jest.fn(),
    actualizarCatalogosPersonalizados: async <T>(actualizar: (catalogos: CatalogosPersonalizados) => T) => {
      const catalogos = { ...leerCatalogosPersonalizados(config.parametros) };
      const resultado = actualizar(catalogos);
      config.actualizarParametros({ catalogosPersonalizados: catalogos });
      return resultado;
    },
  };
  const servicioAuditoria = auditoria as unknown as AuditoriaService;
  return {
    uc: new CatalogosPersonalizadosUseCase(repository, servicioAuditoria),
    actualizarConfiguracion: new ActualizarConfiguracionUseCase(repository, servicioAuditoria),
    config,
    auditoria,
  };
}

describe('Catálogos personalizados', () => {
  it('lee una configuración anterior y agrega opciones a los catálogos que las admiten sin tocar otros parámetros', async () => {
    const { uc, config } = preparar();
    expect(await uc.listar()).toEqual({});
    await uc.agregar('presentaciones-insumo', { codigo: ' espuma_seca ', etiqueta: ' Espuma seca ' }, actor);
    await uc.agregar('tipos-equipo', { codigo: 'dron', etiqueta: 'Dron' }, actor);
    expect(config.parametros).toEqual({
      etiquetasCatalogo: { PASTA: 'Pasta original' },
      empresa: { razonSocial: 'Empresa' },
      catalogosPersonalizados: {
        'presentaciones-insumo': [{ codigo: 'ESPUMA_SECA', etiqueta: 'Espuma seca', activo: true }],
        'tipos-equipo': [{ codigo: 'DRON', etiqueta: 'Dron', activo: true }],
      },
    });
    expect(await uc.listar()).toEqual(config.parametros.catalogosPersonalizados);
  });

  it('renombra y desactiva conservando el código y audita el cambio', async () => {
    const { uc, auditoria } = preparar();
    const creado = await uc.agregar('tipos-equipo', { codigo: 'DRON', etiqueta: 'Dron' }, actor);
    const editado = await uc.editar('tipos-equipo', creado.codigo, { etiqueta: ' Dron aspersor ', activo: false }, actor);
    expect(editado).toEqual({ codigo: 'DRON', etiqueta: 'Dron aspersor', activo: false });
    expect((await uc.listar())['tipos-equipo']).toEqual([editado]);
    expect(auditoria.registrarEvento).toHaveBeenLastCalledWith(expect.objectContaining({ payloadAnterior: creado, payloadNuevo: editado }));
    await expect(uc.agregar('tipos-equipo', { codigo: ' dron ', etiqueta: 'Otro dron' }, actor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('reactiva una opción desactivada conservando su código y etiqueta', async () => {
    const { uc, auditoria } = preparar();
    const creada = await uc.agregar('tipos-equipo', { codigo: 'DRON', etiqueta: 'Dron' }, actor);
    const desactivada = await uc.editar('tipos-equipo', creada.codigo, { activo: false }, actor);

    const reactivada = await uc.editar('tipos-equipo', creada.codigo, { activo: true }, actor);

    expect(reactivada).toEqual({ codigo: 'DRON', etiqueta: 'Dron', activo: true });
    expect((await uc.listar())['tipos-equipo']).toEqual([reactivada]);
    expect(auditoria.registrarEvento).toHaveBeenLastCalledWith(expect.objectContaining({
      payloadAnterior: desactivada,
      payloadNuevo: reactivada,
    }));
  });

  it('rechaza los códigos fijos, los códigos inválidos y las escrituras de otros roles', async () => {
    const { uc } = preparar();
    const supervisor = { ...actor, actorRol: 'SUPERVISOR' };
    await expect(uc.agregar('presentaciones-insumo', { codigo: ' gel ', etiqueta: 'Gel nuevo' }, actor)).rejects.toBeInstanceOf(ConflictException);
    await expect(uc.agregar('tipos-equipo', { codigo: 'sin/código', etiqueta: 'Otra etiqueta' }, actor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(uc.editar('presentaciones-insumo', 'GEL', { activo: false }, actor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(uc.agregar('tipos-equipo', { codigo: 'DRON', etiqueta: 'Dron' }, supervisor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(uc.editar('tipos-equipo', 'DRON', { activo: false }, supervisor)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await uc.listar()).toEqual({});
  });

  it('no agrega tipos de cebo: la app usa una lista fija y nunca los ofrecería', async () => {
    const { uc, auditoria } = preparar();
    await expect(uc.agregar('tipos-cebo', { codigo: 'GRANULADO', etiqueta: 'Granulado' }, actor)).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('tipos de cebo'),
    });
    expect(await uc.listar()).toEqual({});
    expect(auditoria.registrarEvento).not.toHaveBeenCalled();
  });

  it('acepta los mismos códigos que los formularios: de 2 a 40 caracteres', async () => {
    const { uc } = preparar();
    for (const codigo of ['A', 'A'.repeat(41), 'A'.repeat(60)]) {
      await expect(uc.agregar('tipos-equipo', { codigo, etiqueta: 'Equipo' }, actor)).rejects.toMatchObject({
        status: 400,
        message: expect.stringContaining('2 a 40'),
      });
    }
    for (const codigo of ['AB', 'A'.repeat(40)]) {
      await expect(uc.agregar('tipos-equipo', { codigo, etiqueta: 'Equipo' }, actor)).resolves.toMatchObject({ codigo });
    }
  });

  it('las opciones guardadas antes de estas reglas se siguen leyendo, renombrando y desactivando', async () => {
    const { uc, config } = preparar();
    const larga = 'A'.repeat(60);
    config.actualizarParametros({ catalogosPersonalizados: {
      'tipos-equipo': [{ codigo: larga, etiqueta: 'Largo', activo: true }],
      'tipos-cebo': [{ codigo: 'GRANULADO', etiqueta: 'Granulado', activo: true }],
    } });
    await expect(uc.editar('tipos-equipo', larga, { etiqueta: 'Nombre largo' }, actor)).resolves.toMatchObject({ etiqueta: 'Nombre largo' });
    await expect(uc.editar('tipos-cebo', 'GRANULADO', { activo: false }, actor)).resolves.toMatchObject({ activo: false });
    expect(Object.keys(await uc.listar())).toEqual(['tipos-equipo', 'tipos-cebo']);
  });

  it('protege los catálogos de una actualización genérica de parámetros', async () => {
    const { uc, actualizarConfiguracion } = preparar();
    const dron = await uc.agregar('tipos-equipo', { codigo: 'DRON', etiqueta: 'Dron' }, actor);
    const guardada = await actualizarConfiguracion.execute({
      ...actor,
      parametros: { catalogosPersonalizados: {}, empresa: { telefono: '012345678' } },
    });
    expect(guardada.parametros).toMatchObject({
      catalogosPersonalizados: { 'tipos-equipo': [dron] },
      empresa: { razonSocial: 'Empresa', telefono: '012345678' },
    });
  });
});
