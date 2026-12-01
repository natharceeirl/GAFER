/**
 * operaciones-sync-seguridad.e2e-spec.ts
 * Seguridad y continuidad de la sincronización de campo contra la aplicación real y PostgreSQL:
 * - el técnico que abre la inspección queda como participante y puede consultarla; otro técnico no.
 */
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
});
