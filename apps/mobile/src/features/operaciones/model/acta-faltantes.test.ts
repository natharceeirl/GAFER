import { describe, it, expect } from 'vitest';
import type { ActaServicioDrtBorrador } from '@gafer/contracts';
import { calcularFaltantes, claveEstacionDeFaltante, contarPorSeccion, faltantesDeCampo } from './acta-faltantes';
import { crearEstacionDrt } from './estaciones-drt';

const SERVICIO = '2d28d740-8716-4bd3-8f94-71019c34a493';

function actaVacia(): ActaServicioDrtBorrador {
  return {
    servicioId: SERVICIO,
    clienteRazonSocial: 'Cliente Demo',
    sedeDireccion: 'Km 12',
    fecha: '2026-11-30',
    horaInicio: '',
    horaTermino: '',
    roedoresDetectados: [],
    resultadosRecomendaciones: '',
    observacionesCliente: '',
    firmas: {
      personalResponsableNombre: 'Juan Perez',
      personalResponsableCargo: 'TECNICO_OPERADOR',
      clienteConformidadNombre: '',
      clienteConformidadCargo: '',
      fecha: '2026-11-30',
      responsableNoDisponible: false,
    },
    planillaEstaciones: [],
    fotos: [],
  } as ActaServicioDrtBorrador;
}

describe('qué le falta al acta DRT (GAF-117)', () => {
  it('permite omitir el área tratada y marca los valores negativos', () => {
    const acta = actaVacia();
    expect(faltantesDeCampo(calcularFaltantes(acta), 'areaTratadaM2')).toEqual([]);
    expect(faltantesDeCampo(calcularFaltantes({ ...acta, areaTratadaM2: 0 }), 'areaTratadaM2')).toEqual([]);
    expect(faltantesDeCampo(calcularFaltantes({ ...acta, areaTratadaM2: -1 }), 'areaTratadaM2')).toEqual([
      { campo: 'areaTratadaM2', seccion: 1, etiqueta: 'Área tratada (m²)', mensaje: 'El área tratada no puede ser negativa' },
    ]);
  });

  it('una hora vacía dice "Falta completar" y una inválida pide usar el selector, sin hablar de formatos', () => {
    const vacia = calcularFaltantes(actaVacia()).find((f) => f.campo === 'horaInicio');
    expect(vacia?.mensaje).toBe('Falta completar');

    const invalida = calcularFaltantes({ ...actaVacia(), horaInicio: '25:99' }).find((f) => f.campo === 'horaInicio');
    expect(invalida?.mensaje).toBe('Elija la hora con el selector');
    expect(JSON.stringify(calcularFaltantes(actaVacia()))).not.toContain('HH:mm');
  });

  it('dice cada faltante con su nombre normal y la sección donde se corrige, sin códigos', () => {
    const faltantes = calcularFaltantes(actaVacia());
    const porCampo = (campo: string) => faltantes.find((f) => f.campo === campo);

    expect(porCampo('horaInicio')).toMatchObject({ seccion: 1, etiqueta: 'Hora de inicio' });
    expect(porCampo('actividad')).toMatchObject({ seccion: 2, etiqueta: 'Actividad realizada', mensaje: 'Falta elegir una opción' });
    expect(porCampo('tipoCebo')).toMatchObject({ seccion: 3, mensaje: 'Falta elegir una opción' });
    expect(porCampo('cebosInstalados')).toMatchObject({ seccion: 3, etiqueta: 'Cebos instalados', mensaje: 'Falta completar' });
    expect(porCampo('firmas.clienteConformidadNombre')).toMatchObject({ seccion: 7 });
    expect(porCampo('firmas.firma')).toMatchObject({ seccion: 7 });
    expect(porCampo('planillaEstaciones')).toMatchObject({ seccion: 8 });

    // Ningún mensaje deja ver rutas internas ni textos en inglés.
    for (const f of faltantes) {
      expect(f.mensaje).not.toMatch(/Required|Invalid|planillaEstaciones\.|firmas\./);
    }
  });

  it('cuenta los faltantes por sección y permite buscar los de un campo', () => {
    const faltantes = calcularFaltantes(actaVacia());
    const cuenta = contarPorSeccion(faltantes);
    expect(cuenta[1]).toBeGreaterThanOrEqual(2);
    expect(cuenta[2]).toBe(1);
    expect(cuenta[7]).toBeGreaterThanOrEqual(2);
    expect(faltantesDeCampo(faltantes, 'actividad')).toHaveLength(1);
    expect(faltantesDeCampo(faltantes, 'campo-que-no-existe')).toEqual([]);
  });

  it('los faltantes de una estación se atribuyen a ella (por plano y número), en la sección 8', () => {
    const acta = actaVacia();
    acta.planillaEstaciones = [crearEstacionDrt(1), crearEstacionDrt(2, { tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: 'L-1', vencimiento: '2027-01-01', estadoFisico: 'BUENAS_CONDICIONES' })];
    const faltantes = calcularFaltantes(acta);
    const deEstacion1 = faltantes.filter((f) => f.campo === 'estacion.#1');
    expect(deEstacion1.length).toBeGreaterThan(0);
    expect(deEstacion1.every((f) => f.seccion === 8 && f.etiqueta === 'Estación #1')).toBe(true);
    expect(deEstacion1.every((f) => !/^Estación #/.test(f.mensaje))).toBe(true);
    expect(faltantes.some((f) => f.campo === 'estacion.#2' && /tipo de estación|consumo/i.test(f.mensaje) === false)).toBe(false);
  });

  it('el mismo número en dos planos son dos estaciones: el faltante es solo de la que falla', () => {
    const PLANTA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const ALMACEN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const completa = { tipoCebo: 'BLOQUE_10G' as const, cantidadGramos: 20, lote: 'L-1', vencimiento: '2027-01-01', estadoFisico: 'BUENAS_CONDICIONES' as const };
    const acta = actaVacia();
    acta.planillaEstaciones = [
      { ...crearEstacionDrt(2, completa), planoId: ALMACEN },
      { ...crearEstacionDrt(2), planoId: PLANTA },
    ];
    const faltantes = calcularFaltantes(acta);
    expect(faltantes.some((f) => f.campo === `estacion.${PLANTA}#2`)).toBe(true);
    expect(faltantes.some((f) => f.campo === `estacion.${ALMACEN}#2`)).toBe(false);
    expect(claveEstacionDeFaltante(`estacion.${PLANTA}#2`)).toBe(`${PLANTA}#2`);
    expect(claveEstacionDeFaltante('firmas.firma')).toBeUndefined();
  });

  it('dos estaciones con la misma clave (borrador viejo) se marcan en vez de pasar', () => {
    const acta = actaVacia();
    acta.planillaEstaciones = [crearEstacionDrt(2), crearEstacionDrt(2)];
    const faltantes = calcularFaltantes(acta);
    expect(faltantes.some((f) => f.campo === 'estacion.#2' && /repetida/.test(f.mensaje))).toBe(true);
  });

  it('con "Responsable no disponible" ya no exige nombre, cargo ni firma del cliente', () => {
    const acta = actaVacia();
    acta.firmas = { ...acta.firmas, responsableNoDisponible: true, clienteConformidadNombre: 'Responsable No Disponible', clienteConformidadCargo: 'N/A' };
    const faltantes = calcularFaltantes(acta);
    expect(faltantes.some((f) => f.campo === 'firmas.firma')).toBe(false);
    expect(faltantes.some((f) => f.campo === 'firmas.clienteConformidadNombre')).toBe(false);
  });
});
