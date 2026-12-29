import { describe, it, expect } from 'vitest';
import { describirSincronizacion, resumirSincronizacion } from './estado-sincronizacion';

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
        'srv-3': { servicioId: 'srv-3', estado: 'SINCRONIZADO' },
      },
    });
    expect(res).toEqual({
      tono: 'espera',
      texto: 'Sin enviar: 2 servicios. Están guardados en el teléfono y se envían solos con señal.',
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

  it('sin contacto con el servidor en la última pasada no da una hora de envío que no ocurrió', () => {
    const res = resumirSincronizacion({
      sincronizando: false,
      colaEnvioPendiente: false,
      ultimaPasada: new Date(2026, 10, 30, 9, 5).toISOString(),
      sinConexion: true,
      resultados: {},
    });
    expect(res).toEqual({ tono: 'espera', texto: 'Sin conexión. Nada pendiente de enviar.' });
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

  it('con la sesión vencida no dice "Todo enviado": pide iniciar sesión de nuevo', () => {
    const res = resumirSincronizacion({
      sincronizando: false,
      colaEnvioPendiente: false,
      ultimaPasada: new Date(2026, 10, 30, 9, 5).toISOString(),
      resultados: {
        'srv-1': { servicioId: 'srv-1', estado: 'SINCRONIZADO' },
        'srv-2': { servicioId: 'srv-2', estado: 'SESION_VENCIDA' },
      },
    });
    expect(res).toEqual({
      tono: 'error',
      texto: 'Su sesión venció. Inicie sesión nuevamente cuando tenga señal.',
    });
  });

  it('un cierre denegado o una inspección ya cerrada en el servidor no se informan como "Todo enviado"', () => {
    for (const estado of ['CIERRE_DENEGADO', 'INSPECCION_CERRADA', 'SIN_PERMISO'] as const) {
      const res = resumirSincronizacion({
        sincronizando: false,
        colaEnvioPendiente: false,
        ultimaPasada: new Date(2026, 10, 30, 9, 5).toISOString(),
        resultados: { 'srv-1': { servicioId: 'srv-1', estado } },
      });
      expect(res).toEqual({
        tono: 'error',
        texto: 'El servidor no aceptó 1 servicio. Revise el aviso en la agenda.',
      });
    }
  });
});

describe('resumirSincronizacion con planos locales', () => {
  const base = { sincronizando: false, colaEnvioPendiente: false, ultimaPasada: '2026-12-04T17:00:00.000Z', resultados: {} };

  it('un plano pendiente de subir no se informa como "Todo enviado"', () => {
    const r = resumirSincronizacion({ ...base, planosPendientes: 1, planosConError: 0 });
    expect(r.tono).toBe('espera');
    expect(r.texto).toMatch(/^Sin enviar: 1 plano\./);
    expect(resumirSincronizacion({ ...base, planosPendientes: 2 }).texto).toMatch(/2 planos/);
  });

  it('un plano rechazado por el servidor se muestra como error', () => {
    const r = resumirSincronizacion({ ...base, planosPendientes: 0, planosConError: 1 });
    expect(r.tono).toBe('error');
    expect(r.texto).toMatch(/no aceptó 1 plano/);
  });

  it('sin planos pendientes sigue diciendo "Todo enviado"', () => {
    expect(resumirSincronizacion({ ...base, planosPendientes: 0, planosConError: 0 }).texto).toMatch(/^Todo enviado/);
  });
});

describe('sin permiso (403) y operaciones rechazadas', () => {
  it('describe el 403 con el motivo y qué hacer, en tono de error', () => {
    const d = describirSincronizacion({ ...base, estado: 'SIN_PERMISO', error: 'La visita está asignada a otro técnico. Avise a su supervisor.' });
    expect(d).toEqual({ tono: 'error', texto: 'La visita está asignada a otro técnico. Avise a su supervisor.' });
  });

  it('operaciones apartadas (FAILED) se informan con la opción de reintentar, nunca como "Todo enviado"', () => {
    const res = resumirSincronizacion({
      sincronizando: false,
      colaEnvioPendiente: false,
      ultimaPasada: new Date(2026, 10, 30, 9, 5).toISOString(),
      resultados: {},
      operacionesFallidas: 3,
    });
    expect(res).toEqual({
      tono: 'error',
      texto: '3 datos no se pudieron enviar y siguen guardados en el teléfono. Toque "Reintentar".',
    });
  });
});
