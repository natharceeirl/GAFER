/**
 * operaciones-agenda.e2e-spec.ts
 * GAF-112 contra PostgreSQL real: GET /operaciones/agenda devuelve las visitas del día validadas contra el contrato,
 * con el técnico viendo solo las suyas y las abiertas.
 */
import { randomUUID } from 'crypto';
import { AgendaResponseSchema, SedesActivasResponseSchema, UltimaVisitaServicioResponseSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion } from '../support/auth';
import { resetDb } from '../support/db';
import { Api, api, crearEscenario } from '../support/fixtures';

describe('GAF-112: agenda del técnico (PostgreSQL E2E)', () => {
  let t: TestApp;
  let http: Api;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });
  beforeEach(async () => {
    await resetDb(t.db);
  });
  afterAll(async () => {
    await t.close();
  });

  async function visita(esc: { clienteId: string; proyectoId: string; servicioId: string }, titular: string | null, fecha: string, hora: string) {
    const id = randomUUID();
    await t.db.query(
      `INSERT INTO visitas (id, cliente_id, proyecto_id, servicio_id, tecnico_titular_id, fecha, hora) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, esc.clienteId, esc.proyectoId, esc.servicioId, titular, fecha, hora],
    );
    return id;
  }

  it('el técnico ve sus visitas y las abiertas del día, no las de otro ni las de otra fecha', async () => {
    const esc = await crearEscenario(http);
    const otro = await crearEscenario(http);
    const propia = await visita(esc, esc.tecnicoId, '2026-11-30', '09:30:00');
    const abierta = await visita(esc, null, '2026-11-30', '08:00:00');
    await visita(esc, otro.tecnicoId, '2026-11-30', '10:00:00');
    await visita(esc, esc.tecnicoId, '2026-12-01', '09:00:00');

    const res = await http.get('/operaciones/agenda?fecha=2026-11-30', autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' }));
    expect(res.status).toBe(200);
    const cuerpo = AgendaResponseSchema.parse(res.body);
    expect(cuerpo.visitas.map((v) => v.id)).toEqual([abierta, propia]);
    expect(cuerpo.visitas.map((v) => v.hora)).toEqual(['08:00', '09:30']);
    expect(cuerpo.visitas[1].fecha).toBe('2026-11-30');
    expect(cuerpo.visitas[1].tecnicoTitularNombre).toBe('Juan Perez Gomez');
    expect(cuerpo.visitas[0].tecnicoTitularNombre).toBeNull();
    expect(cuerpo.visitas[1].servicioTipo).toBe('DRT');
    expect(cuerpo.visitas[1].sedeNombre).toMatch(/^PLANTA_/);
  });

  it('incluye insumos y equipos autorizados con su dosis', async () => {
    const esc = await crearEscenario(http);
    await t.db.query(`UPDATE servicios_contratados SET insumos_autorizados = $2::jsonb, equipos_autorizados = $3::jsonb WHERE id = $1`, [
      esc.servicioId,
      JSON.stringify([esc.insumoId]),
      JSON.stringify([esc.equipoId]),
    ]);
    await visita(esc, esc.tecnicoId, '2026-11-30', '09:00:00');

    const res = await http.get('/operaciones/agenda?fecha=2026-11-30', autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' }));
    const [v] = AgendaResponseSchema.parse(res.body).visitas;
    expect(v.insumosAutorizados).toHaveLength(1);
    expect(v.insumosAutorizados[0]).toMatchObject({ insumoId: esc.insumoId, dosisReferencial: '5 ml/L', unidadMedida: 'L' });
    // Requisito 9: registro DIGESA y concentración del catálogo para la tarjeta del insumo.
    expect(v.insumosAutorizados[0]).toEqual(expect.objectContaining({ registroDigesa: expect.any(String), concentracion: expect.any(String) }));
    expect(v.equiposAutorizados[0]).toMatchObject({ id: esc.equipoId });
  });

  it('administración ve todas las del día; sin fecha o con fecha inválida responde 400', async () => {
    const esc = await crearEscenario(http);
    const otro = await crearEscenario(http);
    await visita(esc, esc.tecnicoId, '2026-11-30', '09:00:00');
    await visita(otro, otro.tecnicoId, '2026-11-30', '10:00:00');

    const todas = await http.get('/operaciones/agenda?fecha=2026-11-30');
    expect(AgendaResponseSchema.parse(todas.body).visitas).toHaveLength(2);
    expect((await http.get('/operaciones/agenda')).status).toBe(400);
    expect((await http.get('/operaciones/agenda?fecha=ayer')).status).toBe(400);
  });
});

describe('GAF-113: sedes activas para atender sin visita programada (PostgreSQL E2E)', () => {
  let t: TestApp;
  let http: Api;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });
  beforeEach(async () => {
    await resetDb(t.db);
  });
  afterAll(async () => {
    await t.close();
  });

  it('lista sedes activas con sus servicios atendibles, insumos y equipos, validado contra el contrato', async () => {
    const esc = await crearEscenario(http);
    await t.db.query(`UPDATE servicios_contratados SET insumos_autorizados = $2::jsonb, equipos_autorizados = $3::jsonb WHERE id = $1`, [
      esc.servicioId,
      JSON.stringify([esc.insumoId]),
      JSON.stringify([esc.equipoId]),
    ]);

    const res = await http.get('/operaciones/agenda/sedes-activas', autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' }));
    expect(res.status).toBe(200);
    const { sedes } = SedesActivasResponseSchema.parse(res.body);
    expect(sedes).toHaveLength(1);
    expect(sedes[0]).toMatchObject({ proyectoId: esc.proyectoId, clienteId: esc.clienteId, distrito: 'Mollendo' });
    expect(sedes[0].servicios).toHaveLength(1);
    expect(sedes[0].servicios[0]).toMatchObject({ servicioId: esc.servicioId, tipoServicio: 'DRT' });
    expect(sedes[0].servicios[0].insumosAutorizados[0]).toMatchObject({ insumoId: esc.insumoId, dosisReferencial: '5 ml/L' });
    expect(sedes[0].servicios[0].equiposAutorizados[0]).toMatchObject({ id: esc.equipoId });
  });

  it('excluye servicios inactivos, concluidos o cancelados, y sedes o clientes dados de baja', async () => {
    const activa = await crearEscenario(http);
    const inactivo = await crearEscenario(http);
    const concluido = await crearEscenario(http);
    const cancelado = await crearEscenario(http);
    const sedeBaja = await crearEscenario(http);
    const clienteBaja = await crearEscenario(http);
    await t.db.query(`UPDATE servicios_contratados SET estado = 'INACTIVO' WHERE id = $1`, [inactivo.servicioId]);
    await t.db.query(`UPDATE servicios_contratados SET estado_trabajo = 'CONCLUIDO' WHERE id = $1`, [concluido.servicioId]);
    await t.db.query(`UPDATE servicios_contratados SET estado_trabajo = 'CANCELADO' WHERE id = $1`, [cancelado.servicioId]);
    await t.db.query(`UPDATE proyectos SET estado = 'INACTIVO' WHERE id = $1`, [sedeBaja.proyectoId]);
    await t.db.query(`UPDATE clientes SET estado = 'INACTIVO' WHERE id = $1`, [clienteBaja.clienteId]);

    const res = await http.get('/operaciones/agenda/sedes-activas');
    const { sedes } = SedesActivasResponseSchema.parse(res.body);
    expect(sedes.map((s) => s.proyectoId)).toEqual([activa.proyectoId]);
  });

  it('una sede con dos servicios atendibles los agrupa bajo la misma sede', async () => {
    const esc = await crearEscenario(http);
    const otro = await http.post('/mantenimiento/servicios-contratados', {
      proyectoId: esc.proyectoId,
      tipoServicio: 'DSF',
      frecuencia: 'MENSUAL',
      areaTotalM2: 1000,
      areaTratarM2: 500,
    });
    expect(otro.status).toBe(201);

    const { sedes } = SedesActivasResponseSchema.parse((await http.get('/operaciones/agenda/sedes-activas')).body);
    expect(sedes).toHaveLength(1);
    expect(sedes[0].servicios.map((s) => s.tipoServicio).sort()).toEqual(['DRT', 'DSF']);
  });

  it('un servicio activo se puede atender de nuevo tras cerrar la inspección: sigue en sedes-activas y la siguiente atención abre otra inspección', async () => {
    const esc = await crearEscenario(http);
    const sesion = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' });

    const primera = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, sesion);
    expect(primera.status).toBe(201);
    // Misma atención (sin cerrar): no se duplica.
    const repetida = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, sesion);
    expect(repetida.body.id).toBe(primera.body.id);

    const cierre = await http.post(`/operaciones/inspecciones/${primera.body.id}/cerrar`, {}, sesion);
    expect(cierre.status).toBe(201);

    // El servicio contratado sigue activo y atendible.
    const { sedes } = SedesActivasResponseSchema.parse((await http.get('/operaciones/agenda/sedes-activas', sesion)).body);
    expect(sedes[0].servicios.map((s) => s.servicioId)).toEqual([esc.servicioId]);

    // Segunda visita: una inspección nueva en borrador para el mismo servicio.
    const segunda = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, sesion);
    expect(segunda.status).toBe(201);
    expect(segunda.body.id).not.toBe(primera.body.id);
    expect(segunda.body.estado).toBe('BORRADOR');
  });

  describe('última visita y área del contrato (§7.3, §8.2)', () => {
    async function inspeccionCerradaConFormulario(esc: { servicioId: string; tecnicoId: string }, payload: Record<string, unknown>) {
      const sesion = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' });
      const insp = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, sesion);
      expect(insp.status).toBe(201);
      await t.db.query(
        `INSERT INTO inspecciones_auditoria (inspeccion_id, actor_id, accion, payload_nuevo) VALUES ($1, $2, 'REGISTRO_SERVICIO_CAMPO', $3::jsonb)`,
        [insp.body.id, esc.tecnicoId, JSON.stringify(payload)],
      );
      expect((await http.post(`/operaciones/inspecciones/${insp.body.id}/cerrar`, {}, sesion)).status).toBe(201);
    }

    it('sedes-activas ya no envía la última visita de cada servicio, pero sí el área a tratar y el área total', async () => {
      const esc = await crearEscenario(http);
      await inspeccionCerradaConFormulario(esc, { areas: 'Almacén', metodos: ['Cebado'], firmanteNombre: 'Rosa', firmanteCargo: 'Jefa' });

      const res = await http.get('/operaciones/agenda/sedes-activas', autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' }));
      expect(res.status).toBe(200);
      const [servicio] = SedesActivasResponseSchema.parse(res.body).sedes[0].servicios;
      expect(res.body.sedes[0].servicios[0]).not.toHaveProperty('ultimaVisita');
      expect(servicio).toMatchObject({ areaTratarM2: 3500, areaTotalM2: 5000 });
    });

    it('la agenda del técnico envía el área a tratar del servicio', async () => {
      const esc = await crearEscenario(http);
      await t.db.query(
        `INSERT INTO visitas (id, cliente_id, proyecto_id, servicio_id, tecnico_titular_id, fecha, hora) VALUES ($1,$2,$3,$4,$5,'2026-11-30','09:00:00')`,
        [randomUUID(), esc.clienteId, esc.proyectoId, esc.servicioId, esc.tecnicoId],
      );
      const res = await http.get('/operaciones/agenda?fecha=2026-11-30', autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' }));
      expect(AgendaResponseSchema.parse(res.body).visitas[0]).toMatchObject({ areaTratarM2: 3500, areaTotalM2: 5000 });
    });

    it('la última visita se pide solo para el servicio que se abre, con contacto y diagnóstico para precargar', async () => {
      const esc = await crearEscenario(http);
      const otro = await crearEscenario(http);
      const sesion = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' });

      const sinVisitas = await http.get(`/operaciones/agenda/servicios/${esc.servicioId}/ultima-visita`, sesion);
      expect(sinVisitas.status).toBe(200);
      expect(UltimaVisitaServicioResponseSchema.parse(sinVisitas.body)).toEqual({ ultimaVisita: null });

      await inspeccionCerradaConFormulario(esc, {
        areas: 'Almacén',
        metodos: ['Cebado'],
        firmanteNombre: 'Rosa Díaz',
        firmanteCargo: 'Jefa de almacén',
        estadoGeneral: 'Bueno',
        recomendaciones: ['Evitar almacenamiento directo en el suelo'],
      });
      await inspeccionCerradaConFormulario(otro, { areas: 'Otra sede' });

      const res = await http.get(`/operaciones/agenda/servicios/${esc.servicioId}/ultima-visita`, sesion);
      expect(res.status).toBe(200);
      const { ultimaVisita } = UltimaVisitaServicioResponseSchema.parse(res.body);
      expect(ultimaVisita).toMatchObject({
        areas: 'Almacén',
        contacto: { nombre: 'Rosa Díaz', cargo: 'Jefa de almacén' },
        diagnostico: { estadoGeneral: 'Bueno', recomendaciones: ['Evitar almacenamiento directo en el suelo'] },
      });
    });

    it('un identificador de servicio inválido responde 400', async () => {
      const esc = await crearEscenario(http);
      const res = await http.get('/operaciones/agenda/servicios/no-es-uuid/ultima-visita', autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' }));
      expect(res.status).toBe(400);
    });
  });

  it('D1: los rechazos de atención llevan un código estable además del mensaje', async () => {
    const esc = await crearEscenario(http);
    const sesion = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' });
    const res = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId, visitaId: randomUUID() }, sesion);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ statusCode: 400, codigo: 'VISITA_INEXISTENTE', message: expect.stringContaining('no existe') });

    await t.db.query(`UPDATE servicios_contratados SET estado = 'INACTIVO' WHERE id = $1`, [esc.servicioId]);
    const inactivo = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, sesion);
    expect(inactivo.status).toBe(403);
    expect(inactivo.body).toMatchObject({ codigo: 'SERVICIO_INACTIVO' });
  });
});
