import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { EnviosServicioRepository } from './envios-servicio.repository';

const SERVICIO = '11111111-2222-4333-8444-555555555555';
const VISITA = '66666666-2222-4333-8444-555555555555';
const OTRA_VISITA = '77777777-2222-4333-8444-555555555555';
const USUARIO = '33333333-3333-4000-8000-000000000001';
const INSPECCION = '99999999-8888-4777-8666-555555555555';

describe('EnviosServicioRepository (cierre del servicio en el servidor)', () => {
  let repo: EnviosServicioRepository;

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    const db = await inicializarBaseDeDatos();
    repo = new EnviosServicioRepository(db);
  });
  afterEach(async () => cerrarBaseDeDatos());

  it('recuerda la visita que se atiende para crear la inspección ligada a ella', async () => {
    await repo.registrarAtencion(SERVICIO, { usuarioId: USUARIO, visitaId: VISITA });
    const envio = await repo.obtener(SERVICIO);
    expect(envio).toMatchObject({ servicioId: SERVICIO, usuarioId: USUARIO, visitaId: VISITA, cierre: 'SIN_SOLICITAR' });
  });

  it('una atención en sede sin visita no guarda visita', async () => {
    await repo.registrarAtencion(SERVICIO, { usuarioId: USUARIO, visitaId: null });
    expect((await repo.obtener(SERVICIO))?.visitaId).toBeNull();
  });

  it('finalizar una sección con otra aún abierta espera; sin secciones abiertas pide el cierre', async () => {
    await repo.registrarAtencion(SERVICIO, { usuarioId: USUARIO, visitaId: VISITA });
    await repo.registrarSeccionFinalizada(SERVICIO, USUARIO, { quedanSeccionesAbiertas: true });
    expect((await repo.obtener(SERVICIO))?.cierre).toBe('ESPERANDO_SECCIONES');
    expect(await repo.listarCierresPendientes()).toEqual([]);

    await repo.registrarSeccionFinalizada(SERVICIO, USUARIO, { quedanSeccionesAbiertas: false });
    expect((await repo.obtener(SERVICIO))?.cierre).toBe('PENDIENTE');
    expect((await repo.obtener(SERVICIO))?.visitaId).toBe(VISITA);
    expect(await repo.listarCierresPendientes()).toEqual([SERVICIO]);
  });

  it('pedir el cierre de lo que esperaba otra sección lo deja pendiente; sin nada finalizado no pide nada', async () => {
    expect(await repo.solicitarCierreSiHayEnviado(SERVICIO)).toBe(false);
    await repo.registrarSeccionFinalizada(SERVICIO, USUARIO, { quedanSeccionesAbiertas: true });
    expect(await repo.solicitarCierreSiHayEnviado(SERVICIO)).toBe(true);
    expect(await repo.listarCierresPendientes()).toEqual([SERVICIO]);
  });

  it('marca el cierre confirmado, registra fallos y no pisa un cierre pendiente al volver a atender', async () => {
    await repo.registrarSeccionFinalizada(SERVICIO, USUARIO, { quedanSeccionesAbiertas: false });
    await repo.guardarInspeccion(SERVICIO, INSPECCION);
    await repo.registrarFalloCierre(SERVICIO, 'sin red');
    let envio = await repo.obtener(SERVICIO);
    expect(envio).toMatchObject({ cierre: 'PENDIENTE', inspeccionId: INSPECCION, intentosCierre: 1, ultimoError: 'sin red' });

    // Un cierre pendiente no se pierde aunque se vuelva a abrir la visita.
    await repo.registrarAtencion(SERVICIO, { usuarioId: USUARIO, visitaId: OTRA_VISITA });
    expect((await repo.obtener(SERVICIO))?.cierre).toBe('PENDIENTE');

    await repo.marcarCerrado(SERVICIO);
    envio = await repo.obtener(SERVICIO);
    expect(envio).toMatchObject({ cierre: 'CERRADO', ultimoError: null });
    expect(await repo.listarCierresPendientes()).toEqual([]);
    expect(await repo.listarCerradosEnTelefono()).toEqual([SERVICIO]);
  });

  it('volver a atender un servicio ya cerrado empieza una atención nueva: sin la inspección ni el cierre anteriores', async () => {
    await repo.registrarAtencion(SERVICIO, { usuarioId: USUARIO, visitaId: null });
    await repo.guardarInspeccion(SERVICIO, INSPECCION);
    await repo.registrarSeccionFinalizada(SERVICIO, USUARIO, {
      quedanSeccionesAbiertas: false,
      datosCierre: { insumosAplicados: [], equiposUsados: [] } as never,
      avisoCierre: 'aviso viejo',
    });
    await repo.marcarCerrado(SERVICIO);

    await repo.registrarAtencion(SERVICIO, { usuarioId: USUARIO, visitaId: null });

    expect(await repo.obtener(SERVICIO)).toMatchObject({
      cierre: 'SIN_SOLICITAR',
      inspeccionId: null,
      datosCierre: null,
      avisoCierre: null,
    });
  });

  it('solo cuenta como cerrado en el celular lo pendiente o confirmado desde el inicio del día indicado', async () => {
    await repo.registrarSeccionFinalizada(SERVICIO, USUARIO, { quedanSeccionesAbiertas: false });
    await repo.marcarCerrado(SERVICIO);
    const futuro = new Date(Date.now() + 3600 * 1000).toISOString();
    const pasado = new Date(Date.now() - 3600 * 1000).toISOString();
    expect(await repo.listarCerradosEnTelefono(pasado)).toEqual([SERVICIO]);
    expect(await repo.listarCerradosEnTelefono(futuro)).toEqual([]);
  });

  it('reabrir un servicio observado lo deja editable con su inspección y visita', async () => {
    await repo.registrarSeccionFinalizada(SERVICIO, USUARIO, { quedanSeccionesAbiertas: false });
    await repo.marcarCerrado(SERVICIO);

    await repo.reabrirParaCorreccion(SERVICIO, { usuarioId: USUARIO, inspeccionId: INSPECCION, visitaId: VISITA });

    expect(await repo.obtener(SERVICIO)).toMatchObject({
      cierre: 'SIN_SOLICITAR',
      inspeccionId: INSPECCION,
      visitaId: VISITA,
    });
    expect(await repo.listarCerradosEnTelefono()).toEqual([]);
  });

  it('separa las atenciones del mismo servicio y permite recuperar o descartar un cierre rechazado', async () => {
    const otroUsuario = '33333333-3333-4000-8000-000000000002';
    const primera = new EnviosServicioRepository(undefined, USUARIO);
    const segunda = new EnviosServicioRepository(undefined, otroUsuario);
    await primera.registrarAtencion(SERVICIO, { usuarioId: USUARIO, visitaId: VISITA });
    await primera.registrarSeccionFinalizada(SERVICIO, USUARIO, { quedanSeccionesAbiertas: false });
    await primera.registrarFalloCierre(SERVICIO, 'No participa en esta inspección', true);
    await segunda.registrarAtencion(SERVICIO, { usuarioId: otroUsuario, visitaId: OTRA_VISITA });
    await segunda.registrarSeccionFinalizada(SERVICIO, otroUsuario, { quedanSeccionesAbiertas: false });
    expect(await primera.listarCierresPendientes()).toEqual([]);
    expect(await segunda.listarCierresRechazados()).toEqual([]);
    expect(await primera.obtener(SERVICIO)).toMatchObject({ visitaId: VISITA, cierre: 'RECHAZADO' });

    await primera.reintentarCierre(SERVICIO);
    expect(await primera.listarCierresPendientes()).toEqual([SERVICIO]);
    await primera.registrarFalloCierre(SERVICIO, 'No participa en esta inspección', true);
    await primera.descartarCierreRechazado(SERVICIO);
    expect(await primera.listarCierresRechazados()).toEqual([]);
    expect(await segunda.obtener(SERVICIO)).toMatchObject({ visitaId: OTRA_VISITA, cierre: 'PENDIENTE' });
  });
});
