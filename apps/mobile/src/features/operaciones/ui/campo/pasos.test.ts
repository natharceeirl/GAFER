import { describe, it, expect } from 'vitest';
import {
  clavePasoDeFaltanteDrt,
  pasoDeBloque,
  pasosCampo,
  primerPasoConError,
  resumirPasosCampo,
} from './pasos';

describe('pasos del formulario de campo', () => {
  it('incluye 8 pasos sin certificado y 9 pasos con certificado para servicios no DRT, sin prefijos numéricos', () => {
    const sinCert = pasosCampo(false);
    expect(sinCert.map((p) => p.clave)).toEqual([
      'personal',
      'equipos',
      'insumos',
      'metodos',
      'condiciones',
      'diagnostico',
      'fotos',
      'conformidad',
    ]);
    expect(sinCert.every((p) => !/^\d+\./.test(p.titulo))).toBe(true);

    const conCert = pasosCampo(true);
    expect(conCert).toHaveLength(9);
    expect(conCert[8]).toEqual({ numero: 9, clave: 'certificado', titulo: 'Certificado' });
    expect(pasoDeBloque(conCert, 'conformidad')).toBe(8);
    expect(pasoDeBloque(sinCert, 'certificado')).toBeNull();
  });

  it('inserta los 5 pasos DRT entre Diagnóstico y Fotos (13 pasos sin certificado, 14 con certificado)', () => {
    const drt = pasosCampo(false, true);
    expect(drt).toHaveLength(13);
    expect(drt.map((p) => p.clave)).toEqual([
      'personal',
      'equipos',
      'insumos',
      'metodos',
      'condiciones',
      'diagnostico',
      'drt_actividad',
      'drt_cebos',
      'drt_trampas',
      'drt_especies',
      'drt_estaciones',
      'fotos',
      'conformidad',
    ]);
    expect(drt.slice(6, 11).map((p) => p.titulo)).toEqual([
      'Actividad',
      'Cebos',
      'Trampas',
      'Especies',
      'Estaciones',
    ]);

    const drtConCert = pasosCampo(true, true);
    expect(drtConCert).toHaveLength(14);
    expect(drtConCert[13]).toEqual({ numero: 14, clave: 'certificado', titulo: 'Certificado' });
  });

  it('encuentra el primer paso con error respetando el orden del formulario e incluyendo faltantes DRT', () => {
    const pasos = pasosCampo(false);
    const primero = primerPasoConError(pasos, {
      conformidad: 'Falta firma',
      insumos: 'Falta insumo',
      condiciones: 'Faltan condiciones',
    });
    expect(primero?.clave).toBe('insumos');
    expect(primero?.numero).toBe(3);
    expect(primerPasoConError(pasos, {})).toBeNull();

    const pasosDrt = pasosCampo(false, true);
    const primeroDrt = primerPasoConError(
      pasosDrt,
      { conformidad: 'Falta firma' },
      [
        { campo: 'actividad', seccion: 2, etiqueta: 'Actividad realizada', mensaje: 'Falta elegir una opción' },
        { campo: 'estacion.1', seccion: 8, etiqueta: 'Estación #1', mensaje: 'Falta estado físico' },
      ],
    );
    expect(primeroDrt?.clave).toBe('drt_actividad');
    expect(primeroDrt?.numero).toBe(7);
    expect(
      clavePasoDeFaltanteDrt({
        campo: 'areaTratadaM2',
        seccion: 1,
        etiqueta: 'Área tratada (m²)',
        mensaje: 'Falta completar',
      }),
    ).toBe('personal');
  });

  it('resume el estado: Sin revisar hasta abrir el paso y todo visible tras intentar finalizar', () => {
    const pasos = pasosCampo(false);
    const errores = { insumos: 'Falta insumo', condiciones: 'Faltan condiciones' };
    const antes = resumirPasosCampo(pasos, errores, { 1: true }, false);
    expect(antes[0].texto).toBe('Completo');
    expect(antes[2].texto).toBe('Sin revisar');
    expect(antes[6].texto).toBe('Sin revisar');

    const despues = resumirPasosCampo(pasos, errores, { 1: true }, true);
    expect(despues[0].texto).toBe('Completo');
    expect(despues[2].texto).toBe('Falta 1 dato');
    expect(despues[4].texto).toBe('Falta 1 dato');
    expect(despues[6].texto).toBe('Completo');

    const pasosDrt = pasosCampo(false, true);
    const resumenDrt = resumirPasosCampo(
      pasosDrt,
      {},
      { 1: true },
      true,
      [
        { campo: 'tipoCebo', seccion: 3, etiqueta: 'Formulación del cebo', mensaje: 'Falta elegir una opción' },
        { campo: 'cebosInstalados', seccion: 3, etiqueta: 'Cebos instalados', mensaje: 'Falta completar' },
      ],
    );
    expect(resumenDrt[7].texto).toBe('Faltan 2 datos');
    expect(resumenDrt[6].texto).toBe('Completo');
  });
});
