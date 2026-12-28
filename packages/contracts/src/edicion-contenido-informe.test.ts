import { describe, expect, it } from 'vitest';
import { CorreccionContenidoInformeSchema, EdicionContenidoInformeSchema } from './edicion-contenido-informe';

const INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';
const PERSONAL = '7a2e8b63-4b5c-4d2e-8f30-1b2c3d4e5f60';

const insumo = { insumoId: INSUMO, lote: 'L-2', vencimiento: '2027-05-31', cantidad: 2, concentracion: '2.5 %', dosis: '5 ml/L', zonas: 'Almacén' };

describe('Corrección del contenido del informe', () => {
  it('exige la versión leída y acepta solo las secciones que cambian', () => {
    expect(CorreccionContenidoInformeSchema.safeParse({ cambios: {} }).success).toBe(false);
    expect(CorreccionContenidoInformeSchema.safeParse({ version: -1, cambios: {} }).success).toBe(false);
    const parcial = CorreccionContenidoInformeSchema.parse({ version: 0, cambios: { observaciones: ['Revisar drenaje'] } });
    expect(parcial.cambios).toEqual({ observaciones: ['Revisar drenaje'] });
  });

  it('valida las condiciones ambientales con los rangos del formulario de campo', () => {
    const condiciones = (c: object) => CorreccionContenidoInformeSchema.safeParse({
      version: 1, cambios: { condicionesAmbientales: { temperatura: null, humedad: null, viento: null, ...c } },
    });
    expect(condiciones({ temperatura: '22', humedad: '80', viento: '10' }).success).toBe(true);
    expect(condiciones({ temperatura: '61' }).success).toBe(false);
    expect(condiciones({ temperatura: '-21' }).success).toBe(false);
    expect(condiciones({ humedad: '101' }).success).toBe(false);
    expect(condiciones({ viento: '201' }).success).toBe(false);
    expect(condiciones({ temperatura: 'templado' }).success).toBe(false);
  });

  it('acepta una contraseña de confirmación opcional y conserva sus espacios', () => {
    const solicitud = { version: 0, cambios: {} };
    expect(CorreccionContenidoInformeSchema.parse(solicitud)).toEqual(solicitud);
    expect(CorreccionContenidoInformeSchema.parse({ ...solicitud, claveConfirmacion: ' prueba ' }).claveConfirmacion).toBe(' prueba ');
    expect(CorreccionContenidoInformeSchema.safeParse({ ...solicitud, claveConfirmacion: '' }).success).toBe(false);
  });

  it('exige estado general y nivel de infestación; los valores vienen de catálogos editables (§13)', () => {
    const diagnostico = (d: object) => CorreccionContenidoInformeSchema.safeParse({
      version: 0, cambios: { diagnostico: { estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo', hallazgos: [], detalle: null, ...d } },
    });
    expect(diagnostico({}).success).toBe(true);
    expect(diagnostico({ estadoGeneral: null }).success).toBe(false);
    expect(diagnostico({ nivelInfestacion: ' ' }).success).toBe(false);
    // Un valor agregado al catálogo en Mantenimiento se acepta (el servidor comprueba que exista).
    expect(diagnostico({ nivelInfestacion: 'Severo', tipoInfestacion: 'Roedores' }).success).toBe(true);
    expect(diagnostico({ tipoInfestacion: '' }).success).toBe(true);
  });

  it('exige lote, vencimiento válido, cantidad mayor a 0 y zonas en cada insumo', () => {
    const insumos = (i: object) => CorreccionContenidoInformeSchema.safeParse({ version: 0, cambios: { insumos: [{ ...insumo, ...i }] } });
    expect(insumos({}).success).toBe(true);
    expect(insumos({ lote: ' ' }).success).toBe(false);
    expect(insumos({ vencimiento: '2027-02-29' }).success).toBe(false);
    expect(insumos({ cantidad: 0 }).success).toBe(false);
    expect(insumos({ zonas: '' }).success).toBe(false);
    expect(insumos({ insumoId: 'no-es-uuid' }).success).toBe(false);
  });

  it('acepta personal del catálogo o integrantes ya registrados, y al menos uno', () => {
    const personal = (p: unknown[]) => CorreccionContenidoInformeSchema.safeParse({ version: 0, cambios: { personal: p } });
    expect(personal([{ personalId: PERSONAL }, { actual: 0 }]).success).toBe(true);
    expect(personal([]).success).toBe(false);
    expect(personal([{ actual: -1 }]).success).toBe(false);
    expect(personal([{ nombre: 'Libre' }]).success).toBe(false);
  });

  it('describe la edición con su versión, los valores, las opciones y las correcciones registradas', () => {
    const edicion = EdicionContenidoInformeSchema.parse({
      version: 2,
      editable: true,
      motivoNoEditable: null,
      valores: {
        areas: 'Almacén', metodos: ['Aspersión'],
        condicionesAmbientales: { temperatura: '22', humedad: null, viento: null },
        diagnostico: { estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo', hallazgos: [], detalle: null },
        accionesCorrectivas: [], observaciones: [], recomendaciones: [],
        insumos: [{ ...insumo, nombre: 'Cipermetrina', unidad: 'L' }],
        equipos: [{ equipoId: null, nombre: 'Mochila (EQ-1)' }],
        personal: [{ personalId: null, nombre: 'María Paredes', cargo: 'Técnica' }],
      },
      opciones: { insumos: [{ id: INSUMO, nombre: 'Cipermetrina', unidad: 'L', concentracion: '2.5 %' }], equipos: [], personal: [] },
      correcciones: [{
        campo: 'insumos[0].lote', anterior: 'L-1', nuevo: 'L-2', actorUsuario: 'SUP.UNO', actorRol: 'SUPERVISOR',
        fecha: '2026-12-24T15:00:00.000Z', autorizadoPor: null,
      }],
    });
    expect(edicion.correcciones[0]).toMatchObject({ campo: 'insumos[0].lote', nuevo: 'L-2' });
  });
});
