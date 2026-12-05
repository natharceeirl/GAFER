import { describe, it, expect } from 'vitest';
import {
  detalleServicioDe,
  detalleServicioVacio,
  tieneDetalleServicio,
  validarDetalleCampos,
  type DetalleServicio,
} from './detalle-servicio';
import { crearFormularioCampo, validarCamposCierre, validarCierre } from './formulario-campo';

function formulario(tipoServicio: 'DSS' | 'DSF' | 'LRA' | 'LTG' | 'DRT') {
  return crearFormularioCampo({
    cliente: { razonSocial: 'ALICORP S.A.A.' },
    sede: { nombre: 'PLANTA_CALLAO' },
    servicio: { id: 'srv-1', tipo: tipoServicio, tipoServicio },
  });
}

describe('detalle del servicio (DSS, DSF, LRA, LTG)', () => {
  it('solo DSS, DSF, LRA y LTG tienen detalle; el formulario nace con el detalle vacío de su servicio', () => {
    expect(['DSS', 'DSF', 'LRA', 'LTG', 'DRT', 'LTS', 'LAM'].map((t) => tieneDetalleServicio(t as never))).toEqual([
      true, true, true, true, false, false, false,
    ]);
    expect(formulario('DSS').detalleServicio).toEqual({
      tipo: 'DSS', insectosObjetivo: [], insectoOtro: '', trampasLuz: [], estacionesInsectos: [],
    });
    expect(formulario('LTG').detalleServicio).toEqual({ tipo: 'LTG', epp: [], herramientas: [] });
    expect(formulario('DRT').detalleServicio).toBeUndefined();
    expect('detalleServicio' in formulario('DRT')).toBe(false);
  });

  it('un borrador anterior sin detalle, o con el de otro servicio, se edita con uno vacío', () => {
    expect(detalleServicioDe('DSF', undefined)).toEqual(detalleServicioVacio('DSF'));
    const ajeno = detalleServicioVacio('LTG') as DetalleServicio;
    expect(detalleServicioDe('DSS', ajeno)?.tipo).toBe('DSS');
    expect(detalleServicioDe('DRT', ajeno)).toBeUndefined();
  });

  it('DSS: pide el insecto objetivo (y su detalle si es "Otros"); volumen, trampas y estaciones son opcionales', () => {
    const base = detalleServicioVacio('DSS') as Extract<DetalleServicio, { tipo: 'DSS' }>;
    expect(Object.keys(validarDetalleCampos('DSS', base))).toEqual(['detalle.insectosObjetivo']);
    expect(validarDetalleCampos('DSS', { ...base, insectosObjetivo: ['Hormigas'] })).toEqual({});
    expect(Object.keys(validarDetalleCampos('DSS', { ...base, insectosObjetivo: ['Otros'] }))).toEqual(['detalle.insectoOtro']);
    expect(validarDetalleCampos('DSS', { ...base, insectosObjetivo: ['Otros'], insectoOtro: 'Pulgas' })).toEqual({});
    const conNegativos: DetalleServicio = {
      ...base,
      insectosObjetivo: ['Hormigas'],
      volumenSolucionL: -1,
      trampasLuz: [{ id: 'a', codigo: '', ubicacion: '', estado: '', capturas: -2 }],
      estacionesInsectos: [{ id: 'b', codigo: '', ubicacion: '', estado: '', capturas: 3 }],
    };
    expect(Object.keys(validarDetalleCampos('DSS', conNegativos)).sort()).toEqual([
      'detalle.trampasLuz.0.capturas',
      'detalle.volumenSolucionL',
    ]);
  });

  it('DSF: pide el objetivo; LRA: tipo de reservorio y capacidad; LTG: capacidad', () => {
    expect(Object.keys(validarDetalleCampos('DSF', undefined))).toEqual(['detalle.objetivos']);
    expect(validarDetalleCampos('DSF', { tipo: 'DSF', objetivos: ['Virus'], objetivoOtro: '' })).toEqual({});
    expect(Object.keys(validarDetalleCampos('LRA', undefined)).sort()).toEqual(['detalle.capacidadM3', 'detalle.tipoReservorio']);
    expect(
      validarDetalleCampos('LRA', {
        tipo: 'LRA', tipoReservorio: 'Tanque elevado', ubicacion: '', piso: '', capacidadM3: 5, epp: [], herramientas: [],
      }),
    ).toEqual({});
    expect(Object.keys(validarDetalleCampos('LTG', { tipo: 'LTG', capacidadL: 0, epp: [], herramientas: [] }))).toEqual([
      'detalle.capacidadL',
    ]);
    expect(validarDetalleCampos('LTG', { tipo: 'LTG', capacidadL: 80, epp: [], herramientas: [] })).toEqual({});
  });

  it('el cierre y los faltantes por campo incluyen el detalle; DRT no lo exige', () => {
    const lra = formulario('LRA');
    expect(validarCierre(lra).detalle).toBe('Elija el tipo de reservorio.');
    expect(validarCamposCierre(lra)['detalle.capacidadM3']).toBeDefined();
    lra.detalleServicio = {
      tipo: 'LRA', tipoReservorio: 'Cisterna subterránea', ubicacion: 'Subterráneo', piso: '', capacidadM3: 12.5, epp: ['Guantes'], herramientas: [],
    };
    expect(validarCierre(lra).detalle).toBeUndefined();
    expect(Object.keys(validarCamposCierre(lra)).some((k) => k.startsWith('detalle.'))).toBe(false);

    const drt = formulario('DRT');
    expect(validarCierre(drt).detalle).toBeUndefined();
  });
});
