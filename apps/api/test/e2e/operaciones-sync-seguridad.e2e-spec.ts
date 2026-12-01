/**
 * operaciones-sync-seguridad.e2e-spec.ts
 * Seguridad y continuidad de la sincronización de campo contra la aplicación real y PostgreSQL:
 * - el técnico que abre la inspección queda como participante y puede consultarla; otro técnico no.
 */
import { randomUUID } from 'crypto';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, crearUsuarioConClave } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';

describe('Sincronización de campo: participantes, servicios recurrentes y titular', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;
  let otroTecnico: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId });
    const otro = await crearUsuarioConClave(t.db, 'TECNICO_OPERADOR');
    otroTecnico = autorizacion('TECNICO_OPERADOR', { id: otro.id, usuario: otro.usuario });
  });

  afterAll(async () => {
    await t.close();
  });

  describe('el técnico que abre la inspección participa en ella', () => {
    it('el creador la consulta por servicio y por id (200); otro técnico recibe 403', async () => {
      const creada = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
      expect(creada.status).toBe(201);

      const porServicio = await http.get(`/operaciones/inspecciones?servicioId=${esc.servicioId}`, tecnico);
      expect(porServicio.status).toBe(200);
      expect(porServicio.body.id).toBe(creada.body.id);
      expect(porServicio.body.tecnicosParticipantes.map((p: { id: string }) => p.id)).toEqual([esc.tecnicoId]);

      const porId = await http.get(`/operaciones/inspecciones/${creada.body.id}`, tecnico);
      expect(porId.status).toBe(200);

      const ajenoPorServicio = await http.get(`/operaciones/inspecciones?servicioId=${esc.servicioId}`, otroTecnico);
      expect(ajenoPorServicio.status).toBe(403);
      const ajenoPorId = await http.get(`/operaciones/inspecciones/${creada.body.id}`, otroTecnico);
      expect(ajenoPorId.status).toBe(403);
    });
  });

  describe('servicios recurrentes: una inspección cerrada no bloquea la visita siguiente', () => {
    it('tras cerrar, la consulta por servicio no devuelve la cerrada y el técnico abre un borrador nuevo', async () => {
      const primera = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
      expect(primera.status).toBe(201);
      const cierre = await http.post(`/operaciones/inspecciones/${primera.body.id}/cerrar`, {}, tecnico);
      expect(cierre.status).toBe(201);

      const consulta = await http.get(`/operaciones/inspecciones?servicioId=${esc.servicioId}`, tecnico);
      expect(consulta.status).toBe(200);
      expect(consulta.body?.id).toBeUndefined();

      const segunda = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
      expect(segunda.status).toBe(201);
      expect(segunda.body.id).not.toBe(primera.body.id);
      expect(segunda.body.estado).toBe('BORRADOR');

      const abierta = await http.get(`/operaciones/inspecciones?servicioId=${esc.servicioId}`, tecnico);
      expect(abierta.status).toBe(200);
      expect(abierta.body).toMatchObject({ id: segunda.body.id, estado: 'BORRADOR' });
    });
  });

  describe('sincronizar: el actor sale de la sesión, no del lote', () => {
    async function crearVisita(fecha: string): Promise<string> {
      const res = await t.db.query(
        `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora, tecnico_titular_id) VALUES ($1, $2, $3, $4, '08:00', $5) RETURNING id`,
        [esc.clienteId, esc.proyectoId, esc.servicioId, fecha, esc.tecnicoId],
      );
      return res.rows[0].id as string;
    }

    const instalar = (inspeccionId: string, actorId: string) => ({
      operationId: randomUUID(),
      tipo: 'REGISTRO_ESTACION',
      agregadoId: inspeccionId,
      actorId,
      clienteTimestamp: '2026-03-01T10:00:00.000Z',
      payload: { numeroEstacion: 1, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', posicion: { x: 10, y: 20 } },
    });

    const sincronizar = (inspeccionId: string, operaciones: object[], sesion: Record<string, string>) =>
      http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { inspeccionId, operaciones }, sesion);

    async function prepararInspeccion(): Promise<string> {
      const plano = await http.post(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, { nombre: 'Planta', puntos: [], cerrado: false });
      expect(plano.status).toBe(201);
      const visita = await crearVisita('2026-03-01');
      const insp = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
      expect(insp.status).toBe(201);
      await t.db.query('UPDATE inspecciones SET visita_id = $1 WHERE id = $2', [visita, insp.body.id]);
      return insp.body.id as string;
    }

    it('un técnico que no participa en la inspección no puede sincronizarla (403)', async () => {
      const insp = await prepararInspeccion();

      const res = await sincronizar(insp, [instalar(insp, esc.tecnicoId)], otroTecnico);

      expect(res.status).toBe(403);
      const auditoria = await t.db.query("SELECT count(*)::int AS n FROM inspecciones_auditoria WHERE inspeccion_id = $1 AND accion = 'REGISTRO_ESTACION'", [insp]);
      expect(auditoria.rows[0].n).toBe(0);
    });

    it('un técnico no titular que declara el actorId del titular no escribe el mapa: queda PENDIENTE', async () => {
      const insp = await prepararInspeccion();
      // El otro técnico se suma a la inspección abierta (trabajo en cuadrilla).
      expect((await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, otroTecnico)).status).toBe(201);
      const otroId = (await t.db.query(`SELECT id FROM personal WHERE id <> $1 AND cargo = 'TECNICO_OPERADOR'`, [esc.tecnicoId])).rows[0].id;

      const res = await sincronizar(insp, [instalar(insp, esc.tecnicoId)], otroTecnico);

      expect(res.status).toBe(201);
      expect(res.body.procesadas).toHaveLength(1);
      expect(res.body.mapa.estado).toBe('PENDIENTE');
      expect(res.body.mapa.motivos.join(' ')).toContain('no es el titular');
      const enMapa = await t.db.query('SELECT count(*)::int AS n FROM mapa_visita_estaciones');
      expect(enMapa.rows[0].n).toBe(0);
      const auditoria = await t.db.query("SELECT actor_id, payload_nuevo FROM inspecciones_auditoria WHERE inspeccion_id = $1 AND accion = 'REGISTRO_ESTACION'", [insp]);
      expect(auditoria.rows).toHaveLength(1);
      expect(auditoria.rows[0].actor_id).toBe(otroId);
      expect(auditoria.rows[0].payload_nuevo.actorIdDeclarado).toBe(esc.tecnicoId);
    });

    it('el titular sí escribe el mapa de su visita', async () => {
      const insp = await prepararInspeccion();

      const res = await sincronizar(insp, [instalar(insp, esc.tecnicoId)], tecnico);

      expect(res.status).toBe(201);
      expect(res.body.mapa.estado).toBe('ACTUALIZADO');
    });
  });
});
