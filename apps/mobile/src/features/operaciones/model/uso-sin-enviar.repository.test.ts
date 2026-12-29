import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CerrarInspeccion } from '@gafer/contracts';
import { cerrarBaseDeDatos, inicializarBaseDeDatos, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { EnviosServicioRepository } from './envios-servicio.repository';
import { LotesDescargadosRepository } from './lotes-descargados.repository';
import { descontarUso } from './lotes-inventario';
import { UsoSinEnviarRepository } from './uso-sin-enviar.repository';

const TEC = 't1';
const SRV = 's-cerrado';
const VISITA = 'v-cerrada';
const cierre = (cantidad: number, lote = 'LT-1', unidad = 'L'): CerrarInspeccion =>
  ({ consumos: [{ insumoId: 'a', dosisAplicada: 'x', lote, cantidadUtilizada: cantidad, unidad }], equiposIds: [] }) as CerrarInspeccion;

describe('uso propio cerrado que el saldo descargado aún no refleja', () => {
  let envios: EnviosServicioRepository;
  const a = (hora: string) => vi.setSystemTime(new Date(`2026-12-28T${hora}:00Z`));

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    envios = new EnviosServicioRepository(obtenerBaseDeDatos(), TEC);
  });
  afterEach(async () => {
    vi.useRealTimers();
    await cerrarBaseDeDatos();
  });

  /** El teléfono descarga la agenda con este saldo del lote. */
  const descargar = async (hora: string, saldo: number, estadoCampo = 'PENDIENTE') => {
    a(hora);
    await obtenerBaseDeDatos().runAsync(
      `INSERT INTO agenda_cache (usuario_id, fecha, payload_json, actualizado_en) VALUES (?, '2026-12-28', ?, ?)
       ON CONFLICT(usuario_id, fecha) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [TEC, JSON.stringify({ visitas: [{ id: VISITA, estadoCampo, insumosAutorizados: [{ insumoId: 'a', lotesDisponibles: [{ lote: 'LT-1', cantidadDisponible: saldo, unidadMedida: 'L' }] }] }] }), new Date().toISOString()],
    );
  };
  const cerrarSinSenal = async (hora: string, datos = cierre(10)) => {
    a(hora);
    await envios.registrarAtencion(SRV, { usuarioId: TEC, visitaId: VISITA });
    await envios.registrarSeccionFinalizada(SRV, TEC, { quedanSeccionesAbiertas: false, datosCierre: datos });
  };
  const saldo = async (servicioAbierto = 's-otro') => {
    const descargados = await new LotesDescargadosRepository().obtener(TEC);
    const uso = await new UsoSinEnviarRepository().obtener(descargados, servicioAbierto);
    return descontarUso(descargados.get('a')!.lotes, uso.get('a'))![0];
  };

  it('resta lo cerrado que espera señal, y dice cuánto es', async () => {
    await descargar('08:00', 40);
    await cerrarSinSenal('09:00');
    expect(await saldo()).toMatchObject({ cantidadDisponible: 30, sinEnviar: 10 });
  });

  it('un servicio solo empezado no resta, ni el que se está atendiendo', async () => {
    await descargar('08:00', 40);
    await envios.registrarAtencion('s-abierto', { usuarioId: TEC, visitaId: null });
    expect(await saldo()).not.toHaveProperty('sinEnviar');
    await cerrarSinSenal('09:00');
    expect(await saldo(SRV)).not.toHaveProperty('sinEnviar');
  });

  it('enviado pero sin descarga nueva: sigue restando; con la descarga nueva manda el servidor y no se resta dos veces', async () => {
    await descargar('08:00', 40);
    await cerrarSinSenal('09:00');
    a('09:05');
    await envios.marcarCerrado(SRV);
    expect((await saldo()).cantidadDisponible).toBe(30);
    await descargar('09:06', 30, 'EN_REVISION');
    expect((await saldo()).cantidadDisponible).toBe(30);
    expect(await saldo()).not.toHaveProperty('sinEnviar');
  });

  it('reintentos fallidos no cambian lo restado, tampoco un cierre rechazado; descartarlo deja de restar', async () => {
    await descargar('08:00', 40);
    await cerrarSinSenal('09:00');
    await envios.registrarFalloCierre(SRV, 'Sin red');
    await envios.registrarFalloCierre(SRV, 'Sin red');
    expect((await saldo()).cantidadDisponible).toBe(30);
    await envios.registrarFalloCierre(SRV, 'No participa', true);
    expect((await saldo()).cantidadDisponible).toBe(30);
    await envios.reintentarCierre(SRV);
    expect((await saldo()).cantidadDisponible).toBe(30);
    await envios.registrarFalloCierre(SRV, 'No participa', true);
    await envios.descartarCierreRechazado(SRV);
    expect((await saldo()).cantidadDisponible).toBe(40);
  });

  it('el cierre llegó pero se perdió la respuesta: si la agenda ya trae la visita en revisión, no se resta otra vez', async () => {
    await descargar('08:00', 40);
    await cerrarSinSenal('09:00');
    await envios.registrarFalloCierre(SRV, 'Tiempo de espera agotado');
    await descargar('09:10', 30, 'EN_REVISION');
    expect((await saldo()).cantidadDisponible).toBe(30);
    a('09:11');
    await envios.marcarCerrado(SRV);
    expect((await saldo()).cantidadDisponible).toBe(30);
  });

  it('una corrección solo resta la diferencia con lo que el servidor ya descontó', async () => {
    await cerrarSinSenal('09:00');
    await envios.marcarCerrado(SRV);
    await descargar('10:00', 30, 'EN_CURSO');
    await envios.reabrirParaCorreccion(SRV, { usuarioId: TEC, inspeccionId: 'i', visitaId: null });
    expect((await saldo()).cantidadDisponible).toBe(30);
    a('11:00');
    await envios.registrarSeccionFinalizada(SRV, TEC, { quedanSeccionesAbiertas: false, datosCierre: cierre(12) });
    expect(await saldo()).toMatchObject({ cantidadDisponible: 28, sinEnviar: 2 });
  });

  it('en otro teléfono la corrección toma como ya descontado lo que envió el servidor', async () => {
    await descargar('10:00', 30, 'EN_CURSO');
    await envios.reabrirParaCorreccion(SRV, { usuarioId: TEC, inspeccionId: 'i', visitaId: null, datosEnviados: cierre(10) });
    a('11:00');
    await envios.registrarSeccionFinalizada(SRV, TEC, { quedanSeccionesAbiertas: false, datosCierre: cierre(7) });
    expect(await saldo()).toMatchObject({ cantidadDisponible: 33, sinEnviar: -3 });
  });

  it('una visita nueva del mismo servicio no arrastra lo descontado en la anterior', async () => {
    await cerrarSinSenal('09:00');
    await envios.marcarCerrado(SRV);
    await envios.reabrirParaCorreccion(SRV, { usuarioId: TEC, inspeccionId: 'i', visitaId: null });
    await envios.registrarSeccionFinalizada(SRV, TEC, { quedanSeccionesAbiertas: false, datosCierre: cierre(12) });
    await envios.marcarCerrado(SRV);
    await descargar('12:00', 28);
    await cerrarSinSenal('13:00', cierre(5));
    expect((await saldo()).cantidadDisponible).toBe(23);
  });

  it('suma el uso de todos los técnicos de este teléfono', async () => {
    await descargar('08:00', 40);
    await cerrarSinSenal('09:00');
    const otro = new EnviosServicioRepository(obtenerBaseDeDatos(), 't2');
    await otro.registrarSeccionFinalizada('s-2', 't2', { quedanSeccionesAbiertas: false, datosCierre: cierre(5) });
    expect((await saldo()).cantidadDisponible).toBe(25);
  });
});
