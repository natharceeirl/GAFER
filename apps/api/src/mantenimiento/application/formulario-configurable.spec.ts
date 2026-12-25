import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { LISTA_ETIQUETAS_CODIFICADAS_DEFECTO, type CampoPersonalizado } from '@gafer/contracts';
import { CatalogoTexto } from '../domain/catalogo-texto';
import { CatalogoEtiquetasRepository } from '../domain/ports/catalogo-etiquetas.repository';
import { CampoPersonalizadoRepository } from '../domain/ports/campo-personalizado.repository';
import { CatalogoTextoRepository } from '../domain/ports/catalogo-texto.repository';
import { ListarCatalogosTextoUseCase } from './listar-catalogos-texto.usecase';
import { ActualizarVinculosCatalogoTextoUseCase } from './actualizar-vinculos-catalogo-texto.usecase';
import { ActualizarCatalogoEtiquetasUseCase, ListarCatalogosEtiquetasUseCase } from './catalogos-etiquetas.usecases';
import {
  ActualizarCampoPersonalizadoUseCase,
  ListarCamposPersonalizadosUseCase,
  RegistrarCampoPersonalizadoUseCase,
} from './campos-personalizados.usecases';

const auditoria = { registrarEvento: jest.fn().mockResolvedValue(undefined) };
const actor = { actorUsuario: 'admin', actorRol: 'ADMINISTRADOR', actorId: null };

function repoTexto(catalogos: CatalogoTexto[]): jest.Mocked<CatalogoTextoRepository> {
  return {
    listar: jest.fn().mockResolvedValue(catalogos),
    buscarPorId: jest.fn(async (id: string) => catalogos.find((c) => c.id === id) ?? null),
    guardar: jest.fn().mockResolvedValue(undefined),
  };
}

beforeEach(() => auditoria.registrarEvento.mockClear());

describe('CatalogoTexto con vínculos (§7.7)', () => {
  it('quitar un item borra su vínculo', () => {
    const cat = new CatalogoTexto('hallazgos', 'Hallazgos', ['A', 'B'], false, { A: { servicios: ['DRT'] }, B: { servicios: ['DSS'] } });
    cat.actualizarItems(['B']);
    expect(cat.vinculos).toEqual({ B: { servicios: ['DSS'] } });
  });

  it('solo hallazgos y acciones admiten vínculos y solo de items existentes', () => {
    const obs = new CatalogoTexto('observaciones', 'Obs', ['A']);
    expect(() => obs.actualizarVinculos({ A: { servicios: ['DRT'] } })).toThrow('no admite vínculos');
    const acc = new CatalogoTexto('acciones-correctivas', 'Acciones', ['A']);
    expect(() => acc.actualizarVinculos({ Z: { servicios: ['DRT'] } })).toThrow("'Z'");
    acc.actualizarVinculos({ A: { servicios: [], hallazgos: [] } });
    expect(acc.vinculos).toEqual({});
  });
});

describe('ListarCatalogosTextoUseCase', () => {
  const catalogos = [
    new CatalogoTexto('hallazgos', 'Hallazgos', ['A']),
    new CatalogoTexto('metodos-aplicacion', 'Métodos', ['Aspersión']),
  ];

  it('por defecto entrega solo los catálogos que conocen las apps instaladas', async () => {
    const r = await new ListarCatalogosTextoUseCase(repoTexto(catalogos)).execute('TECNICO_OPERADOR');
    expect(r.map((c) => c.id)).toEqual(['hallazgos']);
  });

  it('con todos=true entrega también los del formulario', async () => {
    const r = await new ListarCatalogosTextoUseCase(repoTexto(catalogos)).execute('TECNICO_OPERADOR', { todos: true });
    expect(r.map((c) => c.id)).toEqual(['hallazgos', 'metodos-aplicacion']);
  });
});

describe('ActualizarVinculosCatalogoTextoUseCase', () => {
  it('guarda los vínculos y deja auditoría', async () => {
    const cat = new CatalogoTexto('hallazgos', 'Hallazgos', ['Roedores vivos']);
    const repo = repoTexto([cat]);
    const r = await new ActualizarVinculosCatalogoTextoUseCase(repo, auditoria as never).execute({
      id: 'hallazgos',
      vinculos: { 'Roedores vivos': { servicios: ['DRT'] } },
      ...actor,
    });
    expect(r.vinculos).toEqual({ 'Roedores vivos': { servicios: ['DRT'] } });
    expect(repo.guardar).toHaveBeenCalledWith(cat);
    expect(auditoria.registrarEvento).toHaveBeenCalledWith(expect.objectContaining({ accion: 'ACTUALIZAR_VINCULOS_CATALOGO_TEXTO' }));
  });

  it('rechaza un catálogo que no admite vínculos o inexistente', async () => {
    const repo = repoTexto([new CatalogoTexto('observaciones', 'Obs', ['A'])]);
    const uc = new ActualizarVinculosCatalogoTextoUseCase(repo, auditoria as never);
    await expect(uc.execute({ id: 'observaciones', vinculos: {}, ...actor })).rejects.toBeInstanceOf(BadRequestException);
    await expect(uc.execute({ id: 'nada', vinculos: {}, ...actor })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('Etiquetas de códigos fijos', () => {
  function repoEtiquetas(): jest.Mocked<CatalogoEtiquetasRepository> {
    const datos = structuredClone(LISTA_ETIQUETAS_CODIFICADAS_DEFECTO);
    return {
      listar: jest.fn(async () => structuredClone(datos)),
      guardar: jest.fn(async (c) => {
        const i = datos.findIndex((d) => d.id === c.id);
        datos[i] = c;
      }),
    };
  }

  it('lista los tres catálogos', async () => {
    const r = await new ListarCatalogosEtiquetasUseCase(repoEtiquetas()).execute();
    expect(r.map((c) => c.id)).toEqual(['presentaciones-insumo', 'tipos-equipo', 'tipos-cebo']);
  });

  it('cambia etiquetas y orden de los códigos existentes', async () => {
    const repo = repoEtiquetas();
    const opciones = [...LISTA_ETIQUETAS_CODIFICADAS_DEFECTO[2].opciones].reverse().map((o) =>
      o.codigo === 'PELLETS' ? { ...o, etiqueta: 'Pellet granulado' } : o,
    );
    const r = await new ActualizarCatalogoEtiquetasUseCase(repo, auditoria as never).execute({ id: 'tipos-cebo', opciones, ...actor });
    expect(r.opciones[0].codigo).toBe('OTRO');
    expect(r.opciones.find((o) => o.codigo === 'PELLETS')?.etiqueta).toBe('Pellet granulado');
    expect(auditoria.registrarEvento).toHaveBeenCalledWith(expect.objectContaining({ accion: 'ACTUALIZAR_ETIQUETAS_CATALOGO' }));
  });

  it('no permite agregar, quitar ni repetir códigos', async () => {
    const uc = new ActualizarCatalogoEtiquetasUseCase(repoEtiquetas(), auditoria as never);
    const base = LISTA_ETIQUETAS_CODIFICADAS_DEFECTO[1].opciones;
    await expect(uc.execute({ id: 'tipos-equipo', opciones: [...base, { codigo: 'DRON', etiqueta: 'Dron' }], ...actor })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(uc.execute({ id: 'tipos-equipo', opciones: base.slice(1), ...actor })).rejects.toBeInstanceOf(BadRequestException);
    await expect(uc.execute({ id: 'tipos-equipo', opciones: [...base.slice(1), base[1]], ...actor })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(uc.execute({ id: 'nada' as never, opciones: base, ...actor })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('Campos personalizados (§4.5)', () => {
  function repoCampos(): jest.Mocked<CampoPersonalizadoRepository> {
    const datos: CampoPersonalizado[] = [];
    return {
      listar: jest.fn(async () => [...datos]),
      buscarPorId: jest.fn(async (id: string) => datos.find((d) => d.id === id) ?? null),
      guardar: jest.fn(async (c: CampoPersonalizado) => {
        const i = datos.findIndex((d) => d.id === c.id);
        if (i >= 0) datos[i] = c;
        else datos.push(c);
      }),
    };
  }
  const registro = {
    tipoServicio: 'DSS' as const,
    bloque: 'DIAGNOSTICO' as const,
    etiqueta: 'Temperatura de cámara',
    tipo: 'NUMERO' as const,
    requerido: true,
    opciones: [],
    orden: 1,
  };

  it('solo el Administrador crea y edita campos', async () => {
    const repo = repoCampos();
    const crear = new RegistrarCampoPersonalizadoUseCase(repo, auditoria as never);
    await expect(crear.execute({ datos: registro, ...actor, actorRol: 'SUPERVISOR' })).rejects.toBeInstanceOf(ForbiddenException);
    const campo = await crear.execute({ datos: registro, ...actor });
    expect(campo).toMatchObject({ ...registro, activo: true });
    expect(campo.id).toMatch(/^[0-9a-f-]{36}$/);

    const editar = new ActualizarCampoPersonalizadoUseCase(repo, auditoria as never);
    await expect(editar.execute({ id: campo.id, cambios: { activo: false }, ...actor, actorRol: 'SUPERVISOR' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const editado = await editar.execute({ id: campo.id, cambios: { etiqueta: 'Temperatura', activo: false }, ...actor });
    expect(editado).toMatchObject({ etiqueta: 'Temperatura', activo: false, tipo: 'NUMERO' });
    expect(auditoria.registrarEvento).toHaveBeenCalledTimes(2);
  });

  it('una lista sin opciones no se guarda, tampoco al editar', async () => {
    const repo = repoCampos();
    const crear = new RegistrarCampoPersonalizadoUseCase(repo, auditoria as never);
    const campo = await crear.execute({ datos: registro, ...actor });
    const editar = new ActualizarCampoPersonalizadoUseCase(repo, auditoria as never);
    await expect(editar.execute({ id: campo.id, cambios: { tipo: 'LISTA' }, ...actor })).rejects.toBeInstanceOf(BadRequestException);
    await expect(editar.execute({ id: 'x', cambios: {}, ...actor })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lista todos o solo los activos', async () => {
    const repo = repoCampos();
    const crear = new RegistrarCampoPersonalizadoUseCase(repo, auditoria as never);
    const a = await crear.execute({ datos: { ...registro, orden: 2 }, ...actor });
    await crear.execute({ datos: { ...registro, orden: 1 }, ...actor });
    await new ActualizarCampoPersonalizadoUseCase(repo, auditoria as never).execute({ id: a.id, cambios: { activo: false }, ...actor });
    const listar = new ListarCamposPersonalizadosUseCase(repo);
    expect(await listar.execute({ soloActivos: false })).toHaveLength(2);
    expect(await listar.execute({ soloActivos: true })).toHaveLength(1);
  });
});
