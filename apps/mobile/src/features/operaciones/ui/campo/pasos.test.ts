import { describe, it, expect } from 'vitest';
import type { Faltante } from '../../model/acta-faltantes';
import {
  clavePasoDeFaltanteDrt,
  numeroPasoGuardado,
  pasoDeBloque,
  pasosVisitadosIniciales,
  pasosCampo,
  primerPasoConError,
  resumirPasosCampo,
} from './pasos';

const faltante = (campo: string, seccion: number | null): Faltante => ({
  campo,
  seccion,
  etiqueta: campo,
  mensaje: 'Falta completar',
});

describe('pasos del formulario de campo', () => {
  it('incluye 7 pasos para servicios no DRT, con o sin certificado; las condiciones van dentro de Diagnóstico', () => {
    const sinCert = pasosCampo(false);
    expect(sinCert.map((p) => p.clave)).toEqual([
      'personal',
      'equipos',
      'insumos',
      'metodos',
      'diagnostico',
      'fotos',
      'conformidad',
    ]);
    expect(sinCert.every((p) => !/^\d+\./.test(p.titulo))).toBe(true);
    expect(sinCert.some((p) => p.titulo === 'Condiciones ambientales')).toBe(false);

    // El certificado se responde en Conformidad ("¿Se entregó?"); el número lo asigna el servidor.
    const conCert = pasosCampo(true);
    expect(conCert).toEqual(sinCert);
    expect(pasoDeBloque(conCert, 'conformidad')).toBe(7);
  });

  it('servicios DRT: 10 pasos (también con certificado) en el orden de campo', () => {
    const drt = pasosCampo(false, true);
    expect(drt).toHaveLength(10);
    expect(drt.map((p) => p.clave)).toEqual([
      'personal',
      'drt_cebo_visita',
      'drt_estaciones',
      'drt_resultados',
      'equipos',
      'insumos',
      'metodos',
      'diagnostico',
      'fotos',
      'conformidad',
    ]);
    expect(drt.map((p) => p.titulo)).toEqual([
      'Datos del servicio',
      'Cebo de la visita',
      'Estaciones',
      'Resultados DRT',
      'Herramientas y equipos',
      'Insumos y dosis',
      'Métodos de aplicación',
      'Diagnóstico y hallazgos',
      'Fotos de evidencia',
      'Conformidad y firma',
    ]);

    expect(pasosCampo(true, true)).toEqual(drt);
  });

  it('cada faltante del acta DRT lleva al paso donde se corrige', () => {
    const clave = (campo: string, seccion: number | null) => clavePasoDeFaltanteDrt(faltante(campo, seccion));
    expect(clave('areaTratadaM2', 1)).toBe('personal');
    expect(clave('actividad', 2)).toBe('personal'); // La Actividad se elige en Datos del servicio.
    expect(clave('tipoCebo', 3)).toBe('drt_cebo_visita');
    expect(clave('cebosInstalados', 3)).toBe('drt_resultados');
    expect(clave('tipoTrampa', 4)).toBe('drt_resultados');
    expect(clave('trampasActivadas', 4)).toBe('drt_resultados');
    expect(clave('roedoresDetectados', 5)).toBe('drt_resultados');
    expect(clave('resultadosRecomendaciones', 6)).toBe('diagnostico');
    expect(clave('firmas.firma', 7)).toBe('conformidad');
    expect(clave('estacion.3', 8)).toBe('drt_estaciones');
    expect(clave('fotos.0.tamanoBytes', null)).toBe('fotos');
    expect(clave('otra.cosa', null)).toBeNull();
  });

  it('encuentra el primer paso con error respetando el orden del formulario e incluyendo faltantes DRT', () => {
    const pasos = pasosCampo(false);
    const primero = primerPasoConError(pasos, {
      conformidad: 'Falta firma',
      insumos: 'Falta insumo',
      condiciones: 'Revise las condiciones',
    });
    expect(primero?.clave).toBe('insumos');
    expect(primero?.numero).toBe(3);
    expect(primerPasoConError(pasos, {})).toBeNull();
    // Un error de condiciones se corrige dentro de Diagnóstico y hallazgos.
    expect(primerPasoConError(pasos, { condiciones: 'Revise las condiciones' })?.clave).toBe('diagnostico');

    const pasosDrt = pasosCampo(false, true);
    const primeroDrt = primerPasoConError(pasosDrt, { conformidad: 'Falta firma' }, [
      faltante('estacion.1', 8),
      faltante('actividad', 2),
    ]);
    expect(primeroDrt?.clave).toBe('personal');
    expect(primeroDrt?.numero).toBe(1);

    const soloCebo = primerPasoConError(pasosDrt, {}, [faltante('estacion.1', 8), faltante('tipoCebo', 3)]);
    expect(soloCebo?.clave).toBe('drt_cebo_visita');
    expect(soloCebo?.numero).toBe(2);

    const soloEstaciones = primerPasoConError(pasosDrt, { conformidad: 'Falta firma' }, [faltante('estacion.1', 8)]);
    expect(soloEstaciones?.clave).toBe('drt_estaciones');
    expect(soloEstaciones?.numero).toBe(3);
  });

  it('resume el estado: Sin revisar hasta abrir el paso y todo visible tras intentar finalizar', () => {
    const pasos = pasosCampo(false);
    const errores = { insumos: 'Falta insumo', condiciones: 'Revise las condiciones' };
    const antes = resumirPasosCampo(pasos, errores, { 1: true }, false);
    expect(antes[0].texto).toBe('Completo');
    expect(antes[2].texto).toBe('Sin revisar');
    expect(antes[5].texto).toBe('Sin revisar');

    const despues = resumirPasosCampo(pasos, errores, { 1: true }, true);
    expect(despues[0].texto).toBe('Completo');
    expect(despues[2].texto).toBe('Falta 1 dato');
    expect(despues[4].texto).toBe('Falta 1 dato'); // Diagnóstico incluye las condiciones
    expect(despues[5].texto).toBe('Completo');

    const pasosDrt = pasosCampo(false, true);
    const resumenDrt = resumirPasosCampo(pasosDrt, {}, { 1: true }, true, [
      faltante('tipoCebo', 3),
      faltante('cebosInstalados', 3),
      faltante('tipoTrampa', 4),
      faltante('actividad', 2),
      faltante('estacion.2', 8),
    ]);
    expect(resumenDrt[0].texto).toBe('Falta 1 dato'); // Actividad
    expect(resumenDrt[1].texto).toBe('Falta 1 dato'); // Cebo de la visita (tipoCebo)
    expect(resumenDrt[2].texto).toBe('Falta 1 dato'); // Estaciones
    expect(resumenDrt[3].texto).toBe('Faltan 2 datos'); // Resultados DRT
    expect(resumenDrt[4].texto).toBe('Completo');
  });

  it('el detalle del servicio se cuenta en el paso Métodos de aplicación, sin paso propio', () => {
    const pasos = pasosCampo(false);
    expect(pasos.some((p) => (p.clave as string) === 'detalle')).toBe(false);
    const resumen = resumirPasosCampo(pasos, { detalle: 'Elija el tipo de reservorio.' }, {}, true);
    const metodos = resumen.find((r) => r.titulo === 'Métodos de aplicación');
    expect(metodos?.estado).toBe('faltan');
    expect(metodos?.faltan).toBe(1);
    expect(primerPasoConError(pasos, { detalle: 'x' })?.clave).toBe('metodos');
  });
});

describe('numeroPasoGuardado', () => {
  const sinCertificado = pasosCampo(false);
  const conCertificado = pasosCampo(true);

  it('usa la clave guardada aunque el número haya quedado viejo', () => {
    const numeroFotos = sinCertificado.find((p) => p.clave === 'fotos')!.numero;
    expect(numeroPasoGuardado(sinCertificado, 'fotos', 2)).toBe(numeroFotos);
    expect(numeroPasoGuardado(conCertificado, 'conformidad', 3)).toBe(conCertificado.length);
    // Un borrador guardado en el antiguo paso Certificado (ya no existe) vuelve al número guardado, dentro del rango.
    expect(numeroPasoGuardado(conCertificado, 'certificado', 3)).toBe(3);
  });

  it('sin clave (borradores viejos) o con una clave que ya no existe usa el número, dentro del rango', () => {
    expect(numeroPasoGuardado(sinCertificado, undefined, 3)).toBe(3);
    expect(numeroPasoGuardado(sinCertificado, 'certificado', 99)).toBe(sinCertificado.length);
    expect(numeroPasoGuardado(sinCertificado, undefined, undefined)).toBe(1);
  });
});

describe('pasosVisitadosIniciales', () => {
  const pasos = pasosCampo(false);
  const numero = (clave: string) => pasos.find((p) => p.clave === clave)!.numero;

  it('al continuar un borrador marca como revisados los pasos que el técnico ya abrió (por su nombre)', () => {
    const visitados = pasosVisitadosIniciales(pasos, ['personal', 'equipos', 'diagnostico'], numero('insumos'));
    expect(visitados).toEqual({ 1: true, [numero('equipos')]: true, [numero('diagnostico')]: true, [numero('insumos')]: true });
  });

  it('ignora nombres de pasos que ya no existen en el formulario', () => {
    expect(pasosVisitadosIniciales(pasos, ['certificado', 'equipos'], 1)).toEqual({ 1: true, [numero('equipos')]: true });
  });

  it('un borrador anterior sin la lista da por revisados los pasos hasta el último abierto', () => {
    expect(pasosVisitadosIniciales(pasos, undefined, 3)).toEqual({ 1: true, 2: true, 3: true });
  });

  it('un servicio nuevo solo tiene revisado el paso 1', () => {
    expect(pasosVisitadosIniciales(pasos, undefined, 1)).toEqual({ 1: true });
  });
});
