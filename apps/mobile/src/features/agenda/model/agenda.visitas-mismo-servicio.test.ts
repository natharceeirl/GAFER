import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { EnviosServicioRepository } from '../../operaciones/model/envios-servicio.repository';
import { useBorradorStore } from '../../operaciones/model/use-borrador-store';
import { envioCorrespondeAVisita, estadosVisitasAgenda, useAgendaStore, type ItemAgenda } from './agenda';
import { crearFuenteDePrueba } from './agenda.fixtures';

const TECNICO = '33333333-3333-4000-8000-000000000001';

const visita = (id: string, hora: string, extra: Partial<ItemAgenda> = {}): ItemAgenda => ({
  id,
  fecha: new Date().toISOString().slice(0, 10),
  hora,
  clienteId: 'cli-1',
  clienteRazonSocial: 'CLIENTE',
  proyectoId: 'proy-1',
  sedeNombre: 'SEDE',
  sedeDireccion: 'Av 1',
  servicioId: 'srv-1',
  servicioTipo: 'DESINSECTACION',
  tecnicoTitularId: TECNICO,
  observaciones: '',
  estadoCampo: 'PENDIENTE',
  ...extra,
});

describe('estadosVisitasAgenda: dos visitas del mismo servicio el mismo día', () => {
  const manana = visita('v-manana', '08:00');
  const tarde = visita('v-tarde', '15:00');
  const otroServicio = visita('v-otro', '10:00', { servicioId: 'srv-2' });
  const sinNada = { serviciosEnCurso: new Set<string>(), serviciosCerrados: [] as string[], atenciones: {} };

  it('sin atención abierta ambas visitas se pueden atender', () => {
    expect(estadosVisitasAgenda([manana, tarde, otroServicio], sinNada)).toEqual({
      'v-manana': 'PENDIENTE',
      'v-tarde': 'PENDIENTE',
      'v-otro': 'PENDIENTE',
    });
  });

  it('se ven las dos: la que se atiende queda en curso y la otra programada en espera', () => {
    const estados = estadosVisitasAgenda([manana, tarde, otroServicio], {
      ...sinNada,
      serviciosEnCurso: new Set(['srv-1']),
      atenciones: { 'srv-1': { visitaId: 'v-tarde', cierre: 'SIN_SOLICITAR' } },
    });
    expect(estados).toEqual({ 'v-manana': 'EN_ESPERA', 'v-tarde': 'EN_CURSO', 'v-otro': 'PENDIENTE' });
  });

  it('un borrador de la versión anterior (sin la visita registrada) se asigna a la primera visita sin atender', () => {
    const estados = estadosVisitasAgenda([manana, tarde], { ...sinNada, serviciosEnCurso: new Set(['srv-1']) });
    expect(estados).toEqual({ 'v-manana': 'EN_CURSO', 'v-tarde': 'EN_ESPERA' });
  });

  it('cerrada la primera, la otra espera el envío y se puede atender cuando el servidor confirmó el cierre', () => {
    const pendiente = estadosVisitasAgenda([manana, tarde], {
      ...sinNada,
      serviciosCerrados: ['srv-1'],
      atenciones: { 'srv-1': { visitaId: 'v-manana', cierre: 'PENDIENTE' } },
    });
    expect(pendiente).toEqual({ 'v-manana': 'CERRADA', 'v-tarde': 'EN_ESPERA' });

    const confirmado = estadosVisitasAgenda([visita('v-manana', '08:00', { estadoCampo: 'EN_REVISION' }), tarde], {
      ...sinNada,
      serviciosCerrados: ['srv-1'],
      atenciones: { 'srv-1': { visitaId: 'v-manana', cierre: 'CERRADO' } },
    });
    expect(confirmado).toEqual({ 'v-manana': 'CERRADA', 'v-tarde': 'PENDIENTE' });
  });

  it('una visita ya atendida en el servidor se ve atendida', () => {
    const estados = estadosVisitasAgenda([visita('v-manana', '08:00', { estadoCampo: 'EN_REVISION' }), tarde], {
      ...sinNada,
      serviciosEnCurso: new Set(['srv-1']),
      atenciones: { 'srv-1': { visitaId: 'v-tarde', cierre: 'SIN_SOLICITAR' } },
    });
    expect(estados).toEqual({ 'v-manana': 'ATENDIDA', 'v-tarde': 'EN_CURSO' });
  });
});

describe('agenda: atender la segunda visita del mismo servicio', () => {
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useAgendaStore.getState().reiniciarEstado();
    useBorradorStore.setState({ borrador: null, borradores: [], colaEnvioPendiente: false, errorPersistencia: null });
  });
  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  it('con la primera en curso la otra no se inicia (no se mezclan en el mismo borrador)', async () => {
    await useAgendaStore
      .getState()
      .cargarAgenda(TECNICO, crearFuenteDePrueba(TECNICO, { visitas: [visita('v-manana', '08:00'), visita('v-tarde', '15:00')] }));
    expect(await useAgendaStore.getState().iniciarAtencionVisita('v-manana')).toBe(true);
    expect(useAgendaStore.getState().atenciones['srv-1']).toEqual({ visitaId: 'v-manana', cierre: 'SIN_SOLICITAR' });

    expect(await useAgendaStore.getState().iniciarAtencionVisita('v-tarde')).toBe(false);
    expect((await new EnviosServicioRepository().obtener('srv-1'))?.visitaId).toBe('v-manana');
  });

  it('recuerda qué visita se atiende al recargar (lo guardado en el teléfono)', async () => {
    await new EnviosServicioRepository().registrarAtencion('srv-1', { usuarioId: TECNICO, visitaId: 'v-tarde' });
    await useBorradorStore.getState().iniciarBorrador('srv-1', { usuarioId: TECNICO });
    await useAgendaStore
      .getState()
      .cargarAgenda(TECNICO, crearFuenteDePrueba(TECNICO, { visitas: [visita('v-manana', '08:00'), visita('v-tarde', '15:00')] }));
    await useAgendaStore.getState().refrescarServiciosCerrados();
    expect(useAgendaStore.getState().atenciones['srv-1']).toEqual({ visitaId: 'v-tarde', cierre: 'SIN_SOLICITAR' });
  });

  it('confirmado el cierre de la primera, la segunda se atiende como una atención nueva', async () => {
    const envios = new EnviosServicioRepository();
    await envios.registrarAtencion('srv-1', { usuarioId: TECNICO, visitaId: 'v-manana' });
    await envios.guardarInspeccion('srv-1', 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
    await envios.registrarSeccionFinalizada('srv-1', TECNICO, { quedanSeccionesAbiertas: false });
    await envios.marcarCerrado('srv-1');
    await useAgendaStore.getState().cargarAgenda(
      TECNICO,
      crearFuenteDePrueba(TECNICO, {
        visitas: [visita('v-manana', '08:00', { estadoCampo: 'EN_REVISION' }), visita('v-tarde', '15:00')],
      }),
    );
    await useAgendaStore.getState().refrescarServiciosCerrados();
    expect(useAgendaStore.getState().serviciosCerrados).toContain('srv-1');

    expect(await useAgendaStore.getState().iniciarAtencionVisita('v-tarde')).toBe(true);
    expect(await envios.obtener('srv-1')).toMatchObject({ visitaId: 'v-tarde', inspeccionId: null, cierre: 'SIN_SOLICITAR' });
    expect(useAgendaStore.getState().serviciosCerrados).not.toContain('srv-1');
  });
});

describe('envioCorrespondeAVisita: el resultado del envío se guarda por servicio', () => {
  const manana = visita('v-manana', '08:00');
  const tarde = visita('v-tarde', '15:00');
  const items = [manana, tarde];
  const muestran = (estados: Parameters<typeof envioCorrespondeAVisita>[2], atenciones: Parameters<typeof envioCorrespondeAVisita>[3]) =>
    items.filter((v) => envioCorrespondeAVisita(v, items, estados, atenciones)).map((v) => v.id);

  it('la visita de la tarde, sin atender, no figura como enviada cuando se cerró la de la mañana', () => {
    const atenciones = { [manana.servicioId]: { visitaId: 'v-manana', cierre: 'CERRADO' as const } };
    expect(muestran({ 'v-manana': 'CERRADA', 'v-tarde': 'PENDIENTE' }, atenciones)).toEqual(['v-manana']);
    expect(muestran({ 'v-manana': 'ATENDIDA', 'v-tarde': 'PENDIENTE' }, atenciones)).toEqual(['v-manana']);
  });

  it('sin saber qué visita se atendió, lo muestra la que está en curso o cerrada', () => {
    expect(muestran({ 'v-manana': 'ATENDIDA', 'v-tarde': 'EN_CURSO' }, {})).toEqual(['v-tarde']);
  });

  it('con una sola visita del servicio en el día, siempre lo muestra', () => {
    expect(envioCorrespondeAVisita(manana, [manana], { 'v-manana': 'PENDIENTE' }, {})).toBe(true);
  });
});
