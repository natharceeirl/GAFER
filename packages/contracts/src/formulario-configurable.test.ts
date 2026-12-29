import { describe, expect, it } from 'vitest';
import {
  CATALOGOS_TEXTO_DEFECTO,
  CATALOGOS_TEXTO_LEGADO,
  DISTRITOS_AREQUIPA,
  CampoPersonalizadoActualizacionSchema,
  CampoPersonalizadoRegistroSchema,
  CampoPersonalizadoSchema,
  CatalogoEtiquetasActualizacionSchema,
  CatalogoEtiquetasSchema,
  ETIQUETAS_CODIFICADAS_DEFECTO,
  ValorCampoPersonalizadoSchema,
  VinculosCatalogoActualizacionSchema,
  accionesParaServicio,
  camposAplicables,
  etiquetaCodificada,
  faltaValorCampo,
  hallazgosParaServicio,
  textoValorCampo,
  esCatalogoTextoLegado,
} from './formulario-configurable';
import { CatalogoTextoSchema } from './catalogos';
import { InspeccionRegistradaSchema } from './inspeccion';
import { PayloadEstacionSyncSchema } from './sync.v1';
import { ItemEstacionPlanillaSchema } from './drt';
import { esperarFallaEn } from './pruebas';

const id = '11111111-1111-4111-8111-111111111111';

describe('Catálogos de texto del formulario (§4, §13)', () => {
  it('los seis catálogos anteriores siguen siendo los únicos que entiende una app instalada', () => {
    expect(CATALOGOS_TEXTO_LEGADO).toEqual([
      'hallazgos',
      'acciones-correctivas',
      'observaciones',
      'recomendaciones',
      'giros',
      'motivos-modificacion',
    ]);
    expect(esCatalogoTextoLegado('hallazgos')).toBe(true);
    expect(esCatalogoTextoLegado('metodos-aplicacion')).toBe(false);
  });

  it('los distritos son los 29 de la provincia de Arequipa y la app instalada no los recibe', () => {
    expect(new Set(DISTRITOS_AREQUIPA).size).toBe(29);
    expect(DISTRITOS_AREQUIPA).toEqual(expect.arrayContaining(['Arequipa', 'Cerro Colorado', 'José Luis Bustamante y Rivero', 'Yura']));
    expect(esCatalogoTextoLegado('distritos')).toBe(false);
    expect(CatalogoTextoSchema.safeParse({ id: 'distritos', titulo: 'Distritos', items: [...DISTRITOS_AREQUIPA] }).success).toBe(true);
  });

  it('los catálogos nuevos parten con los valores que la app traía escritos', () => {
    expect(CATALOGOS_TEXTO_DEFECTO['metodos-aplicacion']).toEqual([
      'Aspersión',
      'Nebulización',
      'Atomizado',
      'Pulverización',
      'Termonebulización',
      'Cebado',
      'Fumigación',
      'Gel',
      'Espolvoreo',
      'Vaporización',
      'Aspiración',
      'Lavado y cepillado',
      'Desinfección por cloración',
      'Extracción y limpieza manual',
      'Succión / bombeo',
      'Lavado y desengrase',
    ]);
    expect(CATALOGOS_TEXTO_DEFECTO['estados-generales']).toEqual(['Bueno', 'Regular', 'Deficiente']);
    expect(CATALOGOS_TEXTO_DEFECTO['niveles-infestacion']).toEqual(['Nulo', 'Bajo', 'Moderado', 'Alto']);
    expect(CATALOGOS_TEXTO_DEFECTO['causas-malas-condiciones']).toEqual(['Agua', 'Polvo', 'Calor']);
    expect(CATALOGOS_TEXTO_DEFECTO['tipos-infestacion'].length).toBeGreaterThan(0);
  });

  it('un catálogo admite vínculos por item y los nuevos identificadores', () => {
    const r = CatalogoTextoSchema.safeParse({
      id: 'hallazgos',
      titulo: 'Tipos de hallazgo',
      items: ['Excretas frescas'],
      vinculos: { 'Excretas frescas': { servicios: ['DRT'] } },
    });
    expect(r.success).toBe(true);
    expect(CatalogoTextoSchema.safeParse({ id: 'tipos-infestacion', titulo: 'Tipos', items: [] }).success).toBe(true);
  });

  it('los vínculos solo aceptan tipos de servicio válidos', () => {
    esperarFallaEn(VinculosCatalogoActualizacionSchema, { vinculos: { A: { servicios: ['XXX'] } } }, 'vinculos.A.servicios.0');
    expect(VinculosCatalogoActualizacionSchema.safeParse({ vinculos: { A: { servicios: ['DRT'], hallazgos: ['B'] } } }).success).toBe(true);
  });
});

describe('Hallazgos y acciones filtrados (§4.13, §7.7)', () => {
  const hallazgos = {
    id: 'hallazgos' as const,
    titulo: 'Tipos de hallazgo',
    items: ['Roedores vivos', 'Cucarachas', 'Fisuras'],
    vinculos: { 'Roedores vivos': { servicios: ['DRT' as const] }, Cucarachas: { servicios: ['DSS' as const] } },
  };
  const acciones = {
    id: 'acciones-correctivas' as const,
    titulo: 'Acciones correctivas',
    items: ['Refuerzo de cebado', 'Aplicación de gel', 'Sellado'],
    vinculos: {
      'Refuerzo de cebado': { servicios: ['DRT' as const], hallazgos: ['Roedores vivos'] },
      'Aplicación de gel': { hallazgos: ['Cucarachas'] },
    },
  };

  it('ofrece los hallazgos del servicio y los que no tienen vínculo', () => {
    expect(hallazgosParaServicio(hallazgos, 'DRT')).toEqual(['Roedores vivos', 'Fisuras']);
    expect(hallazgosParaServicio(hallazgos, 'DSS')).toEqual(['Cucarachas', 'Fisuras']);
  });

  it('sin vínculos ofrece todos', () => {
    expect(hallazgosParaServicio({ ...hallazgos, vinculos: undefined }, 'LAM')).toEqual(hallazgos.items);
  });

  it('las acciones se filtran por servicio y, si hay hallazgos marcados, por hallazgo', () => {
    expect(accionesParaServicio(acciones, 'DRT', [])).toEqual(['Refuerzo de cebado', 'Aplicación de gel', 'Sellado']);
    expect(accionesParaServicio(acciones, 'DSS', [])).toEqual(['Aplicación de gel', 'Sellado']);
    expect(accionesParaServicio(acciones, 'DRT', ['Roedores vivos'])).toEqual(['Refuerzo de cebado', 'Sellado']);
    expect(accionesParaServicio(acciones, 'DSS', ['Cucarachas'])).toEqual(['Aplicación de gel', 'Sellado']);
  });
});

describe('Etiquetas editables de códigos fijos', () => {
  it('parte con las etiquetas que mostraban la web y los documentos', () => {
    expect(ETIQUETAS_CODIFICADAS_DEFECTO['tipos-cebo'].opciones).toContainEqual({ codigo: 'BLOQUE_5G', etiqueta: 'Bloque de 5 g' });
    expect(ETIQUETAS_CODIFICADAS_DEFECTO['tipos-equipo'].opciones.map((o) => o.codigo)).toEqual([
      'FUMIGACION',
      'NEBULIZACION',
      'ASPERSION',
      'LIMPIEZA',
      'MEDICION',
      'PROTECCION',
      'OTRO',
    ]);
    expect(ETIQUETAS_CODIFICADAS_DEFECTO['presentaciones-insumo'].opciones).toContainEqual({ codigo: 'LIQUIDO', etiqueta: 'Líquido' });
  });

  it('resuelve la etiqueta vigente, con respaldo en la de fábrica y en el código', () => {
    const catalogos = [{ id: 'tipos-cebo' as const, titulo: 'Tipos de cebo', opciones: [{ codigo: 'PELLETS', etiqueta: 'Pellet granulado' }] }];
    expect(etiquetaCodificada(catalogos, 'tipos-cebo', 'PELLETS')).toBe('Pellet granulado');
    expect(etiquetaCodificada(catalogos, 'tipos-cebo', 'PASTA')).toBe('Pasta');
    expect(etiquetaCodificada(null, 'tipos-cebo', 'DESCONOCIDO')).toBe('DESCONOCIDO');
  });

  it('valida el catálogo y su actualización', () => {
    expect(CatalogoEtiquetasSchema.safeParse(ETIQUETAS_CODIFICADAS_DEFECTO['tipos-cebo']).success).toBe(true);
    esperarFallaEn(CatalogoEtiquetasActualizacionSchema, { opciones: [{ codigo: 'PASTA', etiqueta: ' ' }] }, 'opciones.0.etiqueta');
  });
});

describe('Campos personalizados por bloque (§4.5)', () => {
  const campo = {
    id,
    tipoServicio: 'DSS',
    bloque: 'DIAGNOSTICO',
    etiqueta: 'Temperatura de la cámara',
    tipo: 'NUMERO',
    requerido: true,
    opciones: [],
    orden: 1,
    activo: true,
  };

  it('acepta una definición válida y una para todos los servicios', () => {
    expect(CampoPersonalizadoSchema.safeParse(campo).success).toBe(true);
    expect(CampoPersonalizadoSchema.safeParse({ ...campo, tipoServicio: null }).success).toBe(true);
  });

  it('una lista exige al menos una opción', () => {
    const { id: _i, activo: _a, ...registro } = campo;
    esperarFallaEn(CampoPersonalizadoRegistroSchema, { ...registro, tipo: 'LISTA', opciones: [] }, 'opciones');
    expect(CampoPersonalizadoRegistroSchema.safeParse({ ...registro, tipo: 'LISTA', opciones: ['A'] }).success).toBe(true);
  });

  it('la actualización admite cualquier subconjunto', () => {
    expect(CampoPersonalizadoActualizacionSchema.safeParse({ activo: false }).success).toBe(true);
    esperarFallaEn(CampoPersonalizadoActualizacionSchema, { etiqueta: '' }, 'etiqueta');
  });

  it('aplica los activos del servicio y los de todos, en orden', () => {
    const lista = [
      { ...campo, id: '1', orden: 2 },
      { ...campo, id: '2', tipoServicio: null, orden: 1 },
      { ...campo, id: '3', tipoServicio: 'DRT' },
      { ...campo, id: '4', activo: false },
    ] as never[];
    expect(camposAplicables(lista, 'DSS').map((c: { id: string }) => c.id)).toEqual(['2', '1']);
  });

  it('el valor guardado lleva la etiqueta congelada', () => {
    const valor = { campoId: id, bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura', tipo: 'NUMERO', requerido: true, valor: 4 };
    expect(ValorCampoPersonalizadoSchema.safeParse(valor).success).toBe(true);
  });

  it('detecta los requeridos sin responder', () => {
    expect(faltaValorCampo({ requerido: true, tipo: 'TEXTO', valor: ' ' })).toBe(true);
    expect(faltaValorCampo({ requerido: true, tipo: 'SI_NO', valor: false })).toBe(false);
    expect(faltaValorCampo({ requerido: true, tipo: 'NUMERO', valor: null })).toBe(true);
    expect(faltaValorCampo({ requerido: false, tipo: 'TEXTO', valor: null })).toBe(false);
  });

  it('muestra el valor como texto', () => {
    expect(textoValorCampo(true)).toBe('Sí');
    expect(textoValorCampo(false)).toBe('No');
    expect(textoValorCampo(4.5)).toBe('4.5');
    expect(textoValorCampo(null)).toBe('');
  });
});

describe('Causa de las malas condiciones de una estación (§5.1)', () => {
  it('se acepta en la inspección, en la planilla y en el sync', () => {
    expect(
      InspeccionRegistradaSchema.safeParse({ fecha: '2026-12-01', huboConsumo: false, estadoFisico: 'MALAS_CONDICIONES', causaEstadoFisico: 'Agua' })
        .success,
    ).toBe(true);
    expect(ItemEstacionPlanillaSchema.shape.causaEstadoFisico).toBeDefined();
    expect(PayloadEstacionSyncSchema.safeParse({ numeroEstacion: 1, estadoFisico: 'MALAS_CONDICIONES', causaEstadoFisico: 'Polvo' }).success).toBe(true);
  });
});
