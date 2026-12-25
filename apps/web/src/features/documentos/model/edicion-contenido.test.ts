import { describe, expect, it } from 'vitest';
import type { ContenidoEditableInforme } from '@gafer/contracts';
import { cambiosDelFormulario, etiquetaCampo, formularioDesde, opcionesConActual, textoValor, validarFormulario } from './edicion-contenido';

const INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';
const EQUIPO = '8b3f9c74-5c6d-4e3f-9a41-2c3d4e5f6071';
const PERSONA = '9c4a0d85-6d7e-4f4a-8b52-3d4e5f607182';

const valores: ContenidoEditableInforme = {
  areas: 'Almacén',
  metodos: ['Aspersión'],
  condicionesAmbientales: { temperatura: '22', humedad: null, viento: null },
  diagnostico: { estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo', hallazgos: ['Excretas frescas'], detalle: null },
  accionesCorrectivas: [],
  observaciones: ['Acceso restringido'],
  recomendaciones: [],
  insumos: [{ insumoId: INSUMO, nombre: 'Cipermetrina', lote: 'L-1', vencimiento: '2027-01-31', cantidad: 1.5, unidad: 'L', concentracion: '25 %', dosis: '5 ml/L', zonas: 'Almacén' }],
  equipos: [{ equipoId: EQUIPO, nombre: 'Mochila (EQ-1)' }],
  personal: [{ personalId: null, nombre: 'María Paredes', cargo: 'Técnica' }],
};

describe('Formulario de corrección del contenido', () => {
  it('corrige el tipo de infestación dentro del diagnóstico (§4.12)', () => {
    const f = formularioDesde({ ...valores, diagnostico: { ...valores.diagnostico, tipoInfestacion: 'Roedores' } });
    expect(f.tipoInfestacion).toBe('Roedores');
    f.tipoInfestacion = '';
    expect(cambiosDelFormulario(f, { ...valores, diagnostico: { ...valores.diagnostico, tipoInfestacion: 'Roedores' } }).diagnostico).toEqual({
      estadoGeneral: 'Bueno',
      nivelInfestacion: 'Bajo',
      tipoInfestacion: null,
      hallazgos: ['Excretas frescas'],
      detalle: null,
    });
  });

  it('las opciones vienen del catálogo vigente y conservan el valor registrado (§13)', () => {
    expect(opcionesConActual(['Nulo', 'Severo'], 'Bajo', ['Nulo'])).toEqual(['Nulo', 'Severo', 'Bajo']);
    expect(opcionesConActual(undefined, '', ['Nulo', 'Bajo'])).toEqual(['Nulo', 'Bajo']);
    expect(opcionesConActual(['Nulo'], 'Nulo', [])).toEqual(['Nulo']);
  });

  it('sin cambios no envía ninguna sección', () => {
    expect(cambiosDelFormulario(formularioDesde(valores), valores)).toEqual({});
  });

  it('envía solo las secciones cambiadas, con listas de una línea por elemento', () => {
    const f = formularioDesde(valores);
    f.observaciones = 'Humedad elevada\n\n  Revisar drenaje  ';
    f.insumos[0].lote = 'L-2';
    f.temperatura = '';
    expect(cambiosDelFormulario(f, valores)).toEqual({
      condicionesAmbientales: { temperatura: null, humedad: null, viento: null },
      observaciones: ['Humedad elevada', 'Revisar drenaje'],
      insumos: [{ insumoId: INSUMO, lote: 'L-2', vencimiento: '2027-01-31', cantidad: 1.5, concentracion: '25 %', dosis: '5 ml/L', zonas: 'Almacén' }],
    });
  });

  it('el personal ya registrado se referencia por su posición y el nuevo por su id', () => {
    const f = formularioDesde(valores);
    f.personal.push({ personalId: PERSONA, nombre: 'Luis Soto', cargo: 'SUPERVISOR' });
    expect(cambiosDelFormulario(f, valores).personal).toEqual([{ actual: 0 }, { personalId: PERSONA }]);
    f.equipos = [];
    expect(cambiosDelFormulario(f, valores).equipos).toEqual([]);
  });

  it('valida con las reglas del formulario de campo y nombra cada campo', () => {
    const f = formularioDesde(valores);
    f.temperatura = '75';
    f.insumos[0].cantidad = '0';
    f.insumos[0].zonas = '';
    f.personal = [];
    expect(validarFormulario(cambiosDelFormulario(f, valores))).toEqual({
      'condicionesAmbientales.temperatura': 'La temperatura debe estar entre -20 y 60 °C',
      'insumos.0.cantidad': 'Ingrese una cantidad mayor a 0',
      'insumos.0.zonas': 'No puede quedar vacío',
      personal: 'Debe quedar al menos un integrante del personal',
    });
    expect(validarFormulario(cambiosDelFormulario(formularioDesde(valores), valores))).toEqual({});
  });

  it('describe cada corrección registrada en palabras', () => {
    expect(etiquetaCampo('insumos[0].lote')).toBe('Insumo 1: lote');
    expect(etiquetaCampo('insumos[1]')).toBe('Insumo 2');
    expect(etiquetaCampo('diagnostico.nivelInfestacion')).toBe('Nivel de infestación');
    expect(textoValor(null)).toBe('Sin dato');
    expect(textoValor(['A', 'B'])).toBe('A, B');
    expect(textoValor([{ nombre: 'Mochila (EQ-1)' }])).toBe('Mochila (EQ-1)');
    expect(textoValor({ nombre: 'Cipermetrina', lote: 'L-1' })).toBe('Cipermetrina, lote L-1');
    expect(textoValor(2)).toBe('2');
  });
});
