import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { irAPasoCampo } from '../../../test-utils/pasos';
import { irAPasoCampoDrt } from '../../../test-utils/drt-pasos';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});
vi.mock('react', () => testRuntime.reactMock);
vi.mock('zustand', () => testRuntime.createZustandMock());
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));
vi.mock('expo-status-bar', () => ({ StatusBar: 'View' }));
vi.mock('../../../shared/ui/selector-sistema', () => ({ abrirSelectorSistema: vi.fn(() => true) }));

import type { CerrarInspeccion } from '@gafer/contracts';
// Filas escritas por la versión anterior de la app (commit 8873899): no se editan a mano.
import filasAnteriores from '../../../test-utils/borradores-version-anterior.json';
import { cerrarBaseDeDatos, inicializarBaseDeDatos, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { ejecutarMigraciones, ESQUEMA_VERSION_ACTUAL } from '../../../shared/db/sqlite/migrations';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { EnviosServicioRepository } from '../model/envios-servicio.repository';
import { useBorradorStore } from '../model/use-borrador-store';
import { useAgendaStore } from '../../agenda/model/agenda';
import { FormularioCampoScreen } from './FormularioCampoScreen';

const TECNICO = '33333333-3333-4000-8000-000000000001';
const [DSS, DRT] = filasAnteriores;
const INSUMO_DSS = 'a1111111-1111-4111-8111-111111111111';
const INSUMO_DRT = 'a2222222-2222-4222-8222-222222222222';

const tocar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();
const texto = (id: string) => testRuntime.getTextContent(testRuntime.getByTestId(id));
const marcado = (id: string) => (testRuntime.getByTestId(id).props.accessibilityState as { selected?: boolean; checked?: boolean });
const elegido = (id: string) => Boolean(marcado(id).selected ?? marcado(id).checked);

describe('borradores y lotes en el servicio abierto', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T15:00:00Z'));
    rnTools.reset();
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useBorradorStore.setState({ borrador: null, borradores: [], colaEnvioPendiente: false, errorPersistencia: null });
    useAuthStore.setState({
      token: 't', estado: 'AUTENTICADO', error: null,
      usuario: { id: TECNICO, dni: '12345678', nombres: 'Juan', apellidos: 'Perez', cargo: 'TECNICO_OPERADOR', usuario: 'JPEREZ' },
    });
  });
  afterEach(async () => {
    testRuntime.unmount();
    vi.useRealTimers();
    await cerrarBaseDeDatos();
  });

  const restaurar = async (fila: Record<string, unknown>) => {
    const columnas = Object.keys(fila);
    await obtenerBaseDeDatos().runAsync(
      `INSERT INTO borradores_inspeccion (${columnas.join(', ')}) VALUES (${columnas.map(() => '?').join(', ')});`,
      Object.values(fila),
    );
    await useBorradorStore.getState().restaurarActivoDeUsuario(TECNICO);
  };
  const descargar = (insumoId: string, lotes: unknown[], hora: string) =>
    obtenerBaseDeDatos().runAsync(
      `INSERT INTO agenda_cache (usuario_id, fecha, payload_json, actualizado_en) VALUES (?, '2026-12-28', ?, ?)
       ON CONFLICT(usuario_id, fecha) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [TECNICO, JSON.stringify({ visitas: [{ insumosAutorizados: [{ insumoId, lotesDisponibles: lotes }] }] }), `2026-12-28T${hora}:00.000Z`],
    );
  const abrir = async () => {
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    await vi.advanceTimersByTimeAsync(50);
  };
  const guardado = async (servicioId: string) => {
    await vi.advanceTimersByTimeAsync(4000);
    const fila = await obtenerBaseDeDatos().getFirstAsync<{ datos_json: string }>('SELECT datos_json FROM borradores_inspeccion WHERE servicio_id = ?;', [servicioId]);
    return JSON.parse(fila!.datos_json).datosCampo;
  };

  describe('guardados por la versión anterior', () => {
    it('DSS: abre en el mismo paso con el lote, el vencimiento y la cantidad que el técnico registró', async () => {
      await restaurar(DSS);
      await abrir();
      expect(texto(`insumo-toggle-aplicado-${INSUMO_DSS}`)).toBeTruthy();
      expect(elegido(`lote-chip-${INSUMO_DSS}-LT-B`)).toBe(true);
      expect(elegido(`lote-chip-${INSUMO_DSS}-LT-A`)).toBe(false);
      expect(testRuntime.getByTestId(`input-cantidad-${INSUMO_DSS}`).props.value).toBe('3,5');
      // Aquel borrador no guardaba cuándo llegaron los lotes: no se inventa una hora.
      expect(testRuntime.queryByTestId(`lotes-sugeridos-${INSUMO_DSS}-actualizado`)).toBeNull();
      irAPasoCampo(testRuntime, 'personal');
      expect(testRuntime.getByTestId('input-areas-atendidas').props.value).toBe('Cocina');
      expect((await guardado(DSS.servicio_id)).insumos[0]).toMatchObject({ lote: 'LT-B', vencimiento: '2027-09-30', cantidad: '3,5', aplicado: true });
    });

    it('DRT: conserva el cebo de la visita, las estaciones y el lote propio de la estación 2', async () => {
      await restaurar(DRT);
      await abrir();
      expect(testRuntime.getByTestId(`input-cantidad-${INSUMO_DRT}`).props.value).toBe('10');
      expect(testRuntime.getByTestId(`input-cantidad-lote-${INSUMO_DRT}-L-B`).props.value).toBe('10');
      irAPasoCampoDrt(testRuntime, 'personal');
      expect(elegido('chip-actividad-MONITOREO')).toBe(true);
      expect(elegido('chip-cebo-BLOQUE_10G')).toBe(true);
      await vi.advanceTimersByTimeAsync(4000);
      const { datosDrt } = JSON.parse((await obtenerBaseDeDatos().getFirstAsync<{ datos_json: string }>('SELECT datos_json FROM borradores_inspeccion;'))!.datos_json);
      expect(datosDrt.planillaEstaciones.map((e: { lote: string; repuestoGramos: number }) => [e.lote, e.repuestoGramos])).toEqual([['BR-A', 10], ['L-B', 10]]);
    });

    it('la base de la versión anterior (esquema 11) conserva sus envíos pendientes al actualizar', async () => {
      const db = obtenerBaseDeDatos();
      await db.execAsync('ALTER TABLE envios_servicio DROP COLUMN cierre_previo_json; PRAGMA user_version = 11;');
      await db.runAsync(
        `INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, cierre_payload_json, actualizado_en) VALUES ('s', ?, 'PENDIENTE', '{"consumos":[]}', 'x');`,
        [TECNICO],
      );
      expect(await ejecutarMigraciones(db)).toBe(ESQUEMA_VERSION_ACTUAL);
      expect(await new EnviosServicioRepository(db, TECNICO).obtener('s')).toMatchObject({ cierre: 'PENDIENTE', datosCierre: { consumos: [] }, datosCierrePrevio: null });
    });
  });

  describe('lotes que llegan con el servicio abierto', () => {
    const NUEVOS = [
      { lote: 'LT-A', cantidadDisponible: 25, unidadMedida: 'L', fechaVencimiento: '2027-03-31' },
      { lote: 'LT-C', cantidadDisponible: 8, unidadMedida: 'L', fechaVencimiento: '2027-01-31' },
    ];

    it('al volver a la app se ofrecen los de la descarga nueva y el lote elegido no cambia, aunque ya no figure', async () => {
      await restaurar(DSS);
      await abrir();
      expect(testRuntime.queryByTestId(`lote-chip-${INSUMO_DSS}-LT-C`)).toBeNull();

      await descargar(INSUMO_DSS, NUEVOS, '14:58');
      rnTools.triggerAppState('active');
      await vi.advanceTimersByTimeAsync(50);

      expect(texto(`lote-chip-${INSUMO_DSS}-LT-C`)).toContain('Saldo 8 L');
      expect(texto(`lote-chip-${INSUMO_DSS}-LT-A`)).toContain('Saldo 25 L');
      expect(texto(`lotes-sugeridos-${INSUMO_DSS}-actualizado`)).toContain('Inventario recibido el 28/12');
      expect(testRuntime.getByTestId(`input-lote-${INSUMO_DSS}`).props.value).toBe('LT-B');
      expect(texto(`aviso-lote-${INSUMO_DSS}`)).toContain('no figura con stock');
      expect((await guardado(DSS.servicio_id)).insumos[0]).toMatchObject({ lote: 'LT-B', lotesActualizadosEn: '2026-12-28T14:58:00.000Z' });
    });

    it('una agenda nueva actualiza los saldos del servicio abierto sin salir de la app', async () => {
      await descargar(INSUMO_DSS, [{ ...NUEVOS[0], cantidadDisponible: 40 }], '14:58');
      await restaurar(DSS);
      await abrir();
      const chip = `lote-chip-${INSUMO_DSS}-LT-A`;
      expect(texto(chip)).toContain('Saldo 40 L');
      await descargar(INSUMO_DSS, [{ ...NUEVOS[0], cantidadDisponible: 30 }], '15:30');
      useAgendaStore.setState({ items: [] });
      await vi.advanceTimersByTimeAsync(50);
      expect(texto(chip)).toContain('Saldo 30 L');
    });

    it('resta lo cerrado sin enviar solo en pantalla: el borrador guarda el saldo del servidor y tras enviar no se resta dos veces', async () => {
      const envios = new EnviosServicioRepository(obtenerBaseDeDatos(), TECNICO);
      await envios.registrarSeccionFinalizada('otro-servicio', TECNICO, {
        quedanSeccionesAbiertas: false,
        datosCierre: { consumos: [{ insumoId: INSUMO_DSS, dosisAplicada: 'x', lote: 'LT-A', cantidadUtilizada: 10, unidad: 'l' }], equiposIds: [] } as CerrarInspeccion,
      });
      await descargar(INSUMO_DSS, [{ ...NUEVOS[0], cantidadDisponible: 40 }], '14:58');
      await restaurar(DSS);
      await abrir();
      const chip = `lote-chip-${INSUMO_DSS}-LT-A`;
      expect(texto(chip)).toContain('Saldo 30 L, con lo que aún no se envía');
      expect((await guardado(DSS.servicio_id)).insumos[0].lotesDisponibles).toEqual([{ ...NUEVOS[0], cantidadDisponible: 40 }]);

      await envios.marcarCerrado('otro-servicio');
      await descargar(INSUMO_DSS, [{ ...NUEVOS[0], cantidadDisponible: 30 }], '15:30');
      rnTools.triggerAppState('active');
      await vi.advanceTimersByTimeAsync(50);
      expect(texto(chip)).toContain('Saldo 30 L');
      expect(texto(chip)).not.toContain('aún no se envía');
    });
  });
});
