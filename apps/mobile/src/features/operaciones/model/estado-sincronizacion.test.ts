import { describe, it, expect } from 'vitest';
import { resumirSincronizacion } from './estado-sincronizacion';

describe('resumirSincronizacion', () => {
  it('informa envío en curso mientras sincronizando es true', () => {
    const res = resumirSincronizacion({
      sincronizando: true,
      colaEnvioPendiente: true,
      ultimaPasada: null,
      resultados: {
        'srv-1': { servicioId: 'srv-1', estado: 'ERROR', error: 'Sin red' },
      },
    });
    expect(res).toEqual({
      tono: 'espera',
      texto: 'Enviando datos al servidor…',
    });
  });

  it('cuenta 1 servicio en singular cuando hay un ERROR o ARCHIVOS_PENDIENTES', () => {
    const res = resumirSincronizacion({
      sincronizando: false,
      colaEnvioPendiente: true,
      ultimaPasada: '2026-11-30T10:00:00.000Z',
      resultados: {
        'srv-1': { servicioId: 'srv-1', estado: 'ERROR', error: 'Timeout' },
        'srv-2': { servicioId: 'srv-2', estado: 'SINCRONIZADO' },
        'srv-3': { servicioId: 'srv-3', estado: 'SIN_PENDIENTES' },
      },
    });
    expect(res).toEqual({
      tono: 'espera',
      texto: 'Sin enviar: 1 servicio. Está guardado en el teléfono y se envía solo con señal.',
    });
  });

  it('cuenta múltiples servicios en plural combinando ERROR y ARCHIVOS_PENDIENTES', () => {
    const res = resumirSincronizacion({
      sincronizando: false,
      colaEnvioPendiente: false,
      ultimaPasada: null,
      resultados: {
        'srv-1': { servicioId: 'srv-1', estado: 'ERROR' },
        'srv-2': {
          servicioId: 'srv-2',
          estado: 'ARCHIVOS_PENDIENTES',
          archivosFallidos: [{ fileId: 'f-1', error: 'Sin señal' }],
        },
        'srv-3': { servicioId: 'srv-3', estado: 'INSPECCION_CERRADA' },
      },
    });
    expect(res).toEqual({
      tono: 'espera',
      texto: 'Sin enviar: 2 servicios. Está guardado en el teléfono y se envía solo con señal.',
    });
  });

  it('informa guardado local cuando hay colaEnvioPendiente sin errores previos', () => {
    const res = resumirSincronizacion({
      sincronizando: false,
      colaEnvioPendiente: true,
      ultimaPasada: new Date(2026, 10, 30, 8, 30).toISOString(),
      resultados: {},
    });
    expect(res).toEqual({
      tono: 'espera',
      texto: 'Guardado en el teléfono. Se envía solo con señal.',
    });
  });

  it('muestra "Todo enviado · hh:mm" con tono ok cuando existe ultimaPasada y no hay pendientes', () => {
    const ultimaPasada = new Date(2026, 10, 30, 9, 5).toISOString();
    const res = resumirSincronizacion({
      sincronizando: false,
      colaEnvioPendiente: false,
      ultimaPasada,
      resultados: {
        'srv-1': { servicioId: 'srv-1', estado: 'SINCRONIZADO' },
      },
    });
    expect(res).toEqual({
      tono: 'ok',
      texto: 'Todo enviado · 09:05',
    });
  });

  it('informa que aún no se conecta cuando nunca ha sincronizado y no hay pendientes', () => {
    const res = resumirSincronizacion({
      sincronizando: false,
      colaEnvioPendiente: false,
      ultimaPasada: null,
      resultados: {},
    });
    expect(res).toEqual({
      tono: 'espera',
      texto: 'Aún no se conecta con el servidor.',
    });
  });
});
