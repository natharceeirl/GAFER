/**
 * operaciones-visitas.e2e-spec.ts
 * GAF-72 contra PostgreSQL real: Administración y Supervisión programan, reprograman, asignan o quitan el titular y
 * cancelan visitas; lo programado aparece en la agenda de la app (GET /operaciones/agenda) y cada cambio queda auditado.
 */
import { randomUUID } from 'crypto';
import {
  AgendaResponseSchema,
  TecnicosProgramablesResponseSchema,
  VisitaProgramacionSchema,
  VisitasPaginaSchema,
} from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { Api, api, crearEscenario, Escenario } from '../support/fixtures';
import { fechaHoyLima } from '../../src/shared/fecha-hoy';

/** Fecha de Lima desplazada `dias` desde hoy: las visitas se programan de hoy en adelante. */
function enDias(dias: number): string {
  const [a, m, d] = fechaHoyLima().split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

describe('GAF-72: programación de visitas (PostgreSQL E2E)', () => {
  let t: TestApp;
  let http: Api;
  let supervisor: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });
  beforeEach(async () => {
    await resetDb(t.db);
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.PROGRAMA');
  });
  afterAll(async () => {
    await t.close();
  });

  const comoTecnico = (esc: Escenario, usuario = 'JPEREZ') => autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario });

  async function programar(esc: Escenario, cuerpo: Record<string, unknown> = {}) {
    return http.post('/operaciones/visitas', { servicioId: esc.servicioId, fecha: enDias(3), hora: '09:30', ...cuerpo }, supervisor);
  }

  async function eventosAuditoria(visitaId: string) {
    const res = await t.db.query(
      `SELECT accion, actor_usuario, actor_rol, modulo, payload_anterior, payload_nuevo FROM auditoria_eventos
       WHERE entidad = 'visita' AND entidad_id = $1 ORDER BY created_at`,
      [visitaId],
    );
    return res.rows;
  }

  it('una visita programada con titular aparece en la agenda de ese técnico y no en la de otro', async () => {
    const esc = await crearEscenario(http);
    const otro = await crearEscenario(http);
    const fecha = enDias(3);

    const res = await programar(esc, { tecnicoTitularId: esc.tecnicoId, observaciones: 'Coordinar con vigilancia' });
    expect(res.status).toBe(201);
    const creada = VisitaProgramacionSchema.parse(res.body);
    expect(creada).toMatchObject({
      fecha,
      hora: '09:30',
      clienteId: esc.clienteId,
      proyectoId: esc.proyectoId,
      servicioId: esc.servicioId,
      tecnicoTitularId: esc.tecnicoId,
      tecnicoTitularNombre: 'Juan Perez Gomez',
      observaciones: 'Coordinar con vigilancia',
      estadoCampo: 'PENDIENTE',
      servicioTipo: 'DRT',
      editable: true,
      origen: 'PROGRAMADA',
    });

    const agendaTitular = AgendaResponseSchema.parse((await http.get(`/operaciones/agenda?fecha=${fecha}`, comoTecnico(esc))).body);
    expect(agendaTitular.visitas.map((v) => v.id)).toEqual([creada.id]);
    expect(agendaTitular.visitas[0].hora).toBe('09:30');

    const agendaOtro = AgendaResponseSchema.parse((await http.get(`/operaciones/agenda?fecha=${fecha}`, comoTecnico(otro, 'OTRO'))).body);
    expect(agendaOtro.visitas).toEqual([]);
  });

  it('una visita sin titular aparece en la agenda de cualquier técnico (decisión C12)', async () => {
    const esc = await crearEscenario(http);
    const otro = await crearEscenario(http);
    const res = await programar(esc);
    expect(res.status).toBe(201);
    expect(res.body.tecnicoTitularId).toBeNull();

    for (const tecnico of [comoTecnico(esc), comoTecnico(otro, 'OTRO')]) {
      const agenda = AgendaResponseSchema.parse((await http.get(`/operaciones/agenda?fecha=${enDias(3)}`, tecnico)).body);
      expect(agenda.visitas.map((v) => v.id)).toEqual([res.body.id]);
    }
  });

  it('queda auditada la programación con el actor de la sesión', async () => {
    const esc = await crearEscenario(http);
    const res = await programar(esc);

    expect(await eventosAuditoria(res.body.id)).toEqual([
      expect.objectContaining({
        accion: 'PROGRAMAR_VISITA',
        actor_usuario: 'SUP.PROGRAMA',
        actor_rol: 'SUPERVISOR',
        modulo: 'OPERACIONES',
        payload_anterior: null,
        payload_nuevo: expect.objectContaining({ servicioId: esc.servicioId, fecha: enDias(3), hora: '09:30', tecnicoTitularId: null }),
      }),
    ]);
  });

  it('rechaza fecha inexistente o pasada, hora inválida y un titular que no es técnico activo (400 con el campo)', async () => {
    const esc = await crearEscenario(http);
    const supervisorPersonal = await t.db.query(`SELECT id FROM personal WHERE usuario = 'SUP.PROGRAMA'`);

    const inexistente = await programar(esc, { fecha: '2027-02-29' });
    expect(inexistente.status).toBe(400);
    expect(inexistente.body.errors[0].path).toBe('fecha');

    const pasada = await programar(esc, { fecha: enDias(-1) });
    expect(pasada.status).toBe(400);
    expect(pasada.body.errors).toEqual([{ path: 'fecha', message: expect.stringMatching(/pasada/) }]);

    expect((await programar(esc, { hora: '7:00' })).status).toBe(400);

    const noTecnico = await programar(esc, { tecnicoTitularId: supervisorPersonal.rows[0].id });
    expect(noTecnico.status).toBe(400);
    expect(noTecnico.body.errors).toEqual([{ path: 'tecnicoTitularId', message: expect.stringMatching(/técnico operador/) }]);

    await t.db.query(`UPDATE personal SET estado = 'INACTIVO' WHERE id = $1`, [esc.tecnicoId]);
    expect((await programar(esc, { tecnicoTitularId: esc.tecnicoId })).status).toBe(400);
    expect((await programar(esc, { tecnicoTitularId: randomUUID() })).status).toBe(400);

    const visitas = await t.db.query('SELECT count(*)::int AS n FROM visitas');
    expect(visitas.rows[0].n).toBe(0);
  });

  it('404 si el servicio no existe; 409 si está concluido o cancelado', async () => {
    const esc = await crearEscenario(http);
    expect((await http.post('/operaciones/visitas', { servicioId: randomUUID(), fecha: enDias(1), hora: '08:00' }, supervisor)).status).toBe(404);

    await t.db.query(`UPDATE servicios_contratados SET estado_trabajo = 'CONCLUIDO' WHERE id = $1`, [esc.servicioId]);
    const concluido = await programar(esc);
    expect(concluido.status).toBe(409);
    expect(concluido.body.message).toMatch(/está concluido/);

    await t.db.query(`UPDATE servicios_contratados SET estado_trabajo = 'CANCELADO' WHERE id = $1`, [esc.servicioId]);
    expect((await programar(esc)).status).toBe(409);
  });

  it('lista con filtros (rango, servicio, sede, cliente, técnico, sin titular) y paginación', async () => {
    const a = await crearEscenario(http);
    const b = await crearEscenario(http);
    const v1 = (await programar(a, { fecha: enDias(1), hora: '08:00', tecnicoTitularId: a.tecnicoId })).body.id;
    const v2 = (await programar(a, { fecha: enDias(2), hora: '10:00' })).body.id;
    const v3 = (await programar(b, { fecha: enDias(5), hora: '07:00', tecnicoTitularId: b.tecnicoId })).body.id;

    const listar = async (consulta: string) => {
      const res = await http.get(`/operaciones/visitas${consulta}`, supervisor);
      expect(res.status).toBe(200);
      return VisitasPaginaSchema.parse(res.body);
    };

    expect((await listar('')).items.map((v) => v.id)).toEqual([v1, v2, v3]);
    expect((await listar(`?desde=${enDias(2)}&hasta=${enDias(5)}`)).items.map((v) => v.id)).toEqual([v2, v3]);
    expect((await listar(`?servicioId=${b.servicioId}`)).items.map((v) => v.id)).toEqual([v3]);
    expect((await listar(`?proyectoId=${a.proyectoId}`)).items.map((v) => v.id)).toEqual([v1, v2]);
    expect((await listar(`?clienteId=${b.clienteId}`)).items.map((v) => v.id)).toEqual([v3]);
    expect((await listar(`?tecnicoTitularId=${a.tecnicoId}`)).items.map((v) => v.id)).toEqual([v1]);
    expect((await listar('?sinTitular=true')).items.map((v) => v.id)).toEqual([v2]);

    const pagina = await listar('?limit=2&offset=1');
    expect(pagina.total).toBe(3);
    expect(pagina.items.map((v) => v.id)).toEqual([v2, v3]);
    expect(pagina.items[1]).toMatchObject({ clienteCodigoCorto: expect.stringMatching(/^QA/), sedeNombre: expect.stringMatching(/^PLANTA_/) });

    expect((await http.get(`/operaciones/visitas?desde=${enDias(5)}&hasta=${enDias(1)}`, supervisor)).status).toBe(400);
  });

  it('reprograma, asigna y quita el titular; la agenda lo refleja y cada cambio queda auditado', async () => {
    const esc = await crearEscenario(http);
    const otro = await crearEscenario(http);
    const id = (await programar(esc, { tecnicoTitularId: esc.tecnicoId })).body.id;

    const movida = await http.patch(`/operaciones/visitas/${id}`, { fecha: enDias(4), hora: '11:15' }, supervisor);
    expect(movida.status).toBe(200);
    expect(VisitaProgramacionSchema.parse(movida.body)).toMatchObject({ fecha: enDias(4), hora: '11:15', tecnicoTitularId: esc.tecnicoId });

    const reasignada = await http.patch(`/operaciones/visitas/${id}`, { tecnicoTitularId: otro.tecnicoId }, supervisor);
    expect(reasignada.body.tecnicoTitularId).toBe(otro.tecnicoId);
    const agendaAntes = AgendaResponseSchema.parse((await http.get(`/operaciones/agenda?fecha=${enDias(4)}`, comoTecnico(esc))).body);
    expect(agendaAntes.visitas).toEqual([]);

    const sinTitular = await http.patch(`/operaciones/visitas/${id}`, { tecnicoTitularId: null }, supervisor);
    expect(sinTitular.body).toMatchObject({ tecnicoTitularId: null, tecnicoTitularNombre: null });
    const agenda = AgendaResponseSchema.parse((await http.get(`/operaciones/agenda?fecha=${enDias(4)}`, comoTecnico(esc))).body);
    expect(agenda.visitas.map((v) => v.id)).toEqual([id]);

    const eventos = await eventosAuditoria(id);
    expect(eventos.map((e) => e.accion)).toEqual(['PROGRAMAR_VISITA', 'ACTUALIZAR_VISITA', 'ACTUALIZAR_VISITA', 'ACTUALIZAR_VISITA']);
    expect(eventos[1]).toMatchObject({
      payload_anterior: { fecha: enDias(3), hora: '09:30' },
      payload_nuevo: { fecha: enDias(4), hora: '11:15' },
    });
    expect(eventos[3]).toMatchObject({ payload_anterior: { tecnicoTitularId: otro.tecnicoId }, payload_nuevo: { tecnicoTitularId: null } });

    expect((await http.patch(`/operaciones/visitas/${id}`, {}, supervisor)).status).toBe(400);
    expect((await http.patch(`/operaciones/visitas/${id}`, { fecha: enDias(-2) }, supervisor)).status).toBe(400);
    expect((await http.patch(`/operaciones/visitas/${randomUUID()}`, { hora: '10:00' }, supervisor)).status).toBe(404);
  });

  it('cancelar elimina la visita sin inspección, la saca de la agenda y lo audita', async () => {
    const esc = await crearEscenario(http);
    const id = (await programar(esc)).body.id;

    const res = await http.delete(`/operaciones/visitas/${id}`, supervisor);
    expect(res.status).toBe(204);
    const agenda = AgendaResponseSchema.parse((await http.get(`/operaciones/agenda?fecha=${enDias(3)}`, comoTecnico(esc))).body);
    expect(agenda.visitas).toEqual([]);
    expect((await eventosAuditoria(id)).map((e) => e.accion)).toEqual(['PROGRAMAR_VISITA', 'CANCELAR_VISITA']);
    expect((await http.delete(`/operaciones/visitas/${id}`, supervisor)).status).toBe(404);
  });

  it('con una inspección vinculada o ya en curso, no se reprograma ni se cancela (409) y la inspección no se pierde', async () => {
    const esc = await crearEscenario(http);
    const conInspeccion = (await programar(esc)).body.id;
    const enCurso = (await programar(esc, { hora: '15:00' })).body.id;
    const inspeccionId = randomUUID();
    await t.db.query(
      `INSERT INTO inspecciones (id, servicio_id, visita_id, codigo_inspeccion, fecha_ejecucion) VALUES ($1, $2, $3, 'INS-GAF72', CURRENT_DATE)`,
      [inspeccionId, esc.servicioId, conInspeccion],
    );
    await t.db.query(`UPDATE visitas SET estado_campo = 'EN_CURSO' WHERE id = $1`, [enCurso]);

    for (const id of [conInspeccion, enCurso]) {
      const patch = await http.patch(`/operaciones/visitas/${id}`, { fecha: enDias(6) }, supervisor);
      expect(patch.status).toBe(409);
      expect(patch.body.message).toMatch(/inspección iniciada/);
      expect((await http.patch(`/operaciones/visitas/${id}`, { tecnicoTitularId: esc.tecnicoId }, supervisor)).status).toBe(409);
      expect((await http.delete(`/operaciones/visitas/${id}`, supervisor)).status).toBe(409);
    }

    const vinculo = await t.db.query('SELECT visita_id FROM inspecciones WHERE id = $1', [inspeccionId]);
    expect(vinculo.rows[0].visita_id).toBe(conInspeccion);
    const lista = VisitasPaginaSchema.parse((await http.get('/operaciones/visitas', supervisor)).body);
    expect(lista.items.map((v) => [v.id, v.editable])).toEqual([
      [conInspeccion, false],
      [enCurso, false],
    ]);
    expect((await eventosAuditoria(conInspeccion)).map((e) => e.accion)).toEqual(['PROGRAMAR_VISITA']);
  });

  it('si la app vincula una inspección mientras se cancela, la cancelación espera y responde 409 sin desenganchar la inspección', async () => {
    const esc = await crearEscenario(http);
    const id = (await programar(esc)).body.id;
    const inspeccionId = randomUUID();
    const app = await t.db.connect();
    try {
      await app.query('BEGIN');
      await app.query(
        `INSERT INTO inspecciones (id, servicio_id, visita_id, codigo_inspeccion, fecha_ejecucion) VALUES ($1, $2, $3, 'INS-CARRERA', CURRENT_DATE)`,
        [inspeccionId, esc.servicioId, id],
      );
      const cancelacion = http.delete(`/operaciones/visitas/${id}`, supervisor).then((r) => r);
      // La cancelación queda bloqueada por la vinculación sin confirmar; se confirma después.
      await new Promise((r) => setTimeout(r, 300));
      await app.query('COMMIT');

      expect((await cancelacion).status).toBe(409);
    } finally {
      app.release();
    }
    const vinculo = await t.db.query('SELECT visita_id FROM inspecciones WHERE id = $1', [inspeccionId]);
    expect(vinculo.rows[0].visita_id).toBe(id);
  });

  it('ofrece como titulares solo técnicos operadores activos', async () => {
    const esc = await crearEscenario(http);
    const inactivo = await crearEscenario(http);
    await t.db.query(`UPDATE personal SET estado = 'INACTIVO' WHERE id = $1`, [inactivo.tecnicoId]);

    const res = await http.get('/operaciones/visitas/tecnicos', supervisor);
    expect(res.status).toBe(200);
    const { tecnicos } = TecnicosProgramablesResponseSchema.parse(res.body);
    expect(tecnicos).toEqual([{ id: esc.tecnicoId, nombreCompleto: 'Juan Perez Gomez' }]);
  });

  it('el Técnico no programa ni lista la programación (403)', async () => {
    const esc = await crearEscenario(http);
    const tecnico = comoTecnico(esc);
    expect((await http.post('/operaciones/visitas', { servicioId: esc.servicioId, fecha: enDias(1), hora: '08:00' }, tecnico)).status).toBe(403);
    expect((await http.get('/operaciones/visitas', tecnico)).status).toBe(403);
  });
});
