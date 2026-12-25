import {
  aplicarCorrecciones,
  construirCorrecciones,
  contenidoEditable,
  diferencias,
  exigirCorreccionPermitida,
  CorreccionNoPermitidaError,
  ReferenciaCatalogoInvalidaError,
  type BaseContenidoInforme,
  type CatalogoCorreccion,
} from './correccion-contenido';
import { insumosDesdeSnapshot, personalDesdeInspeccion } from './contenido-pdf-inspeccion';

const INSUMO_A = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';
const INSUMO_B = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e60';
const EQUIPO_A = '8b3f9c74-5c6d-4e3f-9a41-2c3d4e5f6071';
const EQUIPO_B = '8b3f9c74-5c6d-4e3f-9a41-2c3d4e5f6072';
const PERSONA = '9c4a0d85-6d7e-4f4a-8b52-3d4e5f607182';

function base(): BaseContenidoInforme {
  return {
    snapshot: {
      insumos: [{
        insumoId: INSUMO_A, nombreHistorico: 'Cipermetrina 25', principioActivo: 'Cipermetrina', registroDigesa: 'D-1',
        concentracion: '25 %', presentacion: 'Líquido', categoriaToxicologica: 'II', antidoto: null, periodoReingreso: '4 h',
        fichaTecnicaKey: 'insumos/a/ficha.pdf', hojaMsdsKey: null, resolucionKey: null,
        dosisAplicada: '5 ml/L', lote: 'L-1', vencimiento: '2027-01-31', cantidadUtilizada: 1.5, unidad: 'L', zonas: 'Almacén',
      }],
      equipos: [{ equipoId: EQUIPO_A, nombre: 'Mochila', codigoInterno: 'EQ-1' }],
      personal: [{ nombreCompleto: 'María Paredes', cargo: 'Técnica', dni: '12345678', origen: 'CAMPO' }],
    },
    registro: {
      origen: 'CAMPO',
      metodos: ['Aspersión'],
      condiciones: { temperatura: '22', humedad: '70', viento: null },
      diagnostico: { estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo', hallazgos: ['Excretas frescas'], detalle: null },
      acciones: [],
      areaTratadaM2: null,
      controlRoedores: null,
      conformidad: { nombre: 'Ana Ruiz', cargo: 'Jefa', responsableNoDisponible: false, motivo: null },
      areas: 'Almacén',
      certificado: { numero: null, vencimiento: null },
    },
    observaciones: { observaciones: ['Acceso restringido'], recomendaciones: [] },
    tecnicos: [],
  };
}

const catalogo: CatalogoCorreccion = {
  insumos: [{
    id: INSUMO_B, nombre: 'Deltametrina 5', unidad: 'kg', concentracion: '5 %',
    congelado: { insumoId: INSUMO_B, nombreHistorico: 'Deltametrina 5', principioActivo: 'Deltametrina', registroDigesa: 'D-2', concentracion: '5 %', unidadMedida: 'kg', fichaTecnicaKey: 'insumos/b/ficha.pdf' },
  }],
  equipos: [{ id: EQUIPO_B, nombre: 'Nebulizadora (EQ-2)', congelado: { equipoId: EQUIPO_B, nombre: 'Nebulizadora', codigoInterno: 'EQ-2' } }],
  personal: [{ id: PERSONA, nombre: 'Luis Soto', cargo: 'SUPERVISOR', congelado: { personalId: PERSONA, nombreCompleto: 'Luis Soto', cargo: 'SUPERVISOR', dni: '87654321' } }],
};

const insumoCorregido = { insumoId: INSUMO_A, lote: 'L-9', vencimiento: '2027-06-30', cantidad: 2, concentracion: '25 %', dosis: '5 ml/L', zonas: 'Almacén' };

describe('Corrección del contenido del informe (dominio)', () => {
  it('permite corregir solo al Administrador y al Supervisor, solo informes y solo antes de aprobar', () => {
    const doc = { tipo: 'INFORME' as const, estado: 'ENVIADO_A_REVISION' as const, inspeccionId: 'i-1' };
    expect(() => exigirCorreccionPermitida(doc, 'SUPERVISOR')).not.toThrow();
    expect(() => exigirCorreccionPermitida({ ...doc, estado: 'OBSERVADO' }, 'ADMINISTRADOR')).not.toThrow();
    expect(() => exigirCorreccionPermitida({ ...doc, estado: 'CERRADO' }, 'ADMINISTRADOR')).not.toThrow();
    expect(() => exigirCorreccionPermitida(doc, 'TECNICO_OPERADOR')).toThrow(/Administrador o el Supervisor/);
    for (const estado of ['APROBADO', 'ENVIADO', 'ANULADO', 'BORRADOR'] as const) {
      expect(() => exigirCorreccionPermitida({ ...doc, estado }, 'ADMINISTRADOR')).toThrow(CorreccionNoPermitidaError);
    }
    expect(() => exigirCorreccionPermitida({ ...doc, tipo: 'REPORTE' }, 'SUPERVISOR')).toThrow(CorreccionNoPermitidaError);
  });

  it('sin correcciones el contenido es el registrado en campo', () => {
    expect(aplicarCorrecciones(base(), {})).toEqual(base());
  });

  it('aplica cada sección corregida sobre lo registrado sin tocar lo demás', () => {
    const corregido = aplicarCorrecciones(base(), {
      areas: 'Cocina',
      diagnostico: { estadoGeneral: 'Regular', nivelInfestacion: 'Alto', hallazgos: [], detalle: 'Nidos en la cocina' },
      observaciones: ['Humedad elevada'],
    });
    expect(corregido.registro).toMatchObject({
      areas: 'Cocina', metodos: ['Aspersión'], conformidad: { nombre: 'Ana Ruiz' },
      diagnostico: { estadoGeneral: 'Regular', nivelInfestacion: 'Alto', detalle: 'Nidos en la cocina' },
    });
    expect(corregido.observaciones).toEqual({ observaciones: ['Humedad elevada'], recomendaciones: [] });
    expect(corregido.snapshot).toEqual(base().snapshot);
    expect(aplicarCorrecciones(base(), { areas: null }).registro).not.toHaveProperty('areas');
  });

  it('crea un registro de campo vacío si la inspección no tenía uno y se corrige una sección suya', () => {
    const sinRegistro = { ...base(), registro: null };
    expect(aplicarCorrecciones(sinRegistro, { metodos: ['Nebulización'] }).registro).toMatchObject({
      origen: 'CAMPO', metodos: ['Nebulización'], conformidad: { nombre: null, responsableNoDisponible: false },
    });
    expect(aplicarCorrecciones(sinRegistro, { observaciones: ['x'] }).registro).toBeNull();
  });

  it('expone los valores editables con los ids del catálogo y el personal congelado', () => {
    const vista = contenidoEditable(base());
    expect(vista.insumos).toEqual([{
      insumoId: INSUMO_A, nombre: 'Cipermetrina 25', lote: 'L-1', vencimiento: '2027-01-31', cantidad: 1.5, unidad: 'L',
      concentracion: '25 %', dosis: '5 ml/L', zonas: 'Almacén',
    }]);
    expect(vista.equipos).toEqual([{ equipoId: EQUIPO_A, nombre: 'Mochila (EQ-1)' }]);
    expect(vista.personal).toEqual([{ personalId: null, nombre: 'María Paredes', cargo: 'Técnica' }]);
    expect(vista.condicionesAmbientales).toEqual({ temperatura: '22', humedad: '70', viento: null });
    expect(JSON.stringify(vista)).not.toContain('12345678');
  });

  it('corrige lote, vencimiento y cantidad conservando los datos congelados del producto', () => {
    const nuevas = construirCorrecciones(base(), {}, { insumos: [insumoCorregido] }, catalogo, new Date('2026-12-24T15:00:00Z'));
    const corregido = aplicarCorrecciones(base(), nuevas);
    const [insumo] = corregido.snapshot.insumos as Array<Record<string, unknown>>;
    expect(insumo).toMatchObject({
      insumoId: INSUMO_A, nombreHistorico: 'Cipermetrina 25', registroDigesa: 'D-1', fichaTecnicaKey: 'insumos/a/ficha.pdf',
      lote: 'L-9', vencimiento: '2027-06-30', cantidadUtilizada: 2, unidad: 'L', zonas: 'Almacén',
    });
    expect(insumosDesdeSnapshot(corregido.snapshot)[0]).toMatchObject({ lote: 'L-9', cantidad: '2 L' });
  });

  it('congela del catálogo el insumo, equipo o integrante nuevo; rechaza lo que no está autorizado ni registrado', () => {
    const fecha = new Date('2026-12-24T15:00:00Z');
    const nuevas = construirCorrecciones(base(), {}, {
      insumos: [insumoCorregido, { ...insumoCorregido, insumoId: INSUMO_B, concentracion: null }],
      equipos: [{ equipoId: EQUIPO_A }, { equipoId: EQUIPO_B }],
      personal: [{ actual: 0 }, { personalId: PERSONA }],
    }, catalogo, fecha);
    const corregido = aplicarCorrecciones(base(), nuevas);
    expect((corregido.snapshot.insumos as unknown[])[1]).toMatchObject({
      insumoId: INSUMO_B, nombreHistorico: 'Deltametrina 5', unidad: 'kg', lote: 'L-9', concentracion: null,
      congeladoEn: fecha.toISOString(),
    });
    expect(contenidoEditable(corregido).equipos.map((e) => e.nombre)).toEqual(['Mochila (EQ-1)', 'Nebulizadora (EQ-2)']);
    expect(personalDesdeInspeccion(corregido.snapshot, [])).toMatchObject([
      { nombre: 'María Paredes', cargo: 'Técnica', dni: '12345678' }, { nombre: 'Luis Soto', cargo: 'SUPERVISOR' },
    ]);
    const otro = '00000000-0000-4000-8000-000000000000';
    expect(() => construirCorrecciones(base(), {}, { insumos: [{ ...insumoCorregido, insumoId: otro }] }, catalogo, fecha))
      .toThrow(ReferenciaCatalogoInvalidaError);
    expect(() => construirCorrecciones(base(), {}, { equipos: [{ equipoId: otro }] }, catalogo, fecha)).toThrow(ReferenciaCatalogoInvalidaError);
    expect(() => construirCorrecciones(base(), {}, { personal: [{ personalId: otro }] }, catalogo, fecha)).toThrow(ReferenciaCatalogoInvalidaError);
    expect(() => construirCorrecciones(base(), {}, { personal: [{ actual: 3 }] }, catalogo, fecha)).toThrow(ReferenciaCatalogoInvalidaError);
  });

  it('guarda solo las secciones que difieren de lo registrado: volver al valor original la descarta', () => {
    const fecha = new Date();
    const primera = construirCorrecciones(base(), {}, { areas: 'Cocina', observaciones: ['Acceso restringido'] }, catalogo, fecha);
    expect(primera).toEqual({ areas: 'Cocina' });
    expect(construirCorrecciones(base(), primera, { areas: 'Almacén' }, catalogo, fecha)).toEqual({});
  });

  it('lista cada campo cambiado con su valor anterior, el nuevo y el original del técnico', () => {
    const fecha = new Date();
    const original = contenidoEditable(base());
    const primera = construirCorrecciones(base(), {}, { insumos: [insumoCorregido] }, catalogo, fecha);
    const antes = contenidoEditable(aplicarCorrecciones(base(), primera));
    const segunda = construirCorrecciones(base(), primera, {
      insumos: [{ ...insumoCorregido, lote: 'L-10' }],
      condicionesAmbientales: { temperatura: '25', humedad: '70', viento: null },
      metodos: ['Aspersión', 'Nebulización'],
    }, catalogo, fecha);
    const despues = contenidoEditable(aplicarCorrecciones(base(), segunda));
    expect(diferencias(antes, despues, original)).toEqual([
      { campo: 'metodos', anterior: ['Aspersión'], nuevo: ['Aspersión', 'Nebulización'], original: ['Aspersión'] },
      { campo: 'condicionesAmbientales.temperatura', anterior: '22', nuevo: '25', original: '22' },
      { campo: 'insumos[0].lote', anterior: 'L-9', nuevo: 'L-10', original: 'L-1' },
    ]);
  });

  it('un insumo que cambia de producto, se agrega o se quita se registra completo', () => {
    const fecha = new Date();
    const original = contenidoEditable(base());
    const nuevas = construirCorrecciones(base(), {}, {
      insumos: [{ ...insumoCorregido, insumoId: INSUMO_B, lote: 'L-1', vencimiento: '2027-01-31', cantidad: 1.5 }],
    }, catalogo, fecha);
    const despues = contenidoEditable(aplicarCorrecciones(base(), nuevas));
    const [cambio] = diferencias(original, despues, original);
    expect(cambio).toMatchObject({ campo: 'insumos[0]', anterior: { insumoId: INSUMO_A, nombre: 'Cipermetrina 25' }, nuevo: { insumoId: INSUMO_B } });
    const sinInsumos = contenidoEditable(aplicarCorrecciones(base(), construirCorrecciones(base(), {}, { insumos: [] }, catalogo, fecha)));
    expect(diferencias(original, sinInsumos, original)).toEqual([
      { campo: 'insumos[0]', anterior: original.insumos[0], nuevo: null, original: original.insumos[0] },
    ]);
  });
});

describe('Corrección con catálogos editables (§4.12, §13)', () => {
  const textos = {
    'estados-generales': ['Bueno', 'Regular', 'Deficiente', 'Crítico'],
    'niveles-infestacion': ['Nulo', 'Bajo', 'Moderado', 'Alto'],
    'tipos-infestacion': ['Roedores', 'Insectos rastreros'],
    'metodos-aplicacion': ['Aspersión', 'Nebulización'],
  };
  const conTextos: CatalogoCorreccion = { ...catalogo, textos };
  const diagnostico = { estadoGeneral: 'Crítico', nivelInfestacion: 'Bajo', hallazgos: ['Excretas frescas'], detalle: null };

  function conZonas(): BaseContenidoInforme {
    const b = base();
    b.registro!.diagnostico = {
      ...b.registro!.diagnostico,
      tipoInfestacion: 'Roedores',
      hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }],
    };
    return b;
  }

  it('acepta un valor agregado al catálogo y conserva tipo de infestación y zonas si no se tocan', () => {
    const r = construirCorrecciones(conZonas(), {}, { diagnostico }, conTextos, new Date());
    expect(r.diagnostico).toEqual({ ...diagnostico, tipoInfestacion: 'Roedores', hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }] });
  });

  it('corrige el tipo de infestación y quita la zona de un hallazgo que se quitó', () => {
    const r = construirCorrecciones(conZonas(), {}, { diagnostico: { ...diagnostico, hallazgos: [], tipoInfestacion: 'Insectos rastreros' } }, conTextos, new Date());
    expect(r.diagnostico).toEqual({ ...diagnostico, hallazgos: [], tipoInfestacion: 'Insectos rastreros' });
  });

  it('rechaza un valor que no está en el catálogo vigente ni en lo registrado', () => {
    expect(() => construirCorrecciones(base(), {}, { diagnostico: { ...diagnostico, estadoGeneral: 'Inventado' } }, conTextos, new Date())).toThrow(
      ReferenciaCatalogoInvalidaError,
    );
    expect(() => construirCorrecciones(base(), {}, { metodos: ['Fumigación aérea'] }, conTextos, new Date())).toThrow(ReferenciaCatalogoInvalidaError);
    expect(() => construirCorrecciones(base(), {}, { diagnostico: { ...diagnostico, tipoInfestacion: 'Aves' } }, conTextos, new Date())).toThrow(
      ReferenciaCatalogoInvalidaError,
    );
  });

  it('acepta lo ya registrado aunque se haya quitado del catálogo (la historia no cambia)', () => {
    const sinBueno = { ...conTextos, textos: { ...textos, 'estados-generales': ['Regular'], 'metodos-aplicacion': [] } };
    expect(() =>
      construirCorrecciones(base(), {}, { diagnostico: { ...diagnostico, estadoGeneral: 'Bueno' }, metodos: ['Aspersión'] }, sinBueno, new Date()),
    ).not.toThrow();
  });

  it('el tipo de infestación es un campo corregible con su diferencia', () => {
    const antes = contenidoEditable(conZonas());
    expect(antes.diagnostico).toEqual({ estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo', tipoInfestacion: 'Roedores', hallazgos: ['Excretas frescas'], detalle: null });
    const despues = contenidoEditable(aplicarCorrecciones(conZonas(), { diagnostico: { ...conZonas().registro!.diagnostico, tipoInfestacion: null } }));
    expect(diferencias(antes, despues, antes)).toEqual([
      { campo: 'diagnostico.tipoInfestacion', anterior: 'Roedores', nuevo: null, original: 'Roedores' },
    ]);
  });
});
