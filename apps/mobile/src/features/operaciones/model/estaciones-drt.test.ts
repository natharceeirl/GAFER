import { describe, it, expect } from 'vitest';
import {
  calcularConsumoGramos,
  crearEstacionDrt,
  aplicarPrimeraVisita,
  actualizarConsumoEstacion,
  actualizarEstadoEstacion,
  actualizarCantidadGramosEstacion,
  actualizarEstadoFisicoEstacion,
  actualizarCausaEstadoFisicoEstacion,
  copiarCeboALote,
  erroresPorCampoEstacion,
  validarEstacionesPlanilla,
  construirPayloadEstacionSync,
  generarOperacionesSyncEstaciones,
  PORCENTAJES_CONSUMO,
  PORCENTAJES_CON_CONSUMO,
  tipoDispositivoEnPlanilla,
  esTrampa,
  cambiarTipoDispositivoEstacion,
} from './estaciones-drt';
import {
  OperacionSyncSchema,
  PayloadEstacionSyncSchema,
} from '@gafer/contracts';

/** Estación con todo lo que el técnico debe declarar; las pruebas parten de aquí en lugar de valores de fábrica. */
function estacionCompleta(numero: number, config: Parameters<typeof crearEstacionDrt>[1] = {}) {
  return crearEstacionDrt(numero, {
    tipoCebo: 'BLOQUE_10G',
    cantidadGramos: 20,
    lote: 'L-TEST-01',
    vencimiento: '2027-06-30',
    estadoFisico: 'BUENAS_CONDICIONES',
    ...config,
  });
}

describe('Estaciones DRT (§5.1, GAF-35)', () => {
  describe('calcularConsumoGramos', () => {
    it('calcula los gramos consumidos para cada porcentaje permitido (0, 25, 50, 75, 100)', () => {
      const gramosBase = 20;
      expect(calcularConsumoGramos(gramosBase, 0)).toBe(0);
      expect(calcularConsumoGramos(gramosBase, 25)).toBe(5);
      expect(calcularConsumoGramos(gramosBase, 50)).toBe(10);
      expect(calcularConsumoGramos(gramosBase, 75)).toBe(15);
      expect(calcularConsumoGramos(gramosBase, 100)).toBe(20);
    });

    it('redondea correctamente decimales si la dosis base produce fracciones', () => {
      const gramosBase = 15;
      expect(calcularConsumoGramos(gramosBase, 25)).toBe(3.75);
      expect(calcularConsumoGramos(gramosBase, 50)).toBe(7.5);
      expect(calcularConsumoGramos(gramosBase, 75)).toBe(11.25);
    });

    it('devuelve 0 si la dosis base o el porcentaje es 0 o negativo', () => {
      expect(calcularConsumoGramos(0, 50)).toBe(0);
      expect(calcularConsumoGramos(-10, 50)).toBe(0);
    });
  });

  describe('crearEstacionDrt', () => {
    it('crea una estación sin cebo, lote, vencimiento ni estado físico inventados (los declara el técnico)', () => {
      const est = crearEstacionDrt(1);
      expect(est.numero).toBe(1);
      expect(est.estado).toBe('SIN_ACTIVIDAD');
      expect(est.tipoCebo).toBeUndefined();
      expect(est.cantidadGramos).toBeUndefined();
      expect(est.lote).toBe('');
      expect(est.vencimiento).toBeUndefined();
      expect(est.estadoFisico).toBeUndefined();
      expect(est.huboConsumo).toBe(false);
      expect(est.porcentajeConsumo).toBe(0);
      expect(est.consumoGramos).toBe(0);
      expect(est.repuestoGramos).toBe(0);
      expect(est.cantidadReposicion).toBe(0);
      expect(est.esInstalacion).toBe(false);
    });

    it('una estación recién creada no pasa la validación hasta que se declaran cebo, lote, vencimiento y estado físico', () => {
      const r = validarEstacionesPlanilla([crearEstacionDrt(1)]);
      expect(r.valido).toBe(false);
      expect(r.errores.join(' ')).toMatch(/tipo de cebo/);
      expect(r.errores.join(' ')).toMatch(/lote/);
      expect(r.errores.join(' ')).toMatch(/vencimiento/);
      expect(r.errores.join(' ')).toMatch(/estado físico/);
    });

    it('permite sobreescribir valores iniciales con config personalizada', () => {
      const est = crearEstacionDrt(5, {
        tipoCebo: 'PASTA',
        cantidadGramos: 15,
        lote: 'L-GAF-99',
        vencimiento: '2027-05-01',
      });
      expect(est.numero).toBe(5);
      expect(est.tipoCebo).toBe('PASTA');
      expect(est.cantidadGramos).toBe(15);
      expect(est.lote).toBe('L-GAF-99');
      expect(est.vencimiento).toBe('2027-05-01');
    });
  });

  describe('aplicarPrimeraVisita', () => {
    it('en primera visita (instalación), marca esInstalacion, no evalúa consumo y usa ceboDefecto solo para campos faltantes', () => {
      const estaciones = [
        { numero: 1, estado: 'CON_CONSUMO' as const, huboConsumo: true, porcentajeConsumo: 50 as const, consumoGramos: 10 },
        { numero: 2, estado: 'CON_CONSUMO' as const, huboConsumo: true, porcentajeConsumo: 25 as const, consumoGramos: 5 },
      ];

      const resultado = aplicarPrimeraVisita(estaciones, true, {
        tipoCebo: 'BLOQUE_10G',
        cantidadGramos: 20,
        lote: 'LOTE-INSTALACION',
        vencimiento: '2026-12-31',
      });

      expect(resultado).toHaveLength(2);
      for (const est of resultado) {
        expect(est.esInstalacion).toBe(true);
        expect(est.huboConsumo).toBe(false);
        expect(est.porcentajeConsumo).toBe(0);
        expect(est.consumoGramos).toBe(0);
        expect(est.repuestoGramos).toBe(0);
        expect(est.cantidadReposicion).toBe(0);
        expect(est.estado).toBe('SIN_ACTIVIDAD');
        expect(est.tipoCebo).toBe('BLOQUE_10G');
        expect(est.cantidadGramos).toBe(20);
        expect(est.lote).toBe('LOTE-INSTALACION');
        // El estado físico no se inventa: queda sin declarar hasta que el técnico lo elija.
        expect(est.estadoFisico).toBeUndefined();
      }
    });

    it('preserva tipoCebo, cantidadGramos, lote y vencimiento personalizados de cada estación al activar primera visita (F4)', () => {
      const estaciones = [
        estacionCompleta(1, {
          tipoCebo: 'PASTA',
          cantidadGramos: 40,
          lote: 'L-PASTA-99',
          vencimiento: '2027-08-15',
          huboConsumo: true,
          porcentajeConsumo: 50,
          consumoGramos: 20,
        }),
        estacionCompleta(2, {
          tipoCebo: 'PELLETS',
          cantidadGramos: 30,
          lote: 'L-PELLET-02',
          vencimiento: '2027-09-01',
        }),
      ];

      const resultado = aplicarPrimeraVisita(estaciones, true, {
        tipoCebo: 'BLOQUE_10G',
        cantidadGramos: 20,
        lote: 'LOTE-DEFECTO',
        vencimiento: '2026-12-31',
      });

      expect(resultado[0].esInstalacion).toBe(true);
      expect(resultado[0].huboConsumo).toBe(false);
      expect(resultado[0].consumoGramos).toBe(0);
      expect(resultado[0].tipoCebo).toBe('PASTA');
      expect(resultado[0].cantidadGramos).toBe(40);
      expect(resultado[0].lote).toBe('L-PASTA-99');
      expect(resultado[0].vencimiento).toBe('2027-08-15');

      expect(resultado[1].tipoCebo).toBe('PELLETS');
      expect(resultado[1].cantidadGramos).toBe(30);
      expect(resultado[1].lote).toBe('L-PELLET-02');
      expect(resultado[1].vencimiento).toBe('2027-09-01');
    });

    it('en visitas regulares (esPrimera = false), marca esInstalacion = false', () => {
      const estaciones = [estacionCompleta(1, { esInstalacion: true })];
      const resultado = aplicarPrimeraVisita(estaciones, false);
      expect(resultado[0].esInstalacion).toBe(false);
    });
  });

  describe('actualizarConsumoEstacion', () => {
    it('cuando huboConsumo es false, resetea porcentajes y gramos a 0', () => {
      const estPrevia = estacionCompleta(1, {
        huboConsumo: true,
        porcentajeConsumo: 50,
        consumoGramos: 10,
        repuestoGramos: 10,
        estado: 'CON_CONSUMO',
      });

      const actualizada = actualizarConsumoEstacion(estPrevia, false);
      expect(actualizada.huboConsumo).toBe(false);
      expect(actualizada.porcentajeConsumo).toBe(0);
      expect(actualizada.consumoGramos).toBe(0);
      expect(actualizada.repuestoGramos).toBe(0);
      expect(actualizada.cantidadReposicion).toBe(0);
      expect(actualizada.estado).toBe('SIN_ACTIVIDAD');
    });

    it('cuando porcentaje es 0 aunque huboConsumo sea true, normaliza a sin consumo (F2)', () => {
      const estPrevia = actualizarConsumoEstacion(estacionCompleta(1, { cantidadGramos: 20 }), true, 50);
      const actualizada = actualizarConsumoEstacion(estPrevia, true, 0);

      expect(actualizada.huboConsumo).toBe(false);
      expect(actualizada.porcentajeConsumo).toBe(0);
      expect(actualizada.consumoGramos).toBe(0);
      expect(actualizada.repuestoGramos).toBe(0);
      expect(actualizada.cantidadReposicion).toBe(0);
      expect(actualizada.estado).toBe('SIN_ACTIVIDAD');
    });

    it('cuando huboConsumo es true, calcula gramos consumidos y reposición al porcentaje indicado', () => {
      const estPrevia = estacionCompleta(1, { cantidadGramos: 40 });
      const actualizada = actualizarConsumoEstacion(estPrevia, true, 75);

      expect(actualizada.huboConsumo).toBe(true);
      expect(actualizada.porcentajeConsumo).toBe(75);
      expect(actualizada.consumoGramos).toBe(30);
      expect(actualizada.repuestoGramos).toBe(30);
      expect(actualizada.cantidadReposicion).toBe(30);
      expect(actualizada.estado).toBe('CON_CONSUMO');
    });
  });

  describe('actualizarEstadoEstacion (F2)', () => {
    it('al cambiar una estación con consumo a SIN_ACCESO, EXTRAVIADA o SIN_ACTIVIDAD limpia huboConsumo y gramos', () => {
      const conConsumo = actualizarConsumoEstacion(estacionCompleta(1, { cantidadGramos: 20 }), true, 50);
      expect(conConsumo.consumoGramos).toBe(10);

      for (const estadoDestino of ['SIN_ACCESO', 'EXTRAVIADA', 'SIN_ACTIVIDAD'] as const) {
        const res = actualizarEstadoEstacion(conConsumo, estadoDestino);
        expect(res.estado).toBe(estadoDestino);
        expect(res.huboConsumo).toBe(false);
        expect(res.porcentajeConsumo).toBe(0);
        expect(res.consumoGramos).toBe(0);
        expect(res.repuestoGramos).toBe(0);
        expect(res.cantidadReposicion).toBe(0);
      }
    });

    it('al seleccionar CON_CONSUMO desde SIN_ACTIVIDAD habilita huboConsumo y asigna porcentaje inicial 25%', () => {
      const inicial = estacionCompleta(1, { cantidadGramos: 20 });
      const res = actualizarEstadoEstacion(inicial, 'CON_CONSUMO');

      expect(res.estado).toBe('CON_CONSUMO');
      expect(res.huboConsumo).toBe(true);
      expect(res.porcentajeConsumo).toBe(25);
      expect(res.consumoGramos).toBe(5);
      expect(res.repuestoGramos).toBe(5);
      expect(res.cantidadReposicion).toBe(5);
    });
  });

  describe('actualizarCantidadGramosEstacion (F1)', () => {
    it('recalcula consumoGramos, repuestoGramos y cantidadReposicion al cambiar gramos base', () => {
      const est = actualizarConsumoEstacion(estacionCompleta(1, { cantidadGramos: 20 }), true, 50);
      expect(est.consumoGramos).toBe(10);
      expect(est.cantidadReposicion).toBe(10);

      const actualizada = actualizarCantidadGramosEstacion(est, 40);
      expect(actualizada.cantidadGramos).toBe(40);
      expect(actualizada.consumoGramos).toBe(20);
      expect(actualizada.repuestoGramos).toBe(20);
      expect(actualizada.cantidadReposicion).toBe(20);
    });
  });

  describe('actualizarEstadoFisicoEstacion', () => {
    it('actualiza el estado físico y las observaciones asociadas', () => {
      const est = estacionCompleta(1);
      const conDanio = actualizarEstadoFisicoEstacion(
        est,
        'MALAS_CONDICIONES',
        'Tapa rota por montacarga',
      );

      expect(conDanio.estadoFisico).toBe('MALAS_CONDICIONES');
      expect(conDanio.observaciones).toBe('Tapa rota por montacarga');
    });

    it('volver a buenas condiciones quita la causa de las malas (§5.1)', () => {
      const mala = actualizarCausaEstadoFisicoEstacion(actualizarEstadoFisicoEstacion(estacionCompleta(1), 'MALAS_CONDICIONES'), 'Agua');
      expect(mala.causaEstadoFisico).toBe('Agua');
      expect(actualizarCausaEstadoFisicoEstacion(mala, undefined).causaEstadoFisico).toBeUndefined();
      expect(actualizarEstadoFisicoEstacion(mala, 'BUENAS_CONDICIONES').causaEstadoFisico).toBeUndefined();
    });

    it('de «Malo» a «Bueno» borra lo repuesto por el mal estado; con consumo lo conserva', () => {
      const mala = { ...estacionCompleta(1), estadoFisico: 'MALAS_CONDICIONES' as const, repuestoGramos: 20, cantidadReposicion: 20 };
      expect(actualizarEstadoFisicoEstacion(mala, 'BUENAS_CONDICIONES')).toMatchObject({ repuestoGramos: 0, cantidadReposicion: 0 });
      expect(actualizarEstadoFisicoEstacion(mala, 'MALAS_CONDICIONES')).toMatchObject({ cantidadReposicion: 20 });
      const conConsumo = { ...actualizarConsumoEstacion(estacionCompleta(1), true, 50), estadoFisico: 'MALAS_CONDICIONES' as const };
      expect(actualizarEstadoFisicoEstacion(conConsumo, 'BUENAS_CONDICIONES')).toMatchObject({ cantidadReposicion: 10 });
    });

    it('la causa viaja en el payload solo con malas condiciones', () => {
      const mala = actualizarCausaEstadoFisicoEstacion(actualizarEstadoFisicoEstacion(estacionCompleta(1), 'MALAS_CONDICIONES', 'Húmeda'), 'Agua');
      expect(construirPayloadEstacionSync(mala).causaEstadoFisico).toBe('Agua');
      expect(construirPayloadEstacionSync({ ...mala, estadoFisico: 'BUENAS_CONDICIONES' }).causaEstadoFisico).toBeUndefined();
    });
  });

  describe('copiarCeboALote', () => {
    it('propaga cebo, lote y vencimiento a todas las estaciones de la planilla', () => {
      const estaciones = [estacionCompleta(1), estacionCompleta(2), estacionCompleta(3)];

      const actualizadas = copiarCeboALote(estaciones, {
        tipoCebo: 'PELLETS',
        cantidadGramos: 30,
        lote: 'L-2026-X1',
        vencimiento: '2027-01-15',
      });

      for (const est of actualizadas) {
        expect(est.tipoCebo).toBe('PELLETS');
        expect(est.cantidadGramos).toBe(30);
        expect(est.lote).toBe('L-2026-X1');
        expect(est.vencimiento).toBe('2027-01-15');
      }
    });

    it('no aplica la formulación de cebo a las trampas', () => {
      const trampa = crearEstacionDrt(2, { tipoDispositivo: 'TRAMPA_GOMA' });
      const [cebo, sinCambio] = copiarCeboALote([estacionCompleta(1), trampa], {
        tipoCebo: 'PELLETS',
        cantidadGramos: 30,
        lote: 'L-2026-X1',
        vencimiento: '2027-01-15',
      });
      expect(cebo.tipoCebo).toBe('PELLETS');
      expect(sinCambio).toMatchObject({ tipoCebo: undefined, lote: '', vencimiento: undefined });
    });

    it('recalcula gramos consumidos en estaciones que ya tenían consumo', () => {
      const estaciones = [
        actualizarConsumoEstacion(estacionCompleta(1, { cantidadGramos: 20 }), true, 50), // Consumo era 10g
      ];

      const actualizadas = copiarCeboALote(estaciones, {
        tipoCebo: 'BLOQUE_10G',
        cantidadGramos: 40,
        lote: 'L-NUEVO',
        vencimiento: '2027-01-15',
      });

      expect(actualizadas[0].cantidadGramos).toBe(40);
      expect(actualizadas[0].consumoGramos).toBe(20); // 50% de 40g = 20g
      expect(actualizadas[0].cantidadReposicion).toBe(20);
    });
  });

  describe('validarEstacionesPlanilla', () => {
    it('pasa exitosamente para estaciones bien configuradas en primera visita', () => {
      const estaciones = [
        estacionCompleta(1, { esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', estadoFisico: 'BUENAS_CONDICIONES' }),
        estacionCompleta(2, { esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', estadoFisico: 'BUENAS_CONDICIONES' }),
      ];

      const res = validarEstacionesPlanilla(estaciones, true);
      expect(res.valido).toBe(true);
      expect(res.errores).toHaveLength(0);
    });

    it('pasa exitosamente para estaciones en visita regular con consumo registrado', () => {
      const estaciones = [
        actualizarConsumoEstacion(estacionCompleta(1), false),
        actualizarConsumoEstacion(estacionCompleta(2), true, 50),
      ];

      const res = validarEstacionesPlanilla(estaciones, false);
      expect(res.valido).toBe(true);
      expect(res.errores).toHaveLength(0);
    });

    it('falla si la planilla está vacía', () => {
      const res = validarEstacionesPlanilla([]);
      expect(res.valido).toBe(false);
      expect(res.errores[0]).toContain('al menos una estación');
    });

    it('falla si falta tipo de cebo, lote o vencimiento', () => {
      const estIncompleta = {
        ...estacionCompleta(1),
        tipoCebo: '',
        lote: '',
        vencimiento: 'fecha-invalida',
      };

      const res = validarEstacionesPlanilla([estIncompleta], false);
      expect(res.valido).toBe(false);
      expect(res.errores.some((e) => e.includes('tipo de cebo'))).toBe(true);
      expect(res.errores.some((e) => e.includes('lote'))).toBe(true);
      expect(res.errores.some((e) => e.includes('fecha de vencimiento válida'))).toBe(true);
    });

    it('falla si estadoFisico es MALAS_CONDICIONES y no tiene observaciones', () => {
      const estSinObs = estacionCompleta(1, {
        estadoFisico: 'MALAS_CONDICIONES',
        observaciones: '',
      });

      const res = validarEstacionesPlanilla([estSinObs], false);
      expect(res.valido).toBe(false);
      expect(res.errores.some((e) => e.includes('detallar el daño en observaciones'))).toBe(true);
    });

    it('falla si la estación está EXTRAVIADA o SIN_ACCESO y no tiene observaciones', () => {
      const estSinObs = estacionCompleta(1, {
        estado: 'SIN_ACCESO',
        observaciones: '',
      });

      const res = validarEstacionesPlanilla([estSinObs], false);
      expect(res.valido).toBe(false);
      expect(res.errores.some((e) => e.includes('motivo en observaciones'))).toBe(true);
    });

    it('rechaza contradicciones entre estado de estación y consumo o porcentaje 0% (F2)', () => {
      expect(PORCENTAJES_CONSUMO).toContain(0);
      expect(PORCENTAJES_CON_CONSUMO).not.toContain(0);

      const sinAccesoConConsumo = estacionCompleta(1, {
        estado: 'SIN_ACCESO',
        huboConsumo: true,
        porcentajeConsumo: 50,
        consumoGramos: 10,
        observaciones: 'Candado cerrado',
      });
      const res1 = validarEstacionesPlanilla([sinAccesoConConsumo], false);
      expect(res1.valido).toBe(false);
      expect(res1.errores.some((e) => e.includes('incompatible con registro de consumo'))).toBe(true);

      const conConsumoSinFlag = estacionCompleta(2, {
        estado: 'CON_CONSUMO',
        huboConsumo: false,
        porcentajeConsumo: 0,
      });
      const res2 = validarEstacionesPlanilla([conConsumoSinFlag], false);
      expect(res2.valido).toBe(false);
      expect(res2.errores.some((e) => e.includes('«Con consumo» requiere confirmar el consumo'))).toBe(true);

      const consumoCeroPorciento = estacionCompleta(3, {
        estado: 'CON_CONSUMO',
        huboConsumo: true,
        porcentajeConsumo: 0,
        consumoGramos: 0,
      });
      const res3 = validarEstacionesPlanilla([consumoCeroPorciento], false);
      expect(res3.valido).toBe(false);
      expect(res3.errores.some((e) => e.includes('porcentaje mayor a 0%'))).toBe(true);
    });
  });

  describe('construirPayloadEstacionSync y generarOperacionesSyncEstaciones (F3)', () => {
    it('genera operaciones sync válidas que satisfacen OperacionSyncSchema y PayloadEstacionSyncSchema', () => {
      const servicioId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
      const tecnicoId = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
      const estaciones = [
        estacionCompleta(1, {
          tipoCebo: 'BLOQUE_10G',
          cantidadGramos: 20,
          lote: 'L-2024-01',
          vencimiento: '2026-10-10',
          huboConsumo: false,
          porcentajeConsumo: 0,
          estadoFisico: 'BUENAS_CONDICIONES',
        }),
        actualizarConsumoEstacion(
          estacionCompleta(2, {
            tipoCebo: 'BLOQUE_10G',
            cantidadGramos: 20,
            lote: 'L-2024-01',
            vencimiento: '2026-10-10',
          }),
          true,
          50,
        ),
      ];

      const operaciones = generarOperacionesSyncEstaciones(servicioId, tecnicoId, estaciones);
      expect(operaciones).toHaveLength(2);

      for (const op of operaciones) {
        expect(() => OperacionSyncSchema.parse(op)).not.toThrow();
        expect(op.tipo).toBe('REGISTRO_ESTACION');
        expect(op.agregadoId).toBe(servicioId);
        expect(op.actorId).toBe(tecnicoId);
        expect(() => PayloadEstacionSyncSchema.parse(op.payload)).not.toThrow();
      }

      // Validar detalles de la estación con consumo
      const payloadEst2 = operaciones[1].payload as any;
      expect(payloadEst2.numeroEstacion).toBe(2);
      expect(payloadEst2.huboConsumo).toBe(true);
      expect(payloadEst2.porcentajeConsumo).toBe(50);
      expect(payloadEst2.consumoGramos).toBe(10);
      expect(payloadEst2.cantidadReposicion).toBe(10);
      expect(payloadEst2.colorIcono).toBe('ROJO');
      expect(payloadEst2.colorAura).toBeUndefined();
    });

    it('no deriva colorAura de estadoFisico y alinea colorIcono cuando huboConsumo viene undefined con estado CON_CONSUMO (F3)', () => {
      const primeraVisitaMalaCond = construirPayloadEstacionSync(
        estacionCompleta(1, {
          esInstalacion: true,
          estadoFisico: 'MALAS_CONDICIONES',
          observaciones: 'Carcasa rajada',
        }),
        true,
      );
      expect(primeraVisitaMalaCond.huboConsumo).toBe(false);
      expect(primeraVisitaMalaCond.colorIcono).toBe('VERDE');
      expect(primeraVisitaMalaCond.colorAura).toBe('SIN_COLOR');

      const regularMalaCond = construirPayloadEstacionSync(
        estacionCompleta(2, {
          esInstalacion: false,
          huboConsumo: false,
          estadoFisico: 'MALAS_CONDICIONES',
          observaciones: 'Tapa suelta',
        }),
        false,
      );
      expect(regularMalaCond.colorIcono).toBe('VERDE');
      expect(regularMalaCond.colorAura).toBeUndefined();

      // Si huboConsumo viene undefined pero estado es CON_CONSUMO, ambos huboConsumo y colorIcono deben coincidir
      const conConsumoFallback = construirPayloadEstacionSync(
        {
          numero: 3,
          estado: 'CON_CONSUMO',
          consumoGramos: 10,
          repuestoGramos: 10,
        },
        false,
      );
      expect(conConsumoFallback.huboConsumo).toBe(true);
      expect(conConsumoFallback.colorIcono).toBe('ROJO');
      expect(conConsumoFallback.colorAura).toBeUndefined();
    });
  });

  describe('metadatos LWW en mutadores de estaciones (PR37-F5)', () => {
    it('asigna actualizadoEn y actualizadoPor al mutar estado, consumo, gramos, estado físico o replicar cebo', () => {
      const base = crearEstacionDrt(1, { cantidadGramos: 20 });
      expect(base.actualizadoEn).toBeUndefined();

      const meta = { actualizadoEn: '2026-11-03T10:15:00.000Z', actualizadoPor: 'Juan Perez' };
      const conConsumo = actualizarConsumoEstacion(base, true, 50, meta);
      expect(conConsumo.actualizadoEn).toBe(meta.actualizadoEn);
      expect(conConsumo.actualizadoPor).toBe('Juan Perez');

      const conEstado = actualizarEstadoEstacion(conConsumo, 'SIN_ACCESO', {
        actualizadoEn: '2026-11-03T10:20:00.000Z',
        actualizadoPor: 'Pedro Gomez',
      });
      expect(conEstado.actualizadoEn).toBe('2026-11-03T10:20:00.000Z');
      expect(conEstado.actualizadoPor).toBe('Pedro Gomez');

      const conGramos = actualizarCantidadGramosEstacion(base, 40, meta);
      expect(conGramos.actualizadoEn).toBe(meta.actualizadoEn);
      expect(conGramos.actualizadoPor).toBe('Juan Perez');

      const conFisico = actualizarEstadoFisicoEstacion(base, 'MALAS_CONDICIONES', 'Rota', meta);
      expect(conFisico.actualizadoEn).toBe(meta.actualizadoEn);
      expect(conFisico.actualizadoPor).toBe('Juan Perez');

      const replicadas = copiarCeboALote(
        [base],
        { tipoCebo: 'PASTA', cantidadGramos: 30, lote: 'L-1', vencimiento: '2027-01-01' },
        meta,
      );
      expect(replicadas[0].actualizadoEn).toBe(meta.actualizadoEn);
      expect(replicadas[0].actualizadoPor).toBe('Juan Perez');
    });
  });

  describe('campos del Mapa Murino en el sync (GAF-62)', () => {
    const PLANO = 'b1111111-1111-4111-8111-111111111111';

    it('envía planoId, posicionEnImagen, tipo de estación y retiro solo cuando el técnico los declaró, sin X/Y manual', () => {
      const completa = construirPayloadEstacionSync({
        ...estacionCompleta(1, { planoId: PLANO, posicion: { x: 120, y: 80 }, tipoEstacion: 'TRAMPA_MECANICA', retirada: true }),
        posicionEnImagen: { x: 0.25, y: 0.75 },
        estacionId: 'c2222222-2222-4222-8222-222222222222',
      });
      expect(completa).toMatchObject({
        planoId: PLANO,
        posicionEnImagen: { x: 0.25, y: 0.75 },
        estacionId: 'c2222222-2222-4222-8222-222222222222',
        tipoEstacion: 'TRAMPA_MECANICA',
        retirada: true,
      });
      // El servidor deriva la posición de cuadrícula: la X/Y manual del borrador ya no se envía.
      expect(completa).not.toHaveProperty('posicion');
      expect(PayloadEstacionSyncSchema.safeParse(completa).success).toBe(true);

      const sinMapa = construirPayloadEstacionSync(estacionCompleta(2));
      for (const campo of ['planoId', 'posicion', 'posicionEnImagen', 'estacionId', 'tipoEstacion', 'retirada']) {
        expect(sinMapa).not.toHaveProperty(campo);
      }
    });

    it('al instalar una estación sin tipo elegido la instala como cebo raticida (el servidor necesita un tipo para crearla)', () => {
      const sinTipo = estacionCompleta(1, { esInstalacion: true });
      expect(validarEstacionesPlanilla([sinTipo], true).valido).toBe(true);
      expect(construirPayloadEstacionSync(sinTipo, true)).toMatchObject({ tipoDispositivo: 'CEBO_RATICIDA' });
    });
  });

  describe('tipo de dispositivo (GAF-102)', () => {
    const META = { actualizadoEn: '2026-12-04T10:00:00.000Z', actualizadoPor: 'Juan Perez' };

    it('por defecto toma el tipo elegido, si no la forma anterior (círculo = cebo raticida), si no cebo raticida', () => {
      expect(tipoDispositivoEnPlanilla(crearEstacionDrt(1, { tipoDispositivo: 'TRAMPA_GOLPE' }))).toBe('TRAMPA_GOLPE');
      expect(tipoDispositivoEnPlanilla(crearEstacionDrt(1, { tipoEstacion: 'CEBO_RATICIDA' }))).toBe('CEBO_RATICIDA');
      expect(tipoDispositivoEnPlanilla(crearEstacionDrt(1))).toBe('CEBO_RATICIDA');
      // Un cuadrado anterior no dice de qué trampa se trata: queda sin elegir hasta que el técnico lo indique.
      expect(tipoDispositivoEnPlanilla(crearEstacionDrt(1, { tipoEstacion: 'TRAMPA_MECANICA' }))).toBeUndefined();
      expect(esTrampa(crearEstacionDrt(1, { tipoEstacion: 'TRAMPA_MECANICA' }))).toBe(false);
      expect(esTrampa(crearEstacionDrt(1, { tipoDispositivo: 'TRAMPA_CAPTURA' }))).toBe(true);
      expect(esTrampa(crearEstacionDrt(1))).toBe(false);
    });

    it('elegir un tipo guarda también la forma anterior y, para una trampa, limpia los gramos de consumo y reposición', () => {
      const conConsumo = actualizarConsumoEstacion(estacionCompleta(1), true, 50);
      const trampa = cambiarTipoDispositivoEstacion(conConsumo, 'TRAMPA_GOMA', META);
      expect(trampa).toMatchObject({
        tipoDispositivo: 'TRAMPA_GOMA',
        tipoEstacion: 'TRAMPA_MECANICA',
        // La actividad se conserva como captura; lo propio del cebo se limpia.
        estado: 'CON_CONSUMO',
        huboConsumo: true,
        porcentajeConsumo: 0,
        consumoGramos: 0,
        repuestoGramos: 0,
        cantidadReposicion: 0,
        actualizadoEn: META.actualizadoEn,
        actualizadoPor: 'Juan Perez',
      });

      const cebo = cambiarTipoDispositivoEstacion(estacionCompleta(1, { tipoEstacion: 'TRAMPA_MECANICA' }), 'CEBO_RATICIDA', META);
      expect(cebo).toMatchObject({ tipoDispositivo: 'CEBO_RATICIDA', tipoEstacion: 'CEBO_RATICIDA', cantidadGramos: 20 });
    });

    it('en una trampa, marcar captura no pide porcentaje ni calcula gramos', () => {
      const trampa = estacionCompleta(1, { tipoDispositivo: 'TRAMPA_GOLPE' });
      expect(actualizarEstadoEstacion(trampa, 'CON_CONSUMO')).toMatchObject({
        estado: 'CON_CONSUMO',
        huboConsumo: true,
        porcentajeConsumo: 0,
        consumoGramos: 0,
        cantidadReposicion: 0,
      });
      expect(actualizarConsumoEstacion(trampa, true, 50)).toMatchObject({ huboConsumo: true, porcentajeConsumo: 0, consumoGramos: 0 });
    });

    it('una trampa no exige cebo, gramos, lote, vencimiento ni porcentaje: el atrayente es opcional', () => {
      const captura = actualizarEstadoEstacion(
        estacionCompleta(1, { tipoDispositivo: 'TRAMPA_CAPTURA', cantidadGramos: undefined }),
        'CON_CONSUMO',
      );
      expect(validarEstacionesPlanilla([captura]).errores).toEqual([]);

      const vacia = crearEstacionDrt(2, { tipoDispositivo: 'TRAMPA_GOMA', estadoFisico: 'BUENAS_CONDICIONES' });
      expect(validarEstacionesPlanilla([vacia]).errores).toEqual([]);
    });

    it('el cebo raticida sigue exigiendo cebo, gramos, lote y vencimiento', () => {
      const vacia = crearEstacionDrt(2, { tipoDispositivo: 'CEBO_RATICIDA', estadoFisico: 'BUENAS_CONDICIONES' });
      expect(validarEstacionesPlanilla([vacia]).errores).toEqual([
        'Estación #2: Debe especificar el tipo de cebo.',
        'Estación #2: La cantidad en gramos instalada debe ser mayor a 0.',
        'Estación #2: Debe especificar el lote del cebo.',
        'Estación #2: Debe especificar una fecha de vencimiento válida (YYYY-MM-DD).',
      ]);
    });

    it('con captura marcada pero sin confirmarla, el mensaje habla de captura', () => {
      const trampa = { ...estacionCompleta(1, { tipoDispositivo: 'TRAMPA_GOMA' }), estado: 'CON_CONSUMO' as const, huboConsumo: false };
      expect(validarEstacionesPlanilla([trampa]).errores).toEqual([
        'Estación #1: Con captura requiere marcar que hubo captura en la trampa.',
      ]);
    });

    it('envía el tipo elegido y el estado de la planilla; una trampa no envía gramos de cebo ni porcentaje', () => {
      const trampa = actualizarEstadoEstacion(
        cambiarTipoDispositivoEstacion(estacionCompleta(1), 'TRAMPA_GOMA', META),
        'CON_CONSUMO',
      );
      const payload = construirPayloadEstacionSync(trampa);
      expect(payload).toMatchObject({
        tipoDispositivo: 'TRAMPA_GOMA',
        tipoEstacion: 'TRAMPA_MECANICA',
        estadoEstacion: 'CON_CONSUMO',
        huboConsumo: true,
        colorIcono: 'ROJO',
        // El atrayente viaja si el técnico lo indicó; una trampa no lleva gramos, lote ni vencimiento de cebo.
        tipoCebo: 'BLOQUE_10G',
      });
      for (const campo of ['porcentajeConsumo', 'consumoGramos', 'cantidadReposicion', 'cantidadGramos', 'lote', 'vencimiento']) {
        expect(payload).not.toHaveProperty(campo);
      }
      expect(PayloadEstacionSyncSchema.safeParse(payload).success).toBe(true);
    });

    it('una trampa sin atrayente (o con Ninguno) no envía tipo de cebo', () => {
      const sinAtrayente = crearEstacionDrt(1, { tipoDispositivo: 'TRAMPA_GOLPE', estadoFisico: 'BUENAS_CONDICIONES' });
      expect(construirPayloadEstacionSync(sinAtrayente)).not.toHaveProperty('tipoCebo');
      expect(construirPayloadEstacionSync({ ...sinAtrayente, tipoCebo: 'NINGUNO' })).not.toHaveProperty('tipoCebo');
    });

    it('en una visita regular no envía un tipo que el técnico no eligió (el servidor conserva el que ya tenía)', () => {
      const payload = construirPayloadEstacionSync(estacionCompleta(1, { estado: 'SIN_ACCESO', observaciones: 'Candado' }));
      expect(payload).not.toHaveProperty('tipoDispositivo');
      expect(payload.estadoEstacion).toBe('SIN_ACCESO');
    });

    it('un borrador anterior sin tipo de dispositivo sigue generando el mismo payload válido', () => {
      const anterior = estacionCompleta(1, { tipoEstacion: 'TRAMPA_MECANICA' });
      const conConsumo = actualizarConsumoEstacion(anterior, true, 50);
      const payload = construirPayloadEstacionSync(conConsumo);
      expect(payload).toMatchObject({ tipoEstacion: 'TRAMPA_MECANICA', porcentajeConsumo: 50, consumoGramos: 10, cantidadGramos: 20 });
      expect(payload).not.toHaveProperty('tipoDispositivo');
      expect(PayloadEstacionSyncSchema.safeParse(payload).success).toBe(true);
      // Instalada como cuadrado, viaja solo con la forma: el servidor la registra como trampa sin especificar.
      const instalada = construirPayloadEstacionSync(estacionCompleta(2, { esInstalacion: true, tipoEstacion: 'TRAMPA_MECANICA' }), true);
      expect(instalada).not.toHaveProperty('tipoDispositivo');
      expect(instalada.tipoEstacion).toBe('TRAMPA_MECANICA');
    });
  });
});

describe('erroresPorCampoEstacion según el tipo de dispositivo (GAF-102)', () => {
  it('cebo, gramos, lote y vencimiento son obligatorios solo para el cebo raticida', () => {
    const vacia = crearEstacionDrt(1, { estadoFisico: 'BUENAS_CONDICIONES' });
    expect(Object.keys(erroresPorCampoEstacion(vacia))).toEqual(['tipoCebo', 'cantidadGramos', 'lote', 'vencimiento']);
    for (const tipo of ['TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA'] as const) {
      expect(erroresPorCampoEstacion(cambiarTipoDispositivoEstacion(vacia, tipo))).toEqual({});
    }
  });

  it('una trampa con captura no pide porcentaje de consumo', () => {
    const trampa = cambiarTipoDispositivoEstacion(crearEstacionDrt(1, { estadoFisico: 'BUENAS_CONDICIONES' }), 'TRAMPA_CAPTURA');
    expect(erroresPorCampoEstacion(actualizarEstadoEstacion(trampa, 'CON_CONSUMO'))).toEqual({});
  });
});
