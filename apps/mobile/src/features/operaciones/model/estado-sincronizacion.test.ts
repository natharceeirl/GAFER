import { describe, it, expect } from 'vitest';
import { describirSincronizacion } from './estado-sincronizacion';

const base = { servicioId: 'd1111111-1111-4000-8000-000000000001' };

describe('describirSincronizacion (GAF-111)', () => {
  it('no dice nada si no hubo pasada o no había nada pendiente', () => {
    expect(describirSincronizacion(undefined)).toBeNull();
    expect(describirSincronizacion({ ...base, estado: 'SIN_PENDIENTES' })).toBeNull();
  });

  it('enviado, con el estado del mapa murino', () => {
    const mapa = (estado: 'ACTUALIZADO' | 'PENDIENTE' | 'SIN_ESTACIONES', motivos: string[] = []) => ({ estado, visitaId: null, planos: [], motivos });
    expect(describirSincronizacion({ ...base, estado: 'SINCRONIZADO' })).toEqual({ tono: 'ok', texto: 'Enviado al servidor.' });
    expect(describirSincronizacion({ ...base, estado: 'SINCRONIZADO', mapa: mapa('ACTUALIZADO') })).toEqual({
      tono: 'ok',
      texto: 'Enviado al servidor · mapa murino actualizado.',
    });
    expect(describirSincronizacion({ ...base, estado: 'SINCRONIZADO', mapa: mapa('SIN_ESTACIONES') })?.texto).toBe('Enviado al servidor.');
    expect(describirSincronizacion({ ...base, estado: 'SINCRONIZADO', mapa: mapa('PENDIENTE', ['Estación 2 sin plano']) })).toEqual({
      tono: 'espera',
      texto: 'Enviado al servidor · mapa murino pendiente (Estación 2 sin plano).',
    });
  });

  it('avisa conflictos, archivos pendientes, servicio cerrado y error', () => {
    expect(describirSincronizacion({ ...base, estado: 'SINCRONIZADO', conflictos: 2 })).toEqual({
      tono: 'espera',
      texto: 'Enviado al servidor · 2 conflictos por revisar.',
    });
    expect(describirSincronizacion({ ...base, estado: 'ARCHIVOS_PENDIENTES', archivosFallidos: [{ fileId: 'a', error: 'x' }] })?.texto).toMatch(/Faltan subir 1 archivo:/);
    expect(describirSincronizacion({ ...base, estado: 'INSPECCION_CERRADA' })?.tono).toBe('error');
    expect(describirSincronizacion({ ...base, estado: 'ERROR', error: 'timeout' })?.tono).toBe('espera');
  });

  it('cerrado en el servidor, cierre denegado, sesión vencida y error con motivo', () => {
    expect(describirSincronizacion({ ...base, estado: 'CERRADO' })).toEqual({
      tono: 'ok',
      texto: 'Servicio cerrado y enviado a revisión.',
    });
    expect(
      describirSincronizacion({ ...base, estado: 'CERRADO', aviso: 'Insumos o equipos no registrados en el servidor; avise a la oficina.' }),
    ).toEqual({
      tono: 'espera',
      texto: 'Servicio cerrado y enviado a revisión. Insumos o equipos no registrados en el servidor; avise a la oficina.',
    });
    const denegado = describirSincronizacion({ ...base, estado: 'CIERRE_DENEGADO', error: 'Solo un técnico que participa...' });
    expect(denegado).toEqual({ tono: 'error', texto: 'Solo un técnico que participa...' });
    expect(describirSincronizacion({ ...base, estado: 'SESION_VENCIDA' })).toEqual({
      tono: 'error',
      texto: 'Su sesión venció. Inicie sesión nuevamente cuando tenga señal.',
    });
    expect(describirSincronizacion({ ...base, estado: 'ERROR', error: 'El servidor rechazó parte de los datos' })?.texto).toBe(
      'No se pudo enviar todavía: se reintenta solo.',
    );
  });
});
