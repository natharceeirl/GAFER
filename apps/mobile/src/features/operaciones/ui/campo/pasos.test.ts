import { describe, it, expect } from 'vitest';
import { pasoDeBloque, pasosCampo, primerPasoConError, resumirPasosCampo } from './pasos';

describe('pasos del formulario de campo', () => {
  it('incluye 8 pasos sin certificado y 9 pasos con certificado, sin prefijos numéricos', () => {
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

  it('encuentra el primer paso con error respetando el orden del formulario', () => {
    const pasos = pasosCampo(false);
    const primero = primerPasoConError(pasos, {
      conformidad: 'Falta firma',
      insumos: 'Falta insumo',
      condiciones: 'Faltan condiciones',
    });
    expect(primero?.clave).toBe('insumos');
    expect(primero?.numero).toBe(3);
    expect(primerPasoConError(pasos, {})).toBeNull();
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
  });
});
