import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { DatosCorreccion, ResumenServicioTecnico } from '@gafer/contracts';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { ErrorDeConexion, SesionVencidaError, MENSAJE_SESION_VENCIDA } from '../../../shared/api/api-client';
import { BorradorRepository } from '../../operaciones/model/borrador-repository';
import { EnviosServicioRepository } from '../../operaciones/model/envios-servicio.repository';
import { useBorradorStore } from '../../operaciones/model/use-borrador-store';
import { useAgendaStore, MENSAJE_CORRECCION_SIN_CONEXION, MENSAJE_CORRECCION_OTRA_ATENCION, ItemAgenda } from './agenda';
import { crearFuenteDePrueba } from './agenda.fixtures';

const TECNICO = '33333333-3333-4000-8000-000000000001';
const INSPECCION = 'c1111111-2222-4000-8000-000000000013';
const OTRA_INSPECCION = 'c9999999-2222-4000-8000-000000000099';
const SERVICIO = 'd1111111-1111-4000-8000-000000000013';
const PROYECTO = 'b1111111-1111-4000-8000-000000000013';
const INSUMO = 'f1111111-2222-4000-8000-0000000000a1';
const EQUIPO = 'f1111111-2222-4000-8000-0000000000b1';

const servicio: ResumenServicioTecnico = {
  id: INSPECCION,
  servicioId: SERVICIO,
  codigoInspeccion: 'GAFER-2026-OBS-002',
  estado: 'OBSERVADO',
  versionSync: 3,
  fechaEjecucion: '2026-11-02',
  tecnicosParticipantes: [{ id: TECNICO, nombre: 'Juan Perez' }],
  puedeSolicitarCorreccion: false,
  clienteRazonSocial: 'MINERA SUR S.A.',
  sedeNombre: 'CAMPAMENTO_NORTE',
  servicioTipo: 'LTG',
};

function datos(campo: Record<string, unknown> | null = null): DatosCorreccion {
  return {
    inspeccionId: INSPECCION,
    servicioId: SERVICIO,
    campo,
    acta: null,
    configServicio: {
      proyectoId: PROYECTO,
      sedeDireccion: 'Km 12',
      tipoServicio: 'LTG',
      requiereCertificado: false,
      insumosAutorizados: [{ insumoId: INSUMO, nombreComercial: 'Cloro real', principioActivo: 'Hipoclorito', dosisReferencial: '5 ml/L', unidadMedida: 'L' }],
      equiposAutorizados: [{ id: EQUIPO, nombre: 'Aspersora real', codigoInterno: 'EQ-77', tipo: 'ASPERSION' }],
      dosisReferencial: {},
    },
  };
}

describe('reabrirServicioObservado (corregir y reenviar)', () => {
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useAgendaStore.getState().reiniciarEstado();
    useBorradorStore.setState({ borrador: null, borradores: [], colaEnvioPendiente: false, errorPersistencia: null });
    await useAgendaStore.getState().cargarAgenda(TECNICO, crearFuenteDePrueba(TECNICO, { visitas: [] }));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await cerrarBaseDeDatos();
  });

  it('trae los datos del servidor y crea el borrador de la misma inspección con la configuración real', async () => {
    const obtener = vi.fn().mockResolvedValue(datos({ observacionesLibre: 'lo que escribí', equipos: [EQUIPO] }));
    expect(await useAgendaStore.getState().reabrirServicioObservado(servicio, { obtener })).toBe(true);

    expect(obtener).toHaveBeenCalledWith(INSPECCION);
    const borrador = await new BorradorRepository().obtenerPorServicioId(SERVICIO, TECNICO);
    expect(borrador?.configServicio?.proyectoId).toBe(PROYECTO);
    expect(borrador?.datosCampo?.observacionesLibre).toBe('lo que escribí');
    expect(borrador?.datosCampo?.estado).toBe('BORRADOR');
    expect(borrador?.datosCampo?.equipos).toEqual([EQUIPO]);
    expect(await new EnviosServicioRepository().obtener(SERVICIO)).toMatchObject({ inspeccionId: INSPECCION, cierre: 'SIN_SOLICITAR' });
    expect(useBorradorStore.getState().borrador?.servicioId).toBe(SERVICIO);
  });

  it('sin señal no borra ni cambia nada local y avisa con un mensaje claro', async () => {
    // Una copia local anterior debe seguir intacta (aquí no hay ninguna: nada debe aparecer).
    const antes = await new BorradorRepository().obtenerPorServicioId(SERVICIO, TECNICO);
    const obtener = vi.fn().mockRejectedValue(new ErrorDeConexion());

    expect(await useAgendaStore.getState().reabrirServicioObservado(servicio, { obtener })).toBe(false);

    expect(useBorradorStore.getState().errorPersistencia).toBe(MENSAJE_CORRECCION_SIN_CONEXION);
    expect(await new BorradorRepository().obtenerPorServicioId(SERVICIO, TECNICO)).toEqual(antes);
    expect(await new EnviosServicioRepository().obtener(SERVICIO)).toBeNull();
  });

  it('con la sesión vencida lo dice claramente y no cambia nada', async () => {
    const obtener = vi.fn().mockRejectedValue(new SesionVencidaError());
    expect(await useAgendaStore.getState().reabrirServicioObservado(servicio, { obtener })).toBe(false);
    expect(useBorradorStore.getState().errorPersistencia).toBe(MENSAJE_SESION_VENCIDA);
    expect(await new EnviosServicioRepository().obtener(SERVICIO)).toBeNull();
  });

  it('continúa una corrección a medias de la misma inspección sin pedir nada a la red', async () => {
    const primera = vi.fn().mockResolvedValue(datos({ observacionesLibre: 'original' }));
    await useAgendaStore.getState().reabrirServicioObservado(servicio, { obtener: primera });
    await useBorradorStore.getState().actualizarObservaciones('avance del técnico');
    const guardado = await new BorradorRepository().obtenerPorServicioId(SERVICIO, TECNICO);

    const sinRed = vi.fn().mockRejectedValue(new ErrorDeConexion());
    expect(await useAgendaStore.getState().reabrirServicioObservado(servicio, { obtener: sinRed })).toBe(true);

    expect(sinRed).not.toHaveBeenCalled();
    const despues = await new BorradorRepository().obtenerPorServicioId(SERVICIO, TECNICO);
    expect(despues?.observaciones).toBe('avance del técnico');
    expect(despues?.datosCampo).toEqual(guardado?.datosCampo);
    expect(despues?.configServicio).toEqual(guardado?.configServicio);
  });

  it('no pisa otra inspección del mismo servicio que está abierta o pendiente de envío', async () => {
    const envios = new EnviosServicioRepository();
    await envios.registrarAtencion(SERVICIO, { usuarioId: TECNICO, visitaId: null });
    await envios.reabrirParaCorreccion(SERVICIO, { usuarioId: TECNICO, inspeccionId: OTRA_INSPECCION, visitaId: null });
    await useBorradorStore.getState().iniciarBorrador(SERVICIO, { usuarioId: TECNICO });
    const obtener = vi.fn().mockResolvedValue(datos());

    expect(await useAgendaStore.getState().reabrirServicioObservado(servicio, { obtener })).toBe(false);

    expect(obtener).not.toHaveBeenCalled();
    expect(useBorradorStore.getState().errorPersistencia).toBe(MENSAJE_CORRECCION_OTRA_ATENCION);
    expect((await envios.obtener(SERVICIO))?.inspeccionId).toBe(OTRA_INSPECCION);
  });

  it('un borrador de esta corrección sin datos útiles se rellena con lo del servidor', async () => {
    const envios = new EnviosServicioRepository();
    await envios.reabrirParaCorreccion(SERVICIO, { usuarioId: TECNICO, inspeccionId: INSPECCION, visitaId: null });
    await useBorradorStore.getState().iniciarBorrador(SERVICIO, { usuarioId: TECNICO });
    expect((await new BorradorRepository().obtenerPorServicioId(SERVICIO, TECNICO))?.datosCampo).toBeUndefined();

    const obtener = vi.fn().mockResolvedValue(datos({ observacionesLibre: 'del servidor' }));
    expect(await useAgendaStore.getState().reabrirServicioObservado(servicio, { obtener })).toBe(true);

    expect(obtener).toHaveBeenCalledOnce();
    expect((await new BorradorRepository().obtenerPorServicioId(SERVICIO, TECNICO))?.datosCampo?.observacionesLibre).toBe('del servidor');
  });

  it('es atómico: si falla el registro del envío no queda el borrador a medias', async () => {
    vi.spyOn(EnviosServicioRepository.prototype, 'reabrirParaCorreccion').mockRejectedValue(new Error('disco lleno'));
    const obtener = vi.fn().mockResolvedValue(datos({ observacionesLibre: 'x' }));

    expect(await useAgendaStore.getState().reabrirServicioObservado(servicio, { obtener })).toBe(false);

    expect(await new BorradorRepository().obtenerPorServicioId(SERVICIO, TECNICO)).toBeNull();
    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(useBorradorStore.getState().errorPersistencia).toContain('disco lleno');
  });
});

describe('visita ya atendida (EN_REVISION)', () => {
  const visita = (id: string, estadoCampo: ItemAgenda['estadoCampo']): ItemAgenda => ({
    id,
    fecha: new Date().toISOString().slice(0, 10),
    hora: '09:00',
    clienteId: 'cli-1',
    clienteRazonSocial: 'ALICORP',
    proyectoId: 'proy-1',
    sedeNombre: 'PLANTA',
    sedeDireccion: 'Av 1',
    servicioId: 'srv-1',
    servicioTipo: 'DESINSECTACION',
    tecnicoTitularId: TECNICO,
    observaciones: '',
    estadoCampo,
  });

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useAgendaStore.getState().reiniciarEstado();
    useBorradorStore.setState({ borrador: null, borradores: [], colaEnvioPendiente: false, errorPersistencia: null });
  });
  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  it('no se puede iniciar y no crea borrador; otra visita del mismo servicio sigue disponible', async () => {
    const atendida = visita('v-atendida', 'EN_REVISION');
    const otra = visita('v-otra', 'PENDIENTE');
    await useAgendaStore.getState().cargarAgenda(TECNICO, crearFuenteDePrueba(TECNICO, { visitas: [atendida, otra] }));

    expect(await useAgendaStore.getState().iniciarAtencionVisita('v-atendida')).toBe(false);
    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(await useAgendaStore.getState().iniciarAtencionVisita('v-otra')).toBe(true);
  });

  it('un borrador abierto de otra visita del servicio no la vuelve a EN_CURSO', async () => {
    await new EnviosServicioRepository().registrarAtencion('srv-1', { usuarioId: TECNICO, visitaId: 'v-otra' });
    await useBorradorStore.getState().iniciarBorrador('srv-1', { usuarioId: TECNICO });
    await useAgendaStore.getState().cargarAgenda(
      TECNICO,
      crearFuenteDePrueba(TECNICO, { visitas: [visita('v-atendida', 'EN_REVISION'), visita('v-otra', 'PENDIENTE')] }),
    );
    const estados = Object.fromEntries(useAgendaStore.getState().items.map((i) => [i.id, i.estadoCampo]));
    expect(estados).toEqual({ 'v-atendida': 'EN_REVISION', 'v-otra': 'EN_CURSO' });
  });
});
