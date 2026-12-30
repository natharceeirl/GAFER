import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OperacionSyncSchema } from '@gafer/contracts';
import { flushMicrotasks } from '../../../test-utils/rn-test-harness';
import { abrirListaPasos, irAPasoCampo } from '../../../test-utils/pasos';
import { irAPasoCampoDrt } from '../../../test-utils/drt-pasos';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import(
    '../../../test-utils/rn-test-harness'
  );
  return {
    testRuntime: createReactTestRuntime(),
    rnTools: createReactNativeMock(),
  };
});

vi.mock('react', () => testRuntime.reactMock);
// El boundary es una clase de React: el runtime de hooks de pruebas no la soporta; aquí se comporta como paso directo (se prueba aparte).
vi.mock('../../../shared/ui/ErrorBoundary', () => ({ ErrorBoundary: ({ children }: { children?: unknown }) => children ?? null }));
vi.mock('zustand', () => testRuntime.createZustandMock());
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));
vi.mock('expo-status-bar', () => ({
  StatusBar: (props: Record<string, unknown>) => ({ type: 'StatusBar', props }),
}));

import { inicializarBaseDeDatos, cerrarBaseDeDatos, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { MobileApiClient, ErrorDeConexion, SesionVencidaError, MENSAJE_SESION_VENCIDA } from '../../../shared/api/api-client';
import { EnviosServicioRepository } from '../../operaciones/model/envios-servicio.repository';
import { PreferenciasTecnicoRepository } from '../../operaciones/model/preferencias-tecnico.repository';
import { ArchivosLocalRepository } from '../../operaciones/model/archivos-local.repository';
import { crearFormularioCampo } from '../../operaciones/model/formulario-campo';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { useAgendaStore, type ItemAgenda } from '../model/agenda';
import { useSincronizacionStore } from '../../operaciones/model/use-sincronizacion-store';
import { crearSedesDePrueba, crearVisitasDePrueba } from '../model/agenda.fixtures';
import { useBorradorStore } from '../../operaciones/model/use-borrador-store';
import { CODIGO_SIN_PERMISO, OutboxQueue } from '../../../shared/db/outbox';
import { configurarFilesystem, MemoryFilesystemAdapter, reiniciarFilesystemPorDefecto } from '../../../shared/storage/filesystem';
import { CerradosCacheRepository } from '../model/cerrados-cache.repository';
import { AgendaScreen } from './AgendaScreen';
import { PlanosLocalesRepository } from '../../operaciones/model/planos-locales.repository';
import { TOKENS } from '../../../shared/theme/tokens';
import { contarPendientesCierreSesion } from '../model/pendientes-cierre-sesion';

const TECNICO_UUID = '33333333-3333-4000-8000-000000000001';

describe('AgendaScreen (F1, F3, F6)', () => {
  beforeEach(async () => {
    rnTools.reset();
    // La agenda llega del servidor: aquí se simula con las visitas de prueba de hoy.
    vi.spyOn(MobileApiClient.prototype, 'obtenerAgenda').mockImplementation(async (fecha: string) => ({
      fecha,
      visitas: crearVisitasDePrueba(fecha, TECNICO_UUID) as never,
    }));
    vi.spyOn(MobileApiClient.prototype, 'obtenerSedesActivas').mockImplementation(async () => crearSedesDePrueba());
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useAgendaStore.getState().reiniciarEstado();
    useBorradorStore.setState({
      borrador: null,
      borradores: [],
      colaEnvioPendiente: false,
      errorPersistencia: null,
    });
    useAuthStore.setState({
      token: 'token-test',
      estado: 'AUTENTICADO',
      error: null,
      usuario: {
        id: TECNICO_UUID,
        dni: '12345678',
        nombres: 'Juan',
        apellidos: 'Perez',
        cargo: 'TECNICO_OPERADOR',
        usuario: 'JPEREZ',
      },
    });
  });

  afterEach(async () => {
    testRuntime.unmount();
    await cerrarBaseDeDatos();
  });

  it('abre el perfil del técnico de la sesión desde la cabecera y permite cerrarlo', async () => {
    await new PreferenciasTecnicoRepository().guardar(TECNICO_UUID, { cargo: 'Técnico de campo' });
    testRuntime.render(AgendaScreen);
    expect(testRuntime.queryByTestId('perfil-nombre')).toBeNull();
    expect(testRuntime.getByTestId('boton-logout')).toBeDefined();

    (testRuntime.getByTestId('btn-perfil-tecnico').props.onPress as () => void)();
    await vi.waitFor(() => expect(testRuntime.queryByTestId('perfil-nombre')).not.toBeNull());

    expect(testRuntime.getTextContent()).toContain('Mi perfil y firma habitual');

    const [cerrar] = testRuntime.findAll((nodo) => nodo.props.accessibilityLabel === 'Cerrar perfil');
    (cerrar.props.onPress as () => void)();
    expect(testRuntime.queryByTestId('perfil-nombre')).toBeNull();
  });

  it('advierte de todos los pendientes del técnico al cerrar sesión y conserva sus filas', async () => {
    const db = obtenerBaseDeDatos();
    const fecha = '2026-12-01T00:00:00.000Z';
    const fs = new MemoryFilesystemAdapter();
    const archivos = new ArchivosLocalRepository(db, fs);
    const servicio = '11111111-2222-4333-8444-555555555555';
    const otro = '33333333-3333-4000-8000-000000000002';
    for (const usuarioId of [TECNICO_UUID, otro]) {
      await db.runAsync('INSERT INTO borradores_inspeccion (servicio_id, usuario_id, actualizado_en) VALUES (?, ?, ?);', [servicio, usuarioId, fecha]);
      await db.runAsync("INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, actualizado_en) VALUES (?, ?, 'PENDIENTE', ?);", [servicio, usuarioId, fecha]);
      const foto = await archivos.guardarFoto({ inspectionId: servicio, actorId: usuarioId, buffer: new Uint8Array([0xff, 0xd8, 1, 2, 0xff, 0xd9]) });
      await archivos.marcarSubido(foto.file_id, 'remoto');
      await new PlanosLocalesRepository(usuarioId).crear({ id: usuarioId, proyectoId: 'proyecto', nombre: 'Plano', imagenRuta: 'plano.jpg', ancho: 1, alto: 1 });
    }

    testRuntime.render(AgendaScreen);
    await (testRuntime.getByTestId('boton-logout').props.onPress as () => Promise<void>)();
    const aviso = rnTools.alertMock.mock.calls.find(([titulo]) => titulo === 'Cerrar sesión');
    expect(aviso?.[1]).toContain('Tiene 1 servicio finalizado que aún no se envió a la oficina.');
    expect(aviso?.[1]).toContain('no se enviarán hasta que usted vuelva a ingresar aquí con su usuario');
    expect(aviso?.[1]).toContain('Además, tiene 1 servicio sin finalizar');
    await aviso?.[2]?.find(boton => boton.text === 'Cerrar sesión')?.onPress?.();
    expect(useAuthStore.getState().usuario).toBeNull();
    expect(await contarPendientesCierreSesion(TECNICO_UUID)).toEqual({ borradores: 1, cierres: 1, operaciones: 1, archivos: 1, planos: 1 });
  });

  it('muestra en la visita cómo quedó su sincronización y el estado del mapa, y avisa mientras envía (GAF-111)', async () => {
    useSincronizacionStore.setState({ sincronizando: false, resultados: {} });
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
    const visita = useAgendaStore.getState().items[0];
    expect(testRuntime.getTextContent()).not.toContain('Enviado al servidor');

    useSincronizacionStore.setState({
      resultados: {
        [visita.servicioId]: {
          servicioId: visita.servicioId,
          estado: 'SINCRONIZADO',
          mapa: { estado: 'PENDIENTE', visitaId: null, planos: [], motivos: ['Estación 2 sin plano'] },
        },
      },
    });
    await flushMicrotasks();
    expect(testRuntime.getByTestId(`estado-sync-${visita.id}`)).toBeDefined();
    expect(testRuntime.getTextContent()).toContain('Enviado al servidor · mapa murino pendiente (Estación 2 sin plano).');

    useSincronizacionStore.setState({ sincronizando: true });
    await flushMicrotasks();
    expect(testRuntime.getTextContent()).toContain('Enviando datos al servidor');
    useSincronizacionStore.setState({ sincronizando: false, resultados: {} });
  });

  it('al reabrir la app, un cierre ya confirmado por el servidor figura enviado y uno sin confirmar sigue en espera', async () => {
    useSincronizacionStore.setState({ sincronizando: false, resultados: {} });
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
    await flushMicrotasks();
    const visita = useAgendaStore.getState().items[0];
    const cerrar = (cierre: 'CERRADO' | 'PENDIENTE') =>
      useAgendaStore.setState({
        serviciosCerrados: [visita.servicioId],
        atenciones: { [visita.servicioId]: { visitaId: visita.id, cierre } },
      });

    cerrar('CERRADO');
    await flushMicrotasks();
    expect(testRuntime.getTextContent()).toContain('Servicio cerrado y enviado a revisión.');
    expect(testRuntime.getTextContent()).not.toContain('Se enviará solo cuando haya conexión');

    cerrar('PENDIENTE');
    await flushMicrotasks();
    expect(testRuntime.getTextContent()).toContain('Cerrado en este celular. Se enviará solo cuando haya conexión.');
  });

  it('muestra el motivo guardado aunque el servicio ya no esté en la agenda y permite descartar solo su rechazo', async () => {
    const servicioId = '55555555-5555-4555-8555-555555555560';
    const otroTecnico = '33333333-3333-4000-8000-000000000002';
    const cola = new OutboxQueue(undefined, TECNICO_UUID);
    const colaAjena = new OutboxQueue(undefined, otroTecnico);
    const operacion = {
      operationId: '55555555-5555-4555-8555-555555555561',
      agregadoId: servicioId,
      tipo: 'REGISTRO_ESTACION' as const,
      actorId: TECNICO_UUID,
      clienteTimestamp: new Date().toISOString(),
      payload: { numeroEstacion: 1 },
    };
    await cola.encolar(operacion);
    const rechazo = vi.fn().mockResolvedValue({
      ok: false, status: 422, statusText: 'Unprocessable Entity',
      json: async () => ({ message: ['El plano no corresponde a la sede', 'La estación no existe'] }),
    });
    await cola.enviarLote('http://api.test', servicioId, rechazo);
    await cola.encolar({ ...operacion, operationId: '55555555-5555-4555-8555-555555555562' });
    await colaAjena.encolar({ ...operacion, operationId: '55555555-5555-4555-8555-555555555563', actorId: otroTecnico });
    await colaAjena.apartarPendientes(servicioId, 'Rechazo de otro técnico', CODIGO_SIN_PERMISO);

    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(testRuntime.queryByTestId(`rechazo-sync-${servicioId}`)).not.toBeNull());
    const texto = testRuntime.getTextContent();
    expect(texto).toContain('El plano no corresponde a la sede');
    expect(texto).toContain('La estación no existe');
    expect(texto).not.toContain('Rechazo de otro técnico');
    expect(testRuntime.getByTestId(`reintentar-sync-${servicioId}`).props.disabled).toBe(false);
    // «Descartar» se veía en blanco sobre el panel claro: usa el botón compartido, con su propio fondo rojo.
    const descartar = testRuntime.getByTestId(`descartar-sync-${servicioId}`);
    expect(testRuntime.getTextContent(descartar)).toBe('Descartar');
    expect(Object.assign({}, ...(descartar.props.style as object[]))).toMatchObject({ backgroundColor: TOKENS.rojo });

    (testRuntime.getByTestId(`descartar-sync-${servicioId}`).props.onPress as () => void)();
    const [, , acciones] = rnTools.alertMock.mock.calls.at(-1)!;
    expect(await cola.contarRechazadas(servicioId)).toBe(1);
    await acciones?.find((accion) => accion.text === 'Descartar')?.onPress?.();
    await flushMicrotasks();

    expect(testRuntime.queryByTestId(`rechazo-sync-${servicioId}`)).toBeNull();
    expect(await cola.contarRechazadas(servicioId)).toBe(0);
    expect(await cola.contarPendientes(servicioId)).toBe(1);
    expect(await colaAjena.contarRechazadas(servicioId)).toBe(1);
  });

  it('un servicio cerrado en este celular se ve cerrado y no se puede abrir otra vez como borrador vacío (GAF-115)', async () => {
    useSincronizacionStore.setState({ sincronizando: false, resultados: {} });
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
    const visita = useAgendaStore.getState().items[0];
    expect(testRuntime.getByTestId(`boton-atender-${visita.id}`)).toBeDefined();

    // El técnico finalizó el acta: queda en la cola de envío.
    const outbox = new OutboxQueue();
    await outbox.inicializar();
    await outbox.encolar({
      operationId: '55555555-5555-4555-8555-555555555555',
      tipo: 'REGISTRO_SERVICIO_DRT',
      agregadoId: visita.servicioId,
      actorId: TECNICO_UUID,
      clienteTimestamp: new Date().toISOString(),
      payload: { servicioId: visita.servicioId },
    });

    await useAgendaStore.getState().refrescarServiciosCerrados();
    await flushMicrotasks();

    expect(testRuntime.getByTestId(`servicio-cerrado-${visita.id}`)).toBeDefined();
    expect(testRuntime.getTextContent()).toContain('Servicio cerrado');
    expect(testRuntime.getTextContent()).toContain('Cerrado en este celular');
    expect(() => testRuntime.getByTestId(`boton-atender-${visita.id}`)).toThrow();
    // Aunque algo intente abrirlo, no se crea un borrador nuevo.
    expect(await useAgendaStore.getState().iniciarAtencionVisita(visita.id)).toBe(false);
  });

  it('espera a persistir el borrador antes de montar FormularioCampoScreen con los datos reales de la visita (F1, F2, F5)', async () => {
    let resolverInicio!: (ok: boolean) => void;
    const iniciarOriginal = useAgendaStore.getState().iniciarAtencionVisita;
    const iniciarSpy = vi.fn((visitaId: string) => {
      return new Promise<boolean>((resolve) => {
        resolverInicio = async (ok: boolean) => {
          if (ok) {
            await iniciarOriginal(visitaId);
          }
          resolve(ok);
        };
      });
    });
    useAgendaStore.setState({ iniciarAtencionVisita: iniciarSpy });
    try {
      testRuntime.render(AgendaScreen);
      await flushMicrotasks();

      await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
      const visita = useAgendaStore.getState().items[0];
      expect(visita).toBeDefined();

      const botonIniciar = testRuntime.getByTestId(`boton-atender-${visita.id}`);
      const promesaClick = (botonIniciar.props.onPress as () => Promise<void>)();

      // Mientras SQLite aún no confirmó el borrador, FormularioCampoScreen NO debe montarse
      expect(testRuntime.queryByTestId('cabecera-formulario')).toBeNull();
      expect(testRuntime.queryByTestId('boton-finalizar-drt')).toBeNull();

      // Ahora sí termina la persistencia en SQLite
      resolverInicio(true);
      await promesaClick;
      await flushMicrotasks();

      // FormularioCampoScreen se montó con los datos reales de la visita y los 6 pasos unificados DRT
      expect(testRuntime.queryByTestId('cabecera-formulario')).not.toBeNull();
      const texto = testRuntime.getTextContent();
      expect(texto).toContain(visita.clienteRazonSocial);
      expect(texto).toContain(visita.sedeNombre);
      abrirListaPasos(testRuntime);
      expect(testRuntime.queryByTestId('boton-abrir-planilla-drt')).toBeNull();
      // 6 pasos DRT: el certificado se responde en Conformidad, no tiene paso propio (requisito 19)
      expect(testRuntime.queryByTestId('paso-fila-6')).not.toBeNull();
      expect(testRuntime.queryByTestId('paso-fila-7')).toBeNull();
      // Insumos, equipos y método es el paso 3 en un servicio DRT
      (testRuntime.getByTestId('paso-fila-3').props.onPress as () => void)();
      expect(testRuntime.getTextContent()).toContain('DemoRaticida Bloque B');
      expect(useBorradorStore.getState().borrador?.servicioId).toBe(visita.servicioId);
      expect(
        OperacionSyncSchema.shape.agregadoId.safeParse(
          useBorradorStore.getState().borrador?.servicioId,
        ).success,
      ).toBe(true);
    } finally {
      useAgendaStore.setState({ iniciarAtencionVisita: iniciarOriginal });
    }
  });

  it('si falla la persistencia en SQLite (GAF-33), NO abre FormularioCampoScreen y muestra el error en AgendaScreen (F1)', async () => {
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();

    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
      const visita = useAgendaStore.getState().items[0];
    await cerrarBaseDeDatos();

    const botonIniciar = testRuntime.getByTestId(`boton-atender-${visita.id}`);
    await (botonIniciar.props.onPress as () => Promise<void>)();
    await flushMicrotasks();

    expect(testRuntime.queryByTestId('cabecera-formulario')).toBeNull();
    expect(testRuntime.queryByTestId('boton-finalizar-drt')).toBeNull();
    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(useBorradorStore.getState().errorPersistencia).not.toBeNull();
    expect(testRuntime.getTextContent()).toContain('No se pudo guardar en el almacenamiento');
  });

  it('una visita ya en revisión no ofrece Atender/Tomar: se ve como atendida y no abre un formulario nuevo', async () => {
    vi.spyOn(MobileApiClient.prototype, 'obtenerAgenda').mockImplementation(async (fecha: string) => ({
      fecha,
      visitas: (crearVisitasDePrueba(fecha, TECNICO_UUID) as ItemAgenda[]).map((v, i) =>
        i === 0 ? { ...v, estadoCampo: 'EN_REVISION' as const } : v,
      ) as never,
    }));
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
    await flushMicrotasks();
    const atendida = useAgendaStore.getState().items.find((v) => v.estadoCampo === 'EN_REVISION')!;
    const otra = useAgendaStore.getState().items.find((v) => v.estadoCampo !== 'EN_REVISION')!;

    expect(testRuntime.queryByTestId(`boton-atender-${atendida.id}`)).toBeNull();
    expect(testRuntime.getTextContent(testRuntime.getByTestId(`visita-atendida-${atendida.id}`))).toContain('Visita atendida');
    expect(testRuntime.queryByTestId(`boton-atender-${otra.id}`)).not.toBeNull();
    expect(useBorradorStore.getState().borrador).toBeNull();
  });

  it('en Sedes, un servicio con la visita de hoy ya en revisión no ofrece Atender; uno sin visita sí', async () => {
    const sedesPrueba = crearSedesDePrueba().sedes.map((x) => ({ id: x.proyectoId, servicios: x.servicios }));
    const conVisita = { sd: sedesPrueba[0], sv: sedesPrueba[0].servicios[0] };
    const sinVisita = { sd: sedesPrueba[1], sv: sedesPrueba[1].servicios[0] };
    vi.spyOn(MobileApiClient.prototype, 'obtenerAgenda').mockImplementation(async (fecha: string) => ({
      fecha,
      visitas: [
        { ...(crearVisitasDePrueba(fecha, TECNICO_UUID)[0] as ItemAgenda), servicioId: conVisita.sv.servicioId, estadoCampo: 'EN_REVISION' as const },
      ] as never,
    }));
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    (testRuntime.getByTestId('tab-sedes').props.onPress as () => void)();
    await flushMicrotasks();
    await vi.waitFor(() => expect(useAgendaStore.getState().sedesActivas.length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(useAgendaStore.getState().cargando).toBe(false));
    await flushMicrotasks();

    expect(testRuntime.queryByTestId(`boton-sede-${conVisita.sd.id}-${conVisita.sv.servicioId}`)).toBeNull();
    expect(testRuntime.queryByTestId(`visita-atendida-${conVisita.sv.servicioId}`)).not.toBeNull();
    expect(testRuntime.queryByTestId(`boton-sede-${sinVisita.sd.id}-${sinVisita.sv.servicioId}`)).not.toBeNull();
  });

  it('espera iniciarAtencionEnSede y abre FormularioCampoScreen con servicioId UUID válido y sin exigir certificado (F1, F3, F5)', async () => {
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();

    // Cambiar a la pestaña SEDES
    const tabSedes = testRuntime.getByTestId('tab-sedes');
    (tabSedes.props.onPress as () => void)();
    await flushMicrotasks();

    await vi.waitFor(() => expect(useAgendaStore.getState().sedesActivas.length).toBeGreaterThan(0));
    await flushMicrotasks();
    const sede = useAgendaStore.getState().sedesActivas[1]; // CD_LURIN
    // La lista de sedes se muestra cuando terminó de cargar la agenda del día.
    await vi.waitFor(() => expect(useAgendaStore.getState().cargando).toBe(false));
    await flushMicrotasks();
    const botonSede = testRuntime.getByTestId(`boton-sede-${sede.id}-${sede.servicios[0].servicioId}`);
    await (botonSede.props.onPress as () => Promise<void>)();
    await flushMicrotasks();

    expect(testRuntime.queryByTestId('cabecera-formulario')).not.toBeNull();
    // Contingencia no agrega un paso de certificado
    abrirListaPasos(testRuntime);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-5'))).toContain('Conformidad y firma');
    expect(testRuntime.queryByTestId('paso-fila-6')).toBeNull();
    expect(testRuntime.queryByTestId('input-certificado-numero')).toBeNull();
    const borrador = useBorradorStore.getState().borrador;
    expect(borrador?.clienteRazonSocial).toBe(sede.clienteRazonSocial);
    expect(borrador?.sedeNombre).toBe(sede.nombre);
    expect(OperacionSyncSchema.shape.agregadoId.safeParse(borrador?.servicioId).success).toBe(true);
    // Es el servicio real de la sede, no uno inventado en el celular.
    expect(borrador?.servicioId).toBe(sede.servicios[0].servicioId);
  });

  it('en un servicio DRT el flujo unificado guarda datosCampo y datosDrt juntos y la placa muestra "Continuar servicio" sin botón separado "Acta DRT"', async () => {
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();

    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
    const visita = useAgendaStore.getState().items[0];
    await (testRuntime.getByTestId(`boton-atender-${visita.id}`).props.onPress as () => Promise<void>)();
    await flushMicrotasks();

    // Editar la observación en Diagnóstico y la actividad en Datos y cebo
    irAPasoCampoDrt(testRuntime, 'diagnostico');
    (testRuntime.getByTestId('input-observaciones-libre').props.onChangeText as (t: string) => void)(
      'Observación de campo persistente',
    );
    irAPasoCampoDrt(testRuntime, 'personal');
    (testRuntime.getByTestId('chip-actividad-MONITOREO').props.onPress as () => void)();

    // Volver a la agenda: guarda ambos borradores de forma atómica
    await (testRuntime.getByTestId('cabecera-formulario-volver').props.onPress as () => Promise<void>)();
    await flushMicrotasks();

    expect(testRuntime.queryByTestId('cabecera-formulario')).toBeNull();
    expect(testRuntime.getTextContent(testRuntime.getByTestId('boton-abrir-formulario-campo'))).toBe(
      'Continuar servicio',
    );
    expect(testRuntime.queryByTestId('boton-abrir-acta-drt')).toBeNull();

    const borrador = useBorradorStore.getState().borrador;
    expect(borrador?.datosCampo?.observacionesLibre).toBe('Observación de campo persistente');
    expect(borrador?.datosDrt?.actividad).toBe('MONITOREO');

    // Al tocar "Continuar servicio" vuelve al flujo unificado con ambos datos intactos
    (testRuntime.getByTestId('boton-abrir-formulario-campo').props.onPress as () => void)();
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('cabecera-formulario')).not.toBeNull();
    irAPasoCampoDrt(testRuntime, 'diagnostico');
    expect(testRuntime.getByTestId('input-observaciones-libre').props.value).toBe(
      'Observación de campo persistente',
    );
  });

  it('un borrador antiguo con acta DRT separada (sin datosCampo) aún se puede abrir en FormularioDrtScreen y volver a la agenda', async () => {
    const ID_LEGADO = '55555555-5555-4000-8000-000000000099';
    await useBorradorStore.getState().actualizarDrt(
      {
        servicioId: ID_LEGADO,
        clienteRazonSocial: 'Cliente Legado S.A.',
        sedeDireccion: 'Planta Antigua',
        fecha: '2026-04-10',
        horaInicio: '08:00',
        horaTermino: '09:30',
        areaTratadaM2: 450,
        actividad: 'MONITOREO',
        roedoresDetectados: [],
        resultadosRecomendaciones: '',
        observacionesCliente: '',
        firmas: {
          personalResponsableNombre: 'Juan Perez',
          personalResponsableCargo: 'TECNICO_OPERADOR',
          clienteConformidadNombre: 'Elena Ruiz',
          clienteConformidadCargo: 'Jefa',
          fecha: '2026-04-10',
          responsableNoDisponible: false,
        },
        planillaEstaciones: [],
        fotos: [],
      },
      { usuarioId: TECNICO_UUID, servicioTipo: 'DESRATIZACION_DRT' },
    );

    testRuntime.render(AgendaScreen);
    await flushMicrotasks();

    expect(testRuntime.queryByTestId('boton-abrir-acta-drt')).not.toBeNull();
    (testRuntime.getByTestId('boton-abrir-acta-drt').props.onPress as () => void)();
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('cabecera-drt')).not.toBeNull();

    await (testRuntime.getByTestId('cabecera-drt-volver').props.onPress as () => Promise<void>)();
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('cabecera-drt')).toBeNull();
    expect(testRuntime.queryByTestId('boton-abrir-acta-drt')).not.toBeNull();
  });

  it('la placa del servicio en curso no muestra "Acta DRT" en flujos nuevos (ni DSS ni DRT)', async () => {
    const ID_DSS = '55555555-5555-4000-8000-000000000001';
    const ID_DRT = '55555555-5555-4000-8000-000000000002';

    await useBorradorStore.getState().iniciarBorrador(ID_DSS, { servicioTipo: 'DSS' });
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('boton-abrir-formulario-campo')).not.toBeNull();
    expect(testRuntime.queryByTestId('boton-abrir-acta-drt')).toBeNull();

    useBorradorStore.setState({ borrador: null });
    await useBorradorStore.getState().iniciarBorrador(ID_DRT, { servicioTipo: 'DRT' });
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('boton-abrir-formulario-campo')).not.toBeNull();
    expect(testRuntime.queryByTestId('boton-abrir-acta-drt')).toBeNull();
  });

  it('el botón atrás de Android vuelve a "Mi agenda" desde otra pestaña y en "Mi agenda" deja el comportamiento normal', async () => {
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    const ultimoManejador = () => {
      const llamadas = rnTools.rnMock.BackHandler.addEventListener.mock.calls;
      return llamadas[llamadas.length - 1][1] as () => boolean;
    };
    const seleccionada = (id: string) =>
      (testRuntime.getByTestId(id).props.accessibilityState as { selected: boolean }).selected;

    expect(seleccionada('tab-mi-agenda')).toBe(true);
    expect(ultimoManejador()()).toBe(false);

    (testRuntime.getByTestId('tab-sedes').props.onPress as () => void)();
    await flushMicrotasks();
    expect(seleccionada('tab-sedes')).toBe(true);
    expect(ultimoManejador()()).toBe(true);
    await flushMicrotasks();
    expect(seleccionada('tab-mi-agenda')).toBe(true);
    expect(ultimoManejador()()).toBe(false);
  });

  it('el estado vacío de Agenda ofrece el siguiente paso útil hacia Sedes y muestra las 3 pestañas', async () => {
    vi.spyOn(MobileApiClient.prototype, 'obtenerAgenda').mockImplementation(async (fecha: string) => ({
      fecha,
      visitas: [] as never,
    }));
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    await vi.waitFor(() =>
      expect(testRuntime.getTextContent()).toContain('No tiene visitas programadas ni disponibles para hoy.'),
    );
    expect(testRuntime.queryByTestId('tab-abiertas')).toBeNull();
    expect(testRuntime.queryByTestId('tab-mi-agenda')).not.toBeNull();
    expect(testRuntime.queryByTestId('tab-sedes')).not.toBeNull();
    expect(testRuntime.queryByTestId('tab-cerrados')).not.toBeNull();

    (testRuntime.getByTestId('boton-vacio-ver-sedes').props.onPress as () => void)();
    await flushMicrotasks();
    expect(
      (testRuntime.getByTestId('tab-sedes').props.accessibilityState as { selected: boolean }).selected,
    ).toBe(true);
  });

  describe('Descartar borradores desde la agenda', () => {
    async function abrirVisita() {
      useSincronizacionStore.setState({ sincronizando: false, resultados: {} });
      testRuntime.render(AgendaScreen);
      await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
      await vi.waitFor(() => expect(useAgendaStore.getState().cargando).toBe(false));
      const visita = useAgendaStore.getState().items[0];
      await useAgendaStore.getState().iniciarAtencionVisita(visita.id);
      await flushMicrotasks();
      return visita;
    }

    const botones = () => rnTools.alertMock.mock.calls.at(-1)?.[2] ?? [];
    const boton = (texto: string) => botones().find((b) => b.text === texto);

    it('ya no dice CERRAR: el botón es "Descartar borrador" y pide confirmación antes de borrar', async () => {
      await abrirVisita();
      expect(testRuntime.getTextContent()).not.toMatch(/\bCERRAR\b/);
      const descartar = testRuntime.getByTestId('boton-descartar-borrador');
      expect(testRuntime.getTextContent(descartar)).toBe('Descartar borrador');

      (descartar.props.onPress as () => void)();
      await flushMicrotasks();

      const [titulo, mensaje] = rnTools.alertMock.mock.calls.at(-1)!;
      expect(titulo).toBe('Descartar borrador');
      expect(mensaje).toMatch(/no se enviaron/);
      expect(mensaje).toMatch(/no se puede deshacer/);
      // Nada se borra sin confirmar.
      expect(useBorradorStore.getState().borrador).not.toBeNull();
      expect(boton('Descartar')?.style).toBe('destructive');
      expect(boton('Cancelar')?.style).toBe('cancel');
    });

    it('con datos sin enviar ofrece "Finalizar y enviar", que abre el formulario sin borrar nada', async () => {
      const visita = await abrirVisita();
      const formulario = crearFormularioCampo({
        cliente: { razonSocial: visita.clienteRazonSocial },
        sede: { nombre: visita.sedeNombre },
        servicio: { id: visita.servicioId, tipo: visita.servicioTipo },
        tecnicoNombre: 'Juan Perez',
        tecnicoId: TECNICO_UUID,
      });
      expect(await useBorradorStore.getState().actualizarCampo(formulario, { usuarioId: TECNICO_UUID })).toBe(true);
      await flushMicrotasks();

      (testRuntime.getByTestId('boton-descartar-borrador').props.onPress as () => void)();
      await flushMicrotasks();
      expect(boton('Finalizar y enviar')).toBeDefined();

      await boton('Finalizar y enviar')!.onPress!();
      await flushMicrotasks();

      expect(testRuntime.queryByTestId('cabecera-formulario')).not.toBeNull();
      expect(useBorradorStore.getState().borrador?.datosCampo).toBeDefined();
    });

    it('al confirmar borra solo el borrador; si una parte ya se finalizó, el servicio se cierra con lo enviado', async () => {
      const visita = await abrirVisita();
      const envios = new EnviosServicioRepository();
      await envios.registrarSeccionFinalizada(visita.servicioId, TECNICO_UUID, { quedanSeccionesAbiertas: true });
      const outbox = new OutboxQueue();
      await outbox.inicializar();
      await outbox.encolar({
        operationId: '55555555-5555-4555-8555-555555555556',
        tipo: 'REGISTRO_SERVICIO_DRT',
        agregadoId: visita.servicioId,
        actorId: TECNICO_UUID,
        clienteTimestamp: new Date().toISOString(),
        payload: { servicioId: visita.servicioId },
      });

      (testRuntime.getByTestId('boton-descartar-borrador').props.onPress as () => void)();
      await flushMicrotasks();
      const [, mensaje] = rnTools.alertMock.mock.calls.at(-1)!;
      expect(mensaje).toMatch(/ya finalizó se enviará/);

      await boton('Descartar')!.onPress!();
      await flushMicrotasks();

      expect(useBorradorStore.getState().borrador).toBeNull();
      expect((await envios.obtener(visita.servicioId))?.cierre).toBe('PENDIENTE');
      // Lo que estaba en la cola de envío no se toca.
      await outbox.inicializar();
      expect(outbox.obtenerPendientes()).toHaveLength(1);
    });

    it('al descartar una foto rechazada desaparece el aviso de ese borrador y se conserva el aviso de otro', async () => {
      configurarFilesystem(new MemoryFilesystemAdapter());
      try {
        const visita = await abrirVisita();
        const otroServicioId = '55555555-5555-4555-8555-555555555557';
        await useBorradorStore.getState().iniciarBorrador(otroServicioId, { usuarioId: TECNICO_UUID });
        const archivos = new ArchivosLocalRepository();
        const foto = await archivos.guardarFoto({
          inspectionId: visita.servicioId,
          actorId: TECNICO_UUID,
          buffer: new Uint8Array([1, 2, 3]),
        });
        await archivos.marcarRechazado(foto.file_id);
        const outbox = new OutboxQueue();
        await outbox.inicializar();
        await outbox.apartarPendientes(visita.servicioId, 'Foto rechazada', CODIGO_SIN_PERMISO);

        const otroResultado = { servicioId: otroServicioId, estado: 'ARCHIVOS_PENDIENTES' } as const;
        useSincronizacionStore.setState({
          resultados: {
            [visita.servicioId]: { servicioId: visita.servicioId, estado: 'SIN_PERMISO' },
            [otroServicioId]: otroResultado,
          },
        });
        await useSincronizacionStore.getState().refrescarFallidas();
        await flushMicrotasks();
        expect(useSincronizacionStore.getState().operacionesFallidas).toBe(1);
        expect(testRuntime.getTextContent(testRuntime.getByTestId('barra-sincronizacion'))).toContain('El servidor no aceptó 1 servicio');

        (testRuntime.getByTestId('boton-ver-borradores').props.onPress as () => void)();
        await flushMicrotasks();
        await (testRuntime.getByTestId(`modal-descartar-${visita.servicioId}`).props.onPress as () => Promise<void>)();
        await flushMicrotasks();
        await boton('Descartar')!.onPress!();
        await flushMicrotasks();

        expect(useSincronizacionStore.getState().resultados).toEqual({ [otroServicioId]: otroResultado });
        expect(useSincronizacionStore.getState().operacionesFallidas).toBe(0);
        expect(await archivos.obtenerPorId(foto.file_id)).toBeNull();
        expect(useBorradorStore.getState().borradores.map((b) => b.servicioId)).toEqual([otroServicioId]);
        const aviso = testRuntime.getTextContent(testRuntime.getByTestId('barra-sincronizacion'));
        expect(aviso).not.toContain('El servidor no aceptó');
        expect(aviso).toContain('Sin enviar: 1 servicio');
      } finally {
        useSincronizacionStore.setState({ resultados: {}, operacionesFallidas: 0 });
        reiniciarFilesystemPorDefecto();
      }
    });
  });

  it('muestra las observaciones del servicio contratado (spec §7.3) en la tarjeta de la visita, solo para leer', async () => {
    vi.spyOn(MobileApiClient.prototype, 'obtenerAgenda').mockImplementation(async (fecha: string) => ({
      fecha,
      visitas: crearVisitasDePrueba(fecha, TECNICO_UUID).map((v, i) => (i === 0 ? { ...v, servicioObservaciones: 'Coordinar ingreso con vigilancia' } : v)) as never,
    }));
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(testRuntime.getTextContent()).toContain('Indicaciones del servicio: Coordinar ingreso con vigilancia'));
  });

  it('no muestra códigos internos en las etiquetas de la agenda', async () => {
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(useAgendaStore.getState().cargando).toBe(false));
    const texto = testRuntime.getTextContent();
    expect(texto).toContain('Tomar visita');
    expect(texto).not.toMatch(/\(C1\d\)|§/);
  });

  it('con la sesión vencida lo dice claramente y no pierde nada (401)', async () => {
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));
    const visita = useAgendaStore.getState().items[0];
    useSincronizacionStore.setState({
      resultados: {
        [visita.servicioId]: { servicioId: visita.servicioId, estado: 'SESION_VENCIDA', error: MENSAJE_SESION_VENCIDA },
      },
    });
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('aviso-sesion-vencida')).not.toBeNull();
    expect(testRuntime.getTextContent()).toContain('Su sesión venció. Inicie sesión nuevamente cuando tenga señal.');
    useSincronizacionStore.setState({ resultados: {} });
  });

  it('Agenda unifica visitas asignadas y disponibles sin asignar, y Sedes agrupa por cliente con filtro por servicio y limpiar búsqueda', async () => {
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThan(0));

    // En Agenda aparecen ambas secciones sin cambiar de pestaña
    expect(testRuntime.queryByTestId('seccion-asignadas')).not.toBeNull();
    expect(testRuntime.queryByTestId('seccion-disponibles')).not.toBeNull();

    // Ir a Sedes: agrupa por cliente y permite filtrar por texto y limpiar con botón X
    (testRuntime.getByTestId('tab-sedes').props.onPress as () => void)();
    await flushMicrotasks();
    await vi.waitFor(() => expect(useAgendaStore.getState().sedesActivas.length).toBeGreaterThan(0));

    const primerClienteId = useAgendaStore.getState().sedesActivas[0].clienteId;
    expect(testRuntime.queryByTestId(`grupo-cliente-${primerClienteId}`)).not.toBeNull();

    (testRuntime.getByTestId('input-buscar-sede').props.onChangeText as (t: string) => void)('lurin');
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('boton-limpiar-busqueda-sede')).not.toBeNull();
    expect(testRuntime.getTextContent()).toContain('CD_LURIN');

    (testRuntime.getByTestId('boton-limpiar-busqueda-sede').props.onPress as () => void)();
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('boton-limpiar-busqueda-sede')).toBeNull();
  });

  it('al iniciar una segunda visita conserva la primera como borrador activo y muestra "2 servicios en curso" con modal para alternar', async () => {
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThanOrEqual(2));

    const [visita1, visita2] = useAgendaStore.getState().items;

    // 1. Atender visita 1 y volver a la agenda (queda pendiente)
    await (testRuntime.getByTestId(`boton-atender-${visita1.id}`).props.onPress as () => Promise<void>)();
    await flushMicrotasks();
    await (testRuntime.getByTestId('cabecera-formulario-volver').props.onPress as () => Promise<void>)();
    await flushMicrotasks();

    // 2. Atender visita 2 y volver a la agenda (ahora hay 2 pendientes)
    await (testRuntime.getByTestId(`boton-atender-${visita2.id}`).props.onPress as () => Promise<void>)();
    await flushMicrotasks();
    await (testRuntime.getByTestId('cabecera-formulario-volver').props.onPress as () => Promise<void>)();
    await flushMicrotasks();

    expect(useBorradorStore.getState().borradores).toHaveLength(2);
    expect(testRuntime.getTextContent()).toContain('2 servicios en curso');
    expect(testRuntime.queryByTestId('boton-ver-borradores')).not.toBeNull();
    expect(testRuntime.queryByTestId(`boton-continuar-${visita1.id}`)).not.toBeNull();
    expect(testRuntime.queryByTestId(`boton-continuar-${visita2.id}`)).not.toBeNull();

    // 3. Abrir modal y reanudar visita 1 sin perder visita 2
    (testRuntime.getByTestId('boton-ver-borradores').props.onPress as () => void)();
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('modal-borradores')).not.toBeNull();
    (testRuntime.getByTestId(`modal-continuar-${visita1.servicioId}`).props.onPress as () => void)();
    await flushMicrotasks();

    expect(useBorradorStore.getState().borrador?.servicioId).toBe(visita1.servicioId);
    expect(useBorradorStore.getState().borradores).toHaveLength(2);
  });

  it('al volver a la agenda y continuar el servicio conserva los equipos marcados y el estado de los pasos ya revisados', async () => {
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBeGreaterThanOrEqual(2));
    const visita = useAgendaStore.getState().items[1];

    await (testRuntime.getByTestId(`boton-atender-${visita.id}`).props.onPress as () => Promise<void>)();
    await flushMicrotasks();
    irAPasoCampo(testRuntime, 'insumos');
    const equipoId = String(visita.equiposAutorizados?.[0]);
    const plegar = testRuntime.queryByTestId('boton-plegar-equipos');
    if (plegar) (plegar.props.onPress as () => void)();
    const toggle = testRuntime.getByTestId(`equipo-toggle-${equipoId}`);
    const marcadoAntes = (toggle.props.accessibilityState as { checked: boolean }).checked;
    (toggle.props.onPress as () => void)();
    irAPasoCampo(testRuntime, 'diagnostico');

    await (testRuntime.getByTestId('cabecera-formulario-volver').props.onPress as () => Promise<void>)();
    await flushMicrotasks(40);
    await (testRuntime.getByTestId(`boton-continuar-${visita.id}`).props.onPress as () => Promise<void>)();
    await flushMicrotasks(40);

    abrirListaPasos(testRuntime);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-2'))).not.toContain('Sin revisar');
    (testRuntime.getByTestId('paso-fila-2').props.onPress as () => void)();
    expect(testRuntime.getByTestId(`equipo-toggle-${equipoId}`).props.accessibilityState).toMatchObject({ checked: !marcadoAntes });
  });

  it('dos visitas del mismo servicio hoy: se ven ambas, la atendida en curso y la otra programada en espera', async () => {
    vi.spyOn(MobileApiClient.prototype, 'obtenerAgenda').mockImplementation(async (fecha: string) => {
      const [primera] = crearVisitasDePrueba(fecha, TECNICO_UUID);
      const segunda = { ...primera, id: 'a1111111-1111-4000-8000-0000000000b2', hora: '16:00' };
      return { fecha, visitas: [primera, segunda] as never };
    });
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items).toHaveLength(2));
    const [primera, segunda] = useAgendaStore.getState().items;
    expect(testRuntime.queryByTestId(`boton-atender-${primera.id}`)).not.toBeNull();
    expect(testRuntime.queryByTestId(`boton-atender-${segunda.id}`)).not.toBeNull();

    await (testRuntime.getByTestId(`boton-atender-${segunda.id}`).props.onPress as () => Promise<void>)();
    await flushMicrotasks();
    await (testRuntime.getByTestId('cabecera-formulario-volver').props.onPress as () => Promise<void>)();
    await flushMicrotasks(40);

    expect(testRuntime.queryByTestId(`boton-continuar-${segunda.id}`)).not.toBeNull();
    expect(testRuntime.queryByTestId(`boton-continuar-${primera.id}`)).toBeNull();
    expect(testRuntime.queryByTestId(`boton-atender-${primera.id}`)).toBeNull();
    const enEspera = testRuntime.getByTestId(`visita-en-espera-${primera.id}`);
    expect(testRuntime.getTextContent(enEspera)).toContain('Programada · se atiende al terminar la otra visita de este servicio');
  });

  describe('Pestaña CERRADOS (GAF-104: F1, F3, F5, F6, F7)', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('cuando la API devuelve lista vacía muestra ListEmptyComponent y NO inyecta datos ficticios ALICORP/GLORIA (F1)', async () => {
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockResolvedValue([]);

      testRuntime.render(AgendaScreen);
      await flushMicrotasks();

      const tabCerrados = testRuntime.getByTestId('tab-cerrados');
      (tabCerrados.props.onPress as () => void)();
      await flushMicrotasks();
      await vi.waitFor(() => expect(testRuntime.getTextContent()).not.toContain('Cargando servicios cerrados'));

      const texto = testRuntime.getTextContent();
      expect(texto).toContain('Sin servicios cerrados');
      expect(texto).not.toContain('GAFER-2026-ALICORP-001');
      expect(texto).not.toContain('GAFER-2026-GLORIA-004');
    });

    it('cuando la API falla muestra error real con opción de reintentar y NO inyecta datos ficticios (F1)', async () => {
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockRejectedValue(
        new ErrorDeConexion('Sin conexión al servidor de operaciones'),
      );

      testRuntime.render(AgendaScreen);
      await flushMicrotasks();

      const tabCerrados = testRuntime.getByTestId('tab-cerrados');
      (tabCerrados.props.onPress as () => void)();
      await flushMicrotasks();
      await vi.waitFor(() => expect(testRuntime.getTextContent()).not.toContain('Cargando servicios cerrados'));

      const texto = testRuntime.getTextContent();
      expect(texto).toContain('Sin conexión al servidor de operaciones');
      expect(testRuntime.queryByTestId('boton-reintentar-cerrados')).not.toBeNull();
      expect(texto).not.toContain('GAFER-2026-ALICORP-001');
      expect(texto).not.toContain('GAFER-2026-GLORIA-004');
    });

    it('muestra metadatos reales, respeta puedeSolicitarCorreccion y diferencia Ver Reporte vs Pedir Corrección (F3, F5, F6)', async () => {
      const idCerrado = 'c1111111-2222-4000-8000-000000000011';
      const idObservado = 'c1111111-2222-4000-8000-000000000012';
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockResolvedValue([
        {
          id: idCerrado,
          servicioId: 'd1111111-1111-4000-8000-000000000011',
          codigoInspeccion: 'GAFER-2026-KAPPA-099',
          estado: 'CERRADO',
          versionSync: 2,
          fechaEjecucion: '2026-11-03',
          horaInicio: '09:00',
          horaFin: '11:30',
          tecnicosParticipantes: [{ id: TECNICO_UUID, nombre: 'Juan Perez' }],
          puedeSolicitarCorreccion: true,
          clienteRazonSocial: 'KAPPA RENOVACIÓN S.A.',
          sedeNombre: 'CENTRAL_CHILCA',
          servicioTipo: 'DSF',
          snapshotCatalogos: {
            insumos: [{ nombreHistorico: 'Amonio Cuaternario', lote: 'L-99' }],
          },
        },
        {
          id: idObservado,
          servicioId: 'd1111111-1111-4000-8000-000000000012',
          codigoInspeccion: 'GAFER-2026-OBS-001',
          estado: 'OBSERVADO',
          versionSync: 2,
          fechaEjecucion: '2026-11-02',
          horaInicio: null,
          horaFin: null,
          tecnicosParticipantes: [{ id: TECNICO_UUID, nombre: 'Juan Perez' }],
          puedeSolicitarCorreccion: false,
          clienteRazonSocial: 'MINERA SUR S.A.',
          sedeNombre: 'CAMPAMENTO_NORTE',
          servicioTipo: 'LRA',
        },
      ]);

      testRuntime.render(AgendaScreen);
      await flushMicrotasks();

      (testRuntime.getByTestId('tab-cerrados').props.onPress as () => void)();
      await flushMicrotasks();
      await vi.waitFor(() => expect(testRuntime.getTextContent()).not.toContain('Cargando servicios cerrados'));

      const texto = testRuntime.getTextContent();
      expect(texto).toContain('KAPPA RENOVACIÓN S.A.');
      expect(texto).toContain('CENTRAL_CHILCA');
      expect(texto).toContain('Desinfección (DSF)');
      expect(texto).toContain('OBSERVADO');
      // La pestaña dice qué cuenta: 2 tarjetas en la lista, 1 de ellas observada (no "Cerrados (1)").
      const tab = testRuntime.getByTestId('tab-cerrados');
      expect(testRuntime.getTextContent(tab)).toBe('Cerrados1 observado');
      expect(tab.props.accessibilityLabel).toBe('Cerrados, 1 observado por corregir');
      expect(texto).not.toContain('Cerrados (1)');
      expect(testRuntime.queryByTestId(`boton-pedir-correccion-${idCerrado}`)).not.toBeNull();
      expect(testRuntime.queryByTestId(`boton-pedir-correccion-${idObservado}`)).toBeNull();

      // 1) Ver Reporte abre el modal SIN formulario de corrección abierto
      (testRuntime.getByTestId(`boton-ver-reporte-${idCerrado}`).props.onPress as () => void)();
      await flushMicrotasks();
      expect(testRuntime.queryByTestId('formulario-correccion')).toBeNull();
      expect(testRuntime.getTextContent()).toContain('Amonio Cuaternario');

      // Cerrar modal
      (testRuntime.getByTestId('boton-cerrar-modal-detalle').props.onPress as () => void)();
      await flushMicrotasks();

      // 2) Pedir Corrección abre el modal CON el formulario de corrección ya desplegado
      (testRuntime.getByTestId(`boton-pedir-correccion-${idCerrado}`).props.onPress as () => void)();
      await flushMicrotasks();
      expect(testRuntime.queryByTestId('formulario-correccion')).not.toBeNull();
      expect(testRuntime.queryByTestId('input-motivo-correccion')).not.toBeNull();
    });

    it('al confirmarse un reenvío con la pestaña abierta, vuelve a pedir la lista; sin cierres nuevos no la pide', async () => {
      const servicioId = 'd1111111-1111-4000-8000-000000000031';
      useSincronizacionStore.setState({ sincronizando: false, resultados: {} });
      const pedir = vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockResolvedValue([]);
      testRuntime.render(AgendaScreen);
      await flushMicrotasks();
      (testRuntime.getByTestId('tab-cerrados').props.onPress as () => void)();
      await vi.waitFor(() => expect(pedir).toHaveBeenCalledTimes(1));

      const cierre = { servicioId, estado: 'CERRADO' as const };
      useSincronizacionStore.setState({ resultados: { [servicioId]: cierre } });
      await vi.waitFor(() => expect(pedir).toHaveBeenCalledTimes(2));

      useSincronizacionStore.setState({ resultados: { [servicioId]: cierre } });
      await flushMicrotasks();
      expect(pedir).toHaveBeenCalledTimes(2);
      useSincronizacionStore.setState({ resultados: {} });
    });

    it('sin señal muestra la última lista descargada con su hora; al descargar bien la guarda', async () => {
      const servicio = {
        id: 'c1111111-2222-4000-8000-000000000021',
        servicioId: 'd1111111-1111-4000-8000-000000000021',
        codigoInspeccion: 'GAFER-2026-CACHE-001',
        estado: 'CERRADO',
        versionSync: 2,
        fechaEjecucion: '2026-11-03',
        horaInicio: '09:00',
        horaFin: '11:30',
        tecnicosParticipantes: [{ id: TECNICO_UUID, nombre: 'Juan Perez' }],
        puedeSolicitarCorreccion: false,
        clienteRazonSocial: 'CLIENTE EN CACHÉ S.A.',
        sedeNombre: 'SEDE_CACHE',
        servicioTipo: 'DSF',
      };
      const obtener = vi
        .spyOn(MobileApiClient.prototype, 'obtenerMisServicios')
        .mockResolvedValueOnce([servicio] as never)
        .mockRejectedValue(new ErrorDeConexion('Sin conexión al servidor de operaciones'));

      testRuntime.render(AgendaScreen);
      await flushMicrotasks();
      (testRuntime.getByTestId('tab-cerrados').props.onPress as () => void)();
      await flushMicrotasks();
      await vi.waitFor(() => expect(testRuntime.getTextContent()).toContain('CLIENTE EN CACHÉ S.A.'));
      expect(testRuntime.getTextContent()).not.toContain('Mostrando lo último descargado');
      const guardado = await new CerradosCacheRepository().obtener(TECNICO_UUID);
      expect(guardado?.servicios[0].codigoInspeccion).toBe('GAFER-2026-CACHE-001');

      // Segunda carga sin señal: se ve la copia guardada y el aviso con la hora.
      await (testRuntime.getByTestId('tab-mi-agenda').props.onPress as () => void)();
      await flushMicrotasks();
      (testRuntime.getByTestId('tab-cerrados').props.onPress as () => void)();
      await flushMicrotasks();
      await vi.waitFor(() => expect(testRuntime.getTextContent()).toMatch(/Mostrando lo último descargado \(\d{2}:\d{2}\)\. Sin señal para actualizar\./));
      expect(testRuntime.getTextContent()).toContain('CLIENTE EN CACHÉ S.A.');
      expect(testRuntime.getTextContent()).not.toContain('Sin conexión al servidor de operaciones');
      expect(obtener).toHaveBeenCalledTimes(2);
    });

    const observado = {
      id: 'c1111111-2222-4000-8000-000000000013',
      servicioId: 'd1111111-1111-4000-8000-000000000013',
      codigoInspeccion: 'GAFER-2026-OBS-002',
      estado: 'OBSERVADO' as const,
      versionSync: 3,
      fechaEjecucion: '2026-11-02',
      horaInicio: null,
      horaFin: null,
      tecnicosParticipantes: [{ id: TECNICO_UUID, nombre: 'Juan Perez' }],
      puedeSolicitarCorreccion: false,
      clienteRazonSocial: 'MINERA SUR S.A.',
      sedeNombre: 'CAMPAMENTO_NORTE',
      servicioTipo: 'DRT',
      observacion: {
        motivo: 'Falta la firma del cliente en el acta',
        fecha: '2026-11-04T15:00:00.000Z',
        autor: { usuario: 'SUPERVISOR1', rol: 'SUPERVISOR' },
        documentoId: 'e1111111-2222-4000-8000-000000000001',
        documentoCodigo: 'INF-2026-0007',
      },
    };

    const INSUMO_OBS = 'f1111111-2222-4000-8000-0000000000a1';
    const EQUIPO_OBS = 'f1111111-2222-4000-8000-0000000000b1';
    const PROYECTO_OBS = 'f1111111-2222-4000-8000-0000000000c1';
    const datosCorreccion = {
      inspeccionId: observado.id,
      servicioId: observado.servicioId,
      campo: null,
      acta: null,
      configServicio: {
        proyectoId: PROYECTO_OBS,
        sedeDireccion: 'Km 12 Carretera Central',
        tipoServicio: 'DSF' as const,
        requiereCertificado: false,
        insumosAutorizados: [
          { insumoId: INSUMO_OBS, nombreComercial: 'Cloro real', principioActivo: 'Hipoclorito', dosisReferencial: '5 ml/L', unidadMedida: 'L' },
        ],
        equiposAutorizados: [{ id: EQUIPO_OBS, nombre: 'Aspersora real', codigoInterno: 'EQ-77', tipo: 'ASPERSION' }],
        dosisReferencial: {},
      },
    };

    async function abrirCerrados() {
      testRuntime.render(AgendaScreen);
      await flushMicrotasks();
      (testRuntime.getByTestId('tab-cerrados').props.onPress as () => void)();
      await flushMicrotasks();
      await vi.waitFor(() => expect(testRuntime.getTextContent()).not.toContain('Cargando servicios cerrados'));
    }

    it('un servicio OBSERVADO muestra el motivo de la devolución', async () => {
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockResolvedValue([observado]);
      await abrirCerrados();

      const motivo = testRuntime.getByTestId(`motivo-observacion-${observado.id}`);
      expect(testRuntime.getTextContent(motivo)).toContain('Falta la firma del cliente en el acta');
      expect(testRuntime.getTextContent(motivo)).toContain('SUPERVISOR1');
      expect(testRuntime.getTextContent(motivo)).toContain('INF-2026-0007');
    });

    it('el informe observado aún no tiene número (se asigna al aprobar): lo dice en vez de mostrar «null»', async () => {
      const sinNumero = { ...observado, observacion: { ...observado.observacion, documentoCodigo: null } };
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockResolvedValue([sinNumero]);
      await abrirCerrados();

      const motivo = testRuntime.getTextContent(testRuntime.getByTestId(`motivo-observacion-${observado.id}`));
      expect(motivo).toContain('Informe sin número');
      expect(motivo).not.toContain('null');
    });

    it('un servicio OBSERVADO se reabre como borrador para corregir y reenviar a la misma inspección', async () => {
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockResolvedValue([observado]);
      const obtenerDatos = vi.spyOn(MobileApiClient.prototype, 'obtenerDatosCorreccion').mockResolvedValue(datosCorreccion);
      useAgendaStore.setState({ serviciosCerrados: [observado.servicioId] });
      await abrirCerrados();

      await (testRuntime.getByTestId(`boton-corregir-${observado.id}`).props.onPress as () => Promise<void>)();
      await flushMicrotasks();

      expect(testRuntime.queryByTestId('cabecera-formulario')).not.toBeNull();
      const borrador = useBorradorStore.getState().borrador;
      expect(borrador?.servicioId).toBe(observado.servicioId);
      expect(borrador?.usuarioId).toBe(TECNICO_UUID);
      expect(borrador?.clienteRazonSocial).toBe('MINERA SUR S.A.');
      expect(useAgendaStore.getState().serviciosCerrados).not.toContain(observado.servicioId);
      expect(obtenerDatos).toHaveBeenCalledWith(observado.id, 'token-test');
      // El formulario nace con la configuración REAL del servicio (no con datos de ejemplo).
      expect(borrador?.configServicio?.proyectoId).toBe(PROYECTO_OBS);
      expect(borrador?.configServicio?.equiposAutorizados).toEqual(datosCorreccion.configServicio.equiposAutorizados);
      // Al sincronizar se usa la inspección observada (no se crea otra) y al finalizar se vuelve a cerrar.
      expect(await new EnviosServicioRepository().obtener(observado.servicioId)).toMatchObject({
        inspeccionId: observado.id,
        cierre: 'SIN_SOLICITAR',
      });
    });

    it('sin señal al corregir no cambia nada, conserva lo local y muestra el aviso en la pestaña de cerrados', async () => {
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockResolvedValue([observado]);
      vi.spyOn(MobileApiClient.prototype, 'obtenerDatosCorreccion').mockRejectedValue(new ErrorDeConexion('sin señal'));
      useAgendaStore.setState({ serviciosCerrados: [observado.servicioId] });
      await abrirCerrados();

      await (testRuntime.getByTestId(`boton-corregir-${observado.id}`).props.onPress as () => Promise<void>)();
      await flushMicrotasks();

      expect(testRuntime.queryByTestId('cabecera-formulario')).toBeNull();
      expect(testRuntime.getTextContent()).toContain('Necesita conexión para traer los datos del servicio. Intente de nuevo cuando tenga señal.');
      expect(useBorradorStore.getState().borrador).toBeNull();
      expect(await new EnviosServicioRepository().obtener(observado.servicioId)).toBeNull();
    });

    it('si el cierre se hizo sin los insumos/equipos, la tarjeta del cerrado lo avisa', async () => {
      const envios = new EnviosServicioRepository();
      await envios.registrarSeccionFinalizada(observado.servicioId, TECNICO_UUID, { quedanSeccionesAbiertas: false });
      await envios.marcarCerrado(observado.servicioId, 'Insumos o equipos no registrados en el servidor; avise a la oficina.');
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockResolvedValue([
        { ...observado, estado: 'CERRADO', observacion: null, puedeSolicitarCorreccion: true },
      ]);
      await abrirCerrados();
      await vi.waitFor(() => expect(testRuntime.queryByTestId(`aviso-cierre-${observado.id}`)).not.toBeNull());
      expect(testRuntime.getTextContent(testRuntime.getByTestId(`aviso-cierre-${observado.id}`))).toContain(
        'Insumos o equipos no registrados en el servidor; avise a la oficina.',
      );
    });

    it('un servicio CERRADO no ofrece corregir y reenviar', async () => {
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockResolvedValue([
        { ...observado, estado: 'CERRADO', observacion: null, puedeSolicitarCorreccion: true },
      ]);
      await abrirCerrados();
      expect(testRuntime.queryByTestId(`boton-corregir-${observado.id}`)).toBeNull();
      expect(testRuntime.queryByTestId(`motivo-observacion-${observado.id}`)).toBeNull();
    });

    it('si la sesión venció al cargar los cerrados, lo dice claramente', async () => {
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockRejectedValue(new SesionVencidaError());
      await abrirCerrados();
      expect(testRuntime.getTextContent()).toContain(MENSAJE_SESION_VENCIDA);
    });

    it('con la sesión vencida y una copia guardada, muestra la copia pero no culpa a la señal', async () => {
      await new CerradosCacheRepository().guardar(TECNICO_UUID, [observado]);
      vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockRejectedValue(new SesionVencidaError());
      await abrirCerrados();
      await vi.waitFor(() => expect(testRuntime.getTextContent()).toContain('MINERA SUR S.A.'));
      expect(testRuntime.getTextContent()).toContain(MENSAJE_SESION_VENCIDA);
      expect(testRuntime.getTextContent()).not.toContain('Sin señal para actualizar');
    });

    it('no apila el aviso de agenda desactualizada al cambiar a Sedes activas', async () => {
      useAgendaStore.setState({
        agendaDesactualizada: true,
        motivoAgendaDesactualizada: 'SIN_CONEXION',
        sedesDesactualizadas: true,
        motivoSedesDesactualizadas: 'SIN_CONEXION',
      });
      testRuntime.render(AgendaScreen);
      await flushMicrotasks();
      expect(testRuntime.getTextContent()).toContain('Sin conexión: se muestra la última agenda guardada.');
      expect(testRuntime.getTextContent()).not.toContain('Sin conexión: se muestran las últimas sedes guardadas.');

      (testRuntime.getByTestId('tab-sedes').props.onPress as () => void)();
      await flushMicrotasks();
      expect(testRuntime.getTextContent()).not.toContain('Sin conexión: se muestra la última agenda guardada.');
      expect(testRuntime.getTextContent()).toContain('Sin conexión: se muestran las últimas sedes guardadas.');
    });
  });
});
