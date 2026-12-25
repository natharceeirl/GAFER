import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ConfiguracionFormulario } from '@gafer/contracts';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, type SqliteDatabasePort } from '../../../shared/db/sqlite';
import { ErrorDeConexion } from '../../../shared/api/api-client';
import { ConfiguracionFormularioCacheRepository, refrescarConfiguracionFormulario } from './configuracion-formulario';

const CONFIG: ConfiguracionFormulario = {
  etiquetas: [{ id: 'tipos-cebo', titulo: 'Tipos de cebo', opciones: [{ codigo: 'PELLETS', etiqueta: 'Pellet granulado' }] }],
  camposPersonalizados: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      tipoServicio: null,
      bloque: 'DIAGNOSTICO',
      etiqueta: 'Temperatura de cámara',
      tipo: 'NUMERO',
      requerido: true,
      opciones: [],
      orden: 0,
      activo: true,
    },
  ],
};

describe('ConfiguracionFormularioCacheRepository', () => {
  let db: SqliteDatabasePort;
  let repo: ConfiguracionFormularioCacheRepository;
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    db = await inicializarBaseDeDatos();
    repo = new ConfiguracionFormularioCacheRepository(db);
  });
  afterEach(async () => cerrarBaseDeDatos());

  it('sin descarga devuelve null; guarda y lee la copia completa', async () => {
    expect(await repo.obtener()).toBeNull();
    await repo.guardar(CONFIG);
    expect(await repo.obtener()).toEqual(CONFIG);
  });

  it('una copia que no cumple el contrato se ignora', async () => {
    await db.runAsync("INSERT INTO sedes_cache (clave, payload_json, actualizado_en) VALUES ('configuracion-formulario', '{\"x\":1}', 'ahora');");
    expect(await repo.obtener()).toBeNull();
  });
});

describe('refrescarConfiguracionFormulario', () => {
  it('descarga con el token y guarda', async () => {
    const api = { obtenerConfiguracionFormulario: vi.fn(async () => CONFIG) };
    const repo = { guardar: vi.fn(async () => undefined) };
    expect(await refrescarConfiguracionFormulario({ api, repo, token: 'tok' })).toBe(true);
    expect(api.obtenerConfiguracionFormulario).toHaveBeenCalledWith('tok');
    expect(repo.guardar).toHaveBeenCalledWith(CONFIG);
  });

  it('un servidor anterior (null), sin señal o sin el método conserva la copia', async () => {
    const repo = { guardar: vi.fn() };
    expect(await refrescarConfiguracionFormulario({ api: { obtenerConfiguracionFormulario: vi.fn(async () => null) }, repo })).toBe(false);
    expect(
      await refrescarConfiguracionFormulario({ api: { obtenerConfiguracionFormulario: vi.fn(async () => Promise.reject(new ErrorDeConexion('x'))) }, repo }),
    ).toBe(false);
    expect(await refrescarConfiguracionFormulario({ api: {}, repo })).toBe(false);
    expect(repo.guardar).not.toHaveBeenCalled();
  });
});
