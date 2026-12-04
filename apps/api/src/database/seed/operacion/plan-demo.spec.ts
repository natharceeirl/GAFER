import { estadoVisitaDe, TIPOS_DISPOSITIVO } from '@gafer/contracts';
import {
  auraEsperada,
  informesACertificar,
  destinoDocumento,
  estadoEstacion,
  estadoFisicoEstacion,
  instanteLima,
  marcaVisita,
  momentosTransiciones,
  sumarDias,
  sumarMinutos,
  tipoDispositivoEstacion,
  uuidDeterminista,
} from './plan-demo';

describe('plan-demo (planificación del seed de operación)', () => {
  it('suma días cruzando meses y años', () => {
    expect(sumarDias('2026-12-03', -150)).toBe('2026-07-06');
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('convierte fecha y hora de Lima a UTC', () => {
    expect(instanteLima('2026-12-03', '20:30')).toBe('2026-12-04T01:30:00.000Z');
  });

  it('suma minutos a una hora sin pasar de 23:59', () => {
    expect(sumarMinutos('08:00', 110)).toBe('09:50');
    expect(sumarMinutos('23:30', 90)).toBe('23:59');
  });

  it('el UUID determinista es v4 válido y estable por clave', () => {
    const a = uuidDeterminista('visita-1');
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuidDeterminista('visita-1')).toBe(a);
    expect(uuidDeterminista('visita-2')).not.toBe(a);
  });

  it('marca las visitas con una etiqueta reconocible', () => {
    expect(marcaVisita('drt-pampa-v1')).toBe('[SEED-OP:drt-pampa-v1]');
  });

  it('la instalación nunca registra consumo y los patrones dan auras variadas con al menos una ROJA', () => {
    const auras = Array.from({ length: 8 }, (_, n) => {
      const estados = Array.from({ length: 6 }, (_, v) => estadoEstacion(n + 1, v));
      expect(estados[0]).toBe('SIN_ACTIVIDAD');
      return auraEsperada(estados);
    });
    expect(auras).toEqual(['ROJO', 'ROJO', 'NARANJA', 'SIN_COLOR', 'SIN_COLOR', 'VERDE', 'SIN_COLOR', 'VERDE']);
  });

  it('la rotación desplaza los patrones entre proyectos', () => {
    expect(estadoEstacion(1, 2, 1)).toBe(estadoEstacion(2, 2, 0));
    expect(estadoEstacion(8, 3, 1)).toBe(estadoEstacion(1, 3, 0));
  });

  it('registra estaciones sin acceso y extraviadas en algún momento', () => {
    const vistos = new Set(Array.from({ length: 6 }, (_, v) => estadoEstacion(7, v)));
    expect(vistos).toEqual(new Set(['SIN_ACTIVIDAD', 'SIN_ACCESO', 'EXTRAVIADA']));
  });

  it('cada plano tiene mayoría de cebo raticida y al menos una trampa de cada tipo, en cualquier rotación', () => {
    for (let rotacion = 0; rotacion < 8; rotacion++) {
      const tipos = Array.from({ length: 8 }, (_, n) => tipoDispositivoEstacion(n + 1, rotacion));
      expect(new Set(tipos)).toEqual(new Set(TIPOS_DISPOSITIVO));
      expect(tipos.filter((t) => t === 'CEBO_RATICIDA').length).toBeGreaterThan(4);
    }
  });

  it('la rotación desplaza también el tipo de dispositivo entre planos', () => {
    expect(tipoDispositivoEstacion(1, 3)).toBe(tipoDispositivoEstacion(4, 0));
    expect(tipoDispositivoEstacion(4, 0)).not.toBe(tipoDispositivoEstacion(4, 1));
  });

  it('la instalación siempre deja la estación en buenas condiciones', () => {
    for (let n = 1; n <= 8; n++) expect(estadoFisicoEstacion(n, 0)).toBe('BUENAS_CONDICIONES');
  });

  it('las estaciones sin acceso o extraviadas quedan en malas condiciones', () => {
    for (let n = 1; n <= 8; n++) {
      for (let v = 0; v < 6; v++) {
        const estado = estadoEstacion(n, v);
        if (estado === 'SIN_ACCESO' || estado === 'EXTRAVIADA') expect(estadoFisicoEstacion(n, v)).toBe('MALAS_CONDICIONES');
      }
    }
  });

  it('el cebo en mal estado solo se cambia en cebos raticidas y sin consumo', () => {
    for (let rotacion = 0; rotacion < 8; rotacion++) {
      for (let n = 1; n <= 8; n++) {
        for (let v = 1; v < 6; v++) {
          const estado = estadoEstacion(n, v, rotacion);
          if (estado !== 'SIN_ACTIVIDAD' || estadoFisicoEstacion(n, v, rotacion) !== 'MALAS_CONDICIONES') continue;
          expect(tipoDispositivoEstacion(n, rotacion)).toBe('CEBO_RATICIDA');
        }
      }
    }
  });

  it('a lo largo de las visitas aparecen los 4 estados de la leyenda de GAFER en cada plano', () => {
    for (let rotacion = 0; rotacion < 8; rotacion++) {
      const vistos = new Set<string>();
      for (let n = 1; n <= 8; n++) {
        for (let v = 0; v < 6; v++) {
          const estado = estadoEstacion(n, v, rotacion);
          vistos.add(
            estadoVisitaDe(
              v === 0 ? null : { huboConsumo: estado === 'CON_CONSUMO', estadoEstacion: estado, estadoFisico: estadoFisicoEstacion(n, v, rotacion) },
            ),
          );
        }
      }
      expect(vistos).toEqual(new Set(['SIN_ACTIVIDAD', 'CON_ACTIVIDAD', 'SIN_INSPECCION', 'CAMBIO_CEBO']));
    }
  });

  it('el destino del documento depende de la antigüedad salvo los casos especiales', () => {
    expect(destinoDocumento(0)).toBe('EN_REVISION');
    expect(destinoDocumento(9)).toBe('EN_REVISION');
    expect(destinoDocumento(10)).toBe('APROBADO');
    expect(destinoDocumento(40)).toBe('ENVIADO');
    expect(destinoDocumento(30, 'OBSERVADO')).toBe('OBSERVADO');
  });

  it('las transiciones quedan en orden, las del cierre juntas y ninguna después del tope', () => {
    const cierre = '2026-11-01T15:00:00.000Z';
    const tope = '2026-11-03T12:00:00.000Z';
    const m = momentosTransiciones(6, cierre, tope);

    expect(m).toHaveLength(6);
    expect([...m].sort()).toEqual(m);
    expect(m.slice(0, 3)).toEqual(['2026-11-01T15:00:00.000Z', '2026-11-01T15:00:01.000Z', '2026-11-01T15:00:02.000Z']);
    m.forEach((t) => expect(t < tope).toBe(true));
  });

  it('certifica el informe más reciente de cada servicio, de los más recientes a los más antiguos, hasta el tope', () => {
    const filas = [
      { informeId: 'a-viejo', servicioId: 'a', fecha: '2026-09-01' },
      { informeId: 'a-nuevo', servicioId: 'a', fecha: '2026-11-01' },
      { informeId: 'b', servicioId: 'b', fecha: '2026-10-15' },
      { informeId: 'c', servicioId: 'c', fecha: '2026-11-20' },
    ];
    expect(informesACertificar(filas, 10)).toEqual(['c', 'a-nuevo', 'b']);
    expect(informesACertificar(filas, 2)).toEqual(['c', 'a-nuevo']);
    expect(informesACertificar([], 5)).toEqual([]);
  });
});
