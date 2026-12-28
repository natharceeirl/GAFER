import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { CatalogoTexto } from '@gafer/contracts';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, type SqliteDatabasePort } from '../../../shared/db/sqlite';
import { ErrorDeConexion, SesionVencidaError } from '../../../shared/api/api-client';
import {
  CatalogosTextoCacheRepository,
  filtrarOpciones,
  opcionesCatalogoCampo,
  opcionesVisibles,
  refrescarCatalogosTexto,
} from './catalogos-texto';
import { CATALOGOS_CAMPO_DEFECTO } from './formulario-campo';

const CATALOGOS: CatalogoTexto[] = [
  { id: 'hallazgos', titulo: 'Hallazgos', items: ['H1', 'H2'] },
  { id: 'acciones-correctivas', titulo: 'Acciones', items: ['A1'] },
  { id: 'observaciones', titulo: 'Observaciones', items: [] },
  { id: 'recomendaciones', titulo: 'Recomendaciones', items: ['R1', 'R2', 'R3'] },
  { id: 'giros', titulo: 'Giros', items: ['G1'] },
];

describe('CatalogosTextoCacheRepository', () => {
  let db: SqliteDatabasePort;
  let repo: CatalogosTextoCacheRepository;
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    db = await inicializarBaseDeDatos();
    repo = new CatalogosTextoCacheRepository(db);
  });
  afterEach(async () => cerrarBaseDeDatos());

  it('sin descarga previa devuelve null', async () => {
    expect(await repo.obtener()).toBeNull();
  });

  it('guarda y lee, y cada descarga reemplaza la copia completa', async () => {
    await repo.guardar(CATALOGOS);
    expect(await repo.obtener()).toEqual(CATALOGOS);
    await repo.guardar([CATALOGOS[0]]);
    expect(await repo.obtener()).toEqual([CATALOGOS[0]]);
  });

  it('una copia que ya no cumple el contrato se ignora', async () => {
    await db.runAsync("INSERT INTO sedes_cache (clave, payload_json, actualizado_en) VALUES ('catalogos-texto', '[{\"id\":\"x\"}]', 'ahora');");
    expect(await repo.obtener()).toBeNull();
    await db.runAsync("UPDATE sedes_cache SET payload_json = 'no es json' WHERE clave = 'catalogos-texto';");
    expect(await repo.obtener()).toBeNull();
  });
});

describe('refrescarCatalogosTexto', () => {
  it('descarga con el token y guarda', async () => {
    const api = { obtenerCatalogosTexto: vi.fn(async () => CATALOGOS) };
    const repo = { guardar: vi.fn(async () => undefined) };
    expect(await refrescarCatalogosTexto({ api, repo, token: 'tok' })).toBe(true);
    expect(api.obtenerCatalogosTexto).toHaveBeenCalledWith('tok');
    expect(repo.guardar).toHaveBeenCalledWith(CATALOGOS);
  });

  it('sin señal, con sesión vencida o con otro error conserva la copia y no lanza', async () => {
    for (const error of [new ErrorDeConexion('x'), new SesionVencidaError(), new Error('boom')]) {
      const repo = { guardar: vi.fn() };
      const api = { obtenerCatalogosTexto: vi.fn(async () => Promise.reject(error)) };
      expect(await refrescarCatalogosTexto({ api, repo })).toBe(false);
      expect(repo.guardar).not.toHaveBeenCalled();
    }
  });

  it('un cliente sin el método (pruebas, versiones viejas) no hace nada', async () => {
    const repo = { guardar: vi.fn() };
    expect(await refrescarCatalogosTexto({ api: {}, repo })).toBe(false);
    expect(repo.guardar).not.toHaveBeenCalled();
  });
});

describe('opcionesCatalogoCampo', () => {
  it('sin descarga usa el catálogo de la app, con los hallazgos filtrados por servicio', () => {
    const drt = opcionesCatalogoCampo(null, 'DRT');
    expect(drt.acciones).toEqual(CATALOGOS_CAMPO_DEFECTO.acciones);
    expect(drt.hallazgos).toContain('Actividad de roedores en área perimetral');
    expect(drt.hallazgos).not.toContain('Presencia de insectos rastreros en trastienda');
    expect(opcionesCatalogoCampo(null, 'DSS').hallazgos).toContain('Presencia de insectos rastreros en trastienda');
  });

  it('con descarga mandan los del servidor para todos los servicios, aunque estén vacíos', () => {
    const o = opcionesCatalogoCampo(CATALOGOS, 'DRT');
    expect(o).toMatchObject({ hallazgos: ['H1', 'H2'], acciones: ['A1'], observaciones: [], recomendaciones: ['R1', 'R2', 'R3'] });
    expect(opcionesCatalogoCampo(CATALOGOS, 'DSS')).toEqual({
      ...o,
      metodos: o.metodos.filter((m) => m !== 'Cebado'),
    });
  });

  it('un catálogo ausente en la descarga cae al de la app', () => {
    const o = opcionesCatalogoCampo([CATALOGOS[0]], 'DSS');
    expect(o.hallazgos).toEqual(['H1', 'H2']);
    expect(o.recomendaciones).toEqual(CATALOGOS_CAMPO_DEFECTO.recomendaciones);
  });
});

describe('opcionesCatalogoCampo: catálogos del formulario (§4, §13)', () => {
  it('sin descarga usa los valores que la app traía escritos y excluye Cebado en DSS', () => {
    const o = opcionesCatalogoCampo(null, 'DSS');
    expect(o.metodos).toEqual([
      'Aspersión',
      'Nebulización',
      'Atomizado',
      'Pulverización',
      'Termonebulización',
      'Fumigación',
      'Gel',
      'Espolvoreo',
      'Vaporización',
      'Aspiración',
    ]);
    expect(opcionesCatalogoCampo(null, 'DRT').metodos).toContain('Cebado');
    expect(o.estadosGenerales).toEqual(['Bueno', 'Regular', 'Deficiente']);
    expect(o.nivelesInfestacion).toEqual(['Nulo', 'Bajo', 'Moderado', 'Alto']);
    expect(o.causasMalasCondiciones).toEqual(['Agua', 'Polvo', 'Calor']);
    expect(o.tiposInfestacion.length).toBeGreaterThan(0);
  });

  it('en DSF incluye Atomizado y excluye métodos propios de plagas salvo vínculo explícito', () => {
    const metodosDsf = opcionesCatalogoCampo(null, 'DSF').metodos;
    expect(metodosDsf).toContain('Atomizado');
    expect(metodosDsf).not.toContain('Cebado');
    expect(metodosDsf).not.toContain('Gel');
    expect(metodosDsf).not.toContain('Espolvoreo');
    expect(metodosDsf).not.toContain('Fumigación');
    expect(metodosDsf).not.toContain('Aspiración');
    expect(metodosDsf).not.toContain('Lavado y cepillado');
  });

  it('en servicios de limpieza (LRA/LTG/LTS/LAM) ofrece métodos de limpieza y excluye los de plagas', () => {
    for (const tipo of ['LRA', 'LTG', 'LTS', 'LAM'] as const) {
      const metodos = opcionesCatalogoCampo(null, tipo).metodos;
      expect(metodos).toContain('Lavado y cepillado');
      expect(metodos).toContain('Extracción y limpieza manual');
      expect(metodos).not.toContain('Cebado');
      expect(metodos).not.toContain('Gel');
      expect(metodos).not.toContain('Termonebulización');
    }
    expect(opcionesCatalogoCampo(null, 'DSS').metodos).not.toContain('Lavado y cepillado');
    expect(opcionesCatalogoCampo(null, 'DRT').metodos).not.toContain('Succión / bombeo');
  });

  it('filtra metodos-aplicacion por vínculos de servicio cuando existen', () => {
    const catalogos: CatalogoTexto[] = [
      ...CATALOGOS,
      {
        id: 'metodos-aplicacion',
        titulo: 'Métodos',
        items: ['Aspersión', 'Cebado', 'Vaporización'],
        vinculos: { Vaporización: { servicios: ['DSS'] }, Cebado: { servicios: ['DRT'] } },
      },
    ];
    expect(opcionesCatalogoCampo(catalogos, 'DSS').metodos).toEqual(['Aspersión', 'Vaporización']);
    expect(opcionesCatalogoCampo(catalogos, 'DRT').metodos).toEqual(['Aspersión', 'Cebado']);
  });

  it('con descarga mandan los editados en Mantenimiento', () => {
    const o = opcionesCatalogoCampo(
      [...CATALOGOS, { id: 'metodos-aplicacion', titulo: 'Métodos', items: ['Aspersión dirigida'] }, { id: 'niveles-infestacion', titulo: 'N', items: ['Severo'] }],
      'DSS',
    );
    expect(o.metodos).toEqual(['Aspersión dirigida']);
    expect(o.nivelesInfestacion).toEqual(['Severo']);
  });

  it('filtra hallazgos por servicio y acciones por servicio y hallazgos marcados (§7.7)', () => {
    const catalogos: CatalogoTexto[] = [
      { id: 'hallazgos', titulo: 'H', items: ['Roedores', 'Cucarachas', 'Fisuras'], vinculos: { Roedores: { servicios: ['DRT'] }, Cucarachas: { servicios: ['DSS'] } } },
      { id: 'acciones-correctivas', titulo: 'A', items: ['Cebado', 'Gel', 'Sellado'], vinculos: { Cebado: { hallazgos: ['Roedores'] }, Gel: { servicios: ['DSS'] } } },
    ];
    expect(opcionesCatalogoCampo(catalogos, 'DRT').hallazgos).toEqual(['Roedores', 'Fisuras']);
    expect(opcionesCatalogoCampo(catalogos, 'DRT').acciones).toEqual(['Cebado', 'Sellado']);
    expect(opcionesCatalogoCampo(catalogos, 'DSS', ['Fisuras']).acciones).toEqual(['Gel', 'Sellado']);
  });
});

describe('opcionesVisibles y filtrarOpciones', () => {
  const diez = Array.from({ length: 10 }, (_, i) => `T${i + 1}`);

  it('muestra las 6 primeras y conserva visibles las marcadas que quedan fuera', () => {
    expect(opcionesVisibles(diez, [])).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6']);
    expect(opcionesVisibles(diez, ['T9', 'Ya no existe'])).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T9', 'Ya no existe']);
  });

  it('busca sin distinguir mayúsculas ni tildes', () => {
    const lista = ['Aplicación focalizada', 'Sellado de grietas', 'Reemplazo de cebo'];
    expect(filtrarOpciones(lista, 'APLICACION')).toEqual(['Aplicación focalizada']);
    expect(filtrarOpciones(lista, '  ')).toEqual(lista);
    expect(filtrarOpciones(lista, 'zzz')).toEqual([]);
  });
});
