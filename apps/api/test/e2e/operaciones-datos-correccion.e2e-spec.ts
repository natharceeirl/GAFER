/**
 * operaciones-datos-correccion.e2e-spec.ts
 * Corrección de un servicio devuelto (OBSERVADO) contra la aplicación real y PostgreSQL:
 * GET /operaciones/inspecciones/:id/datos-correccion devuelve lo que el técnico envió y la configuración del servicio,
 * y la visita pasa PENDIENTE -> EN_CURSO -> EN_REVISION -> EN_CURSO -> EN_REVISION según su inspección (estado derivado).
 */
import { randomUUID } from 'crypto';
import { AgendaResponseSchema, DatosCorreccionSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { Api, api, crearEscenario, Escenario } from '../support/fixtures';
import { fechaHoyLima } from '../../src/shared/fecha-hoy';

const MOTIVO = 'Falta el lote del cebo y la posición de la estación 1';
const DNI = '12345678';

describe('Corrección de un servicio observado (datos-correccion y estado de la visita)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let otro: Escenario;
  let ajeno: Escenario;
  let tecnico: Record<string, string>;
  let tecnicoOtro: Record<string, string>;
  let tecnicoAjeno: Record<string, string>;
  let supervisor: Record<string, string>;
  let visitaId: string;
  let inspeccionId: string;
  let documentoId: string;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });
  afterAll(async () => {
    await t.close();
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
    otro = await crearEscenario(http);
    ajeno = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.COR' });
    tecnicoOtro = autorizacion('TECNICO_OPERADOR', { id: otro.tecnicoId, usuario: 'TEC.OTRO' });
    tecnicoAjeno = autorizacion('TECNICO_OPERADOR', { id: ajeno.tecnicoId, usuario: 'TEC.AJENO' });
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.COR');

    // Visita de hoy sin titular: cualquier técnico puede sumarse a su inspección.
    const visita = await http.post('/operaciones/visitas', { servicioId: esc.servicioId, fecha: fechaHoyLima(), hora: '09:00' }, supervisor);
    expect(visita.status).toBe(201);
    visitaId = visita.body.id;
  });

  const estadoVisita = async () => {
    const lista = await http.get(`/operaciones/visitas?servicioId=${esc.servicioId}`, supervisor);
    const agenda = AgendaResponseSchema.parse((await http.get(`/operaciones/agenda?fecha=${fechaHoyLima()}`, tecnico)).body);
    const enAgenda = agenda.visitas.find((v) => v.id === visitaId)?.estadoCampo;
    const enLista = lista.body.items.find((v: { id: string }) => v.id === visitaId).estadoCampo;
    expect(enAgenda).toBe(enLista);
    return enLista as string;
  };

  const operacion = (tipo: string, payload: Record<string, unknown>) => ({
    operationId: randomUUID(),
    tipo,
    agregadoId: inspeccionId,
    actorId: esc.tecnicoId,
    clienteTimestamp: new Date().toISOString(),
    payload,
  });

  const formulario = (observacionesLibre: string) => ({
    servicioId: esc.servicioId,
    estado: 'ENVIADO_A_REVISION',
    observacionesLibre,
    personalDetalle: [{ nombre: 'Juan Perez', cargo: 'Operador', dni: DNI }],
    insumos: [{ insumoId: esc.insumoId, aplicado: true, lote: 'L-1', cantidad: '1.5' }],
  });
  const acta = () => ({
    servicioId: esc.servicioId,
    planillaEstaciones: [{ numero: 1, estado: 'SIN_CONSUMO' }],
  });
  const ESTACION_ID = randomUUID();

  async function abrirYEnviar() {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId, visitaId }, tecnico);
    expect(abierta.status).toBe(201);
    inspeccionId = abierta.body.id;
    expect((await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId, visitaId }, tecnicoOtro)).status).toBe(201);
    const lote = await http.post(
      `/operaciones/inspecciones/${inspeccionId}/sincronizar`,
      {
        operaciones: [
          operacion('REGISTRO_ESTACION', { numeroEstacion: 1, estacionId: ESTACION_ID, posicionEnImagen: { x: 0.3, y: 0.6 } }),
          operacion('REGISTRO_SERVICIO_DRT', acta()),
          operacion('REGISTRO_SERVICIO_CAMPO', formulario('Primera versión')),
        ],
      },
      tecnico,
    );
    expect(lote.status).toBe(201);
    expect(lote.body.procesadas).toHaveLength(3);
  }

  const cerrar = () =>
    http.post(
      `/operaciones/inspecciones/${inspeccionId}/cerrar`,
      { consumos: [{ insumoId: esc.insumoId, dosisAplicada: '5 ml/L', lote: 'L-1', cantidadUtilizada: 1.5 }], equiposIds: [esc.equipoId] },
      tecnico,
    );

  async function observar() {
    const { rows } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    documentoId = rows[0].id;
    const res = await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'OBSERVADO', motivo: MOTIVO }, supervisor);
    expect(res.status).toBe(201);
  }

  const datos = (quien: Record<string, string>, id = inspeccionId) => http.get(`/operaciones/inspecciones/${id}/datos-correccion`, quien);

  it('cerrar, observar, traer los datos, reenviar y volver a cerrar: mismo documento y número, visita EN_CURSO -> EN_REVISION', async () => {
    expect(await estadoVisita()).toBe('PENDIENTE');
    await abrirYEnviar();
    expect(await estadoVisita()).toBe('EN_CURSO');
    expect((await cerrar()).status).toBe(201);
    expect(await estadoVisita()).toBe('EN_REVISION');
    const [original] = (await t.db.query('SELECT id, codigo, numero_correlativo FROM documentos WHERE inspeccion_id = $1', [inspeccionId])).rows;

    await observar();
    expect(await estadoVisita()).toBe('EN_CURSO');

    const res = await datos(tecnico);
    expect(res.status).toBe(200);
    const correccion = DatosCorreccionSchema.parse(res.body);
    expect(correccion.inspeccionId).toBe(inspeccionId);
    expect(correccion.campo).toMatchObject({ observacionesLibre: 'Primera versión' });
    expect(correccion.campo).not.toHaveProperty('operationId');
    expect(correccion.campo).not.toHaveProperty('clienteTimestamp');
    expect(correccion.acta).not.toHaveProperty('operationId');
    expect((correccion.acta as { planillaEstaciones: unknown[] }).planillaEstaciones[0]).toMatchObject({
      numero: 1,
      estacionId: ESTACION_ID,
      posicionEnImagen: { x: 0.3, y: 0.6 },
    });
    // El servicio no autorizaba insumos ni equipos: lo cerrado se suma para no perderse al reenviar.
    expect(correccion.configServicio).toMatchObject({ proyectoId: esc.proyectoId, tipoServicio: 'DRT', requiereCertificado: true, sedeDireccion: 'Carretera Costanera Km 12' });
    expect(correccion.configServicio.insumosAutorizados.map((i) => i.insumoId)).toEqual([esc.insumoId]);
    expect(correccion.configServicio.equiposAutorizados.map((e) => e.id)).toEqual([esc.equipoId]);

    // Se reenvía lo corregido (operación nueva) y se vuelve a cerrar la MISMA inspección.
    const reenvio = await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { operaciones: [operacion('REGISTRO_SERVICIO_CAMPO', formulario('Corregido'))] }, tecnico);
    expect(reenvio.status).toBe(201);
    expect((await cerrar()).status).toBe(201);
    expect(await estadoVisita()).toBe('EN_REVISION');
    const documentos = (await t.db.query('SELECT id, codigo, numero_correlativo, estado FROM documentos WHERE inspeccion_id = $1', [inspeccionId])).rows;
    expect(documentos).toEqual([{ ...original, estado: 'ENVIADO_A_REVISION' }]);

    // Observada otra vez, los datos son los del último envío.
    await observar();
    expect((await datos(tecnico)).body.campo).toMatchObject({ observacionesLibre: 'Corregido' });
  });

  it('el DNI del personal solo vuelve al técnico que lo envió; otro participante lo recibe vacío; el supervisor lo ve', async () => {
    await abrirYEnviar();
    await cerrar();
    await observar();

    expect((await datos(tecnico)).body.campo.personalDetalle[0].dni).toBe(DNI);
    expect((await datos(tecnicoOtro)).body.campo.personalDetalle[0]).toEqual({ nombre: 'Juan Perez', cargo: 'Operador', dni: '' });
    expect((await datos(supervisor)).body.campo.personalDetalle[0].dni).toBe(DNI);
  });

  it('403 a un técnico que no participa, 409 si no está OBSERVADO, 404 si no existe y 400 con un id inválido', async () => {
    await abrirYEnviar();
    expect((await datos(tecnico)).status).toBe(409); // BORRADOR
    await cerrar();
    expect((await datos(tecnico)).status).toBe(409); // CERRADO
    await observar();

    expect((await datos(tecnicoAjeno)).status).toBe(403);
    expect((await datos(tecnico, randomUUID())).status).toBe(404);
    expect((await datos(tecnico, 'no-es-uuid')).status).toBe(400);
  });

  it('sin sesión responde 401', async () => {
    await abrirYEnviar();
    const res = await api(t.baseUrl, null).get(`/operaciones/inspecciones/${inspeccionId}/datos-correccion`);
    expect(res.status).toBe(401);
  });

  it('una inspección observada sin lo enviado (datos de ejemplo) devuelve campo y acta nulos', async () => {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId, visitaId }, tecnico);
    inspeccionId = abierta.body.id;
    await cerrar();
    await observar();
    const res = await datos(tecnico);
    expect(res.status).toBe(200);
    expect(res.body.campo).toBeNull();
    expect(res.body.acta).toBeNull();
    expect(res.body.configServicio.insumosAutorizados).toHaveLength(1);
  });

  it('con varias visitas del mismo servicio en días distintos, cada una tiene su estado', async () => {
    await abrirYEnviar();
    await cerrar();
    const manana = new Date(Date.parse(`${fechaHoyLima()}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const otraVisita = await http.post('/operaciones/visitas', { servicioId: esc.servicioId, fecha: manana, hora: '10:00' }, supervisor);
    expect(otraVisita.status).toBe(201);
    const lista = await http.get(`/operaciones/visitas?servicioId=${esc.servicioId}`, supervisor);
    const porId = Object.fromEntries(lista.body.items.map((v: { id: string; estadoCampo: string; editable: boolean }) => [v.id, v]));
    expect(porId[visitaId]).toMatchObject({ estadoCampo: 'EN_REVISION', editable: false });
    expect(porId[otraVisita.body.id]).toMatchObject({ estadoCampo: 'PENDIENTE', editable: true });
  });
});
