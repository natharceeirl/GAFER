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
  let otroId: string;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId });
    const otro = await crearUsuarioConClave(t.db, 'TECNICO_OPERADOR');
    otroId = otro.id;
    otroTecnico = autorizacion('TECNICO_OPERADOR', { id: otro.id, usuario: otro.usuario });
  });

  afterAll(async () => {
    await t.close();
  });

  describe('el técnico que abre la inspección participa en ella', () => {
    it('el creador la consulta por servicio y por id (200); otro técnico recibe 403 por id y nada por servicio', async () => {
      const creada = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
      expect(creada.status).toBe(201);

      const porServicio = await http.get(`/operaciones/inspecciones?servicioId=${esc.servicioId}`, tecnico);
      expect(porServicio.status).toBe(200);
      expect(porServicio.body.id).toBe(creada.body.id);
      expect(porServicio.body.tecnicosParticipantes.map((p: { id: string }) => p.id)).toEqual([esc.tecnicoId]);

      const porId = await http.get(`/operaciones/inspecciones/${creada.body.id}`, tecnico);
      expect(porId.status).toBe(200);

      // Sin visita, el borrador de otro técnico no se revela ni bloquea: responde vacío.
      const ajenoPorServicio = await http.get(`/operaciones/inspecciones?servicioId=${esc.servicioId}`, otroTecnico);
      expect(ajenoPorServicio.status).toBe(200);
      expect(ajenoPorServicio.body?.id).toBeUndefined();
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

  describe('vínculo con la visita programada (visitaId)', () => {
    async function visita(fecha: string, servicioId = esc.servicioId, proyectoId = esc.proyectoId, clienteId = esc.clienteId) {
      const res = await t.db.query(
        `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora, tecnico_titular_id) VALUES ($1, $2, $3, $4, '08:00', $5) RETURNING id`,
        [clienteId, proyectoId, servicioId, fecha, esc.tecnicoId],
      );
      return res.rows[0].id as string;
    }

    const abrir = (body: object, sesion = tecnico) => http.post('/operaciones/inspecciones', body, sesion);

    it('guarda la visita y el mapa usa esa visita aunque haya varias el mismo día', async () => {
      const plano = await http.post(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, { nombre: 'Planta', puntos: [], cerrado: false });
      const { rows } = await t.db.query(`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS hoy`);
      await visita(rows[0].hoy);
      const segunda = await visita(rows[0].hoy);

      const creada = await abrir({ servicioId: esc.servicioId, visitaId: segunda });
      expect(creada.status).toBe(201);
      expect(creada.body.visitaId).toBe(segunda);
      const guardada = await t.db.query('SELECT visita_id FROM inspecciones WHERE id = $1', [creada.body.id]);
      expect(guardada.rows[0].visita_id).toBe(segunda);

      const insp = creada.body.id as string;
      const res = await http.post(
        `/operaciones/inspecciones/${insp}/sincronizar`,
        {
          inspeccionId: insp,
          operaciones: [
            {
              operationId: randomUUID(),
              tipo: 'REGISTRO_ESTACION',
              agregadoId: insp,
              actorId: esc.tecnicoId,
              clienteTimestamp: '2026-03-01T10:00:00.000Z',
              payload: { numeroEstacion: 1, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', posicion: { x: 1, y: 2 } },
            },
          ],
        },
        tecnico,
      );
      expect(res.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: segunda, planos: [plano.body.id], motivos: [] });
    });

    it('rechaza 400 una visita de otro servicio', async () => {
      const otro = await crearEscenario(http);
      const ajena = await visita('2026-03-01', otro.servicioId, otro.proyectoId, otro.clienteId);

      const res = await abrir({ servicioId: esc.servicioId, visitaId: ajena });

      expect(res.status).toBe(400);
      const { rows } = await t.db.query('SELECT count(*)::int AS n FROM inspecciones');
      expect(rows[0].n).toBe(0);
    });

    it('la consulta por visita devuelve la inspección de esa visita, también cerrada; la visita siguiente abre la suya', async () => {
      const v1 = await visita('2026-03-01');
      const v2 = await visita('2026-03-15');
      const primera = await abrir({ servicioId: esc.servicioId, visitaId: v1 });
      expect((await http.post(`/operaciones/inspecciones/${primera.body.id}/cerrar`, {}, tecnico)).status).toBe(201);

      const deV1 = await http.get(`/operaciones/inspecciones?servicioId=${esc.servicioId}&visitaId=${v1}`, tecnico);
      expect(deV1.status).toBe(200);
      expect(deV1.body).toMatchObject({ id: primera.body.id, estado: 'CERRADO', visitaId: v1 });

      const deV2 = await http.get(`/operaciones/inspecciones?servicioId=${esc.servicioId}&visitaId=${v2}`, tecnico);
      expect(deV2.status).toBe(200);
      expect(deV2.body?.id).toBeUndefined();

      const segunda = await abrir({ servicioId: esc.servicioId, visitaId: v2 });
      expect(segunda.status).toBe(201);
      expect(segunda.body).toMatchObject({ estado: 'BORRADOR', visitaId: v2 });
      expect(segunda.body.id).not.toBe(primera.body.id);

      // Reabrir la visita ya cerrada no crea otra inspección.
      const reabrir = await abrir({ servicioId: esc.servicioId, visitaId: v1 });
      expect(reabrir.status).toBe(409);
    });

    it('un borrador abierto sin visita se vincula a la visita que indica la app', async () => {
      const v1 = await visita('2026-03-01');
      const sinVisita = await abrir({ servicioId: esc.servicioId });

      const vinculada = await abrir({ servicioId: esc.servicioId, visitaId: v1 });

      expect(vinculada.status).toBe(201);
      expect(vinculada.body).toMatchObject({ id: sinVisita.body.id, visitaId: v1 });
    });

    it('rechaza 409 abrir otra visita mientras el servicio tiene abierta la inspección de una visita distinta', async () => {
      const v1 = await visita('2026-03-01');
      const v2 = await visita('2026-03-15');
      expect((await abrir({ servicioId: esc.servicioId, visitaId: v1 })).status).toBe(201);

      const res = await abrir({ servicioId: esc.servicioId, visitaId: v2 });

      expect(res.status).toBe(409);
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

    /** `antesDeVincular`: lo que ocurre mientras el borrador aún no tiene visita (p. ej. la cuadrilla se suma). */
    async function prepararInspeccion(antesDeVincular?: () => Promise<void>): Promise<string> {
      const plano = await http.post(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, { nombre: 'Planta', puntos: [], cerrado: false });
      expect(plano.status).toBe(201);
      const visita = await crearVisita('2026-03-01');
      const insp = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
      expect(insp.status).toBe(201);
      await antesDeVincular?.();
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
      // El otro técnico se suma a la inspección abierta en sede (trabajo en cuadrilla) antes de vincularla a la visita.
      const insp = await prepararInspeccion(async () => {
        expect((await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, otroTecnico)).status).toBe(201);
      });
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

  describe('permisos de sincronización entre técnicos (GAF-104 sin bloquear al técnico que sí atiende)', () => {
    let tercero: Record<string, string>;

    beforeEach(async () => {
      const t3 = await crearUsuarioConClave(t.db, 'TECNICO_OPERADOR');
      tercero = autorizacion('TECNICO_OPERADOR', { id: t3.id, usuario: t3.usuario });
    });

    async function visitaCon(fecha: string, titularId: string | null): Promise<string> {
      const res = await t.db.query(
        `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora, tecnico_titular_id) VALUES ($1, $2, $3, $4, '08:00', $5) RETURNING id`,
        [esc.clienteId, esc.proyectoId, esc.servicioId, fecha, titularId],
      );
      return res.rows[0].id as string;
    }

    const abrir = (body: object, sesion: Record<string, string>) => http.post('/operaciones/inspecciones', body, sesion);
    const consultar = (sesion: Record<string, string>, visitaId?: string) =>
      http.get(`/operaciones/inspecciones?servicioId=${esc.servicioId}${visitaId ? `&visitaId=${visitaId}` : ''}`, sesion);
    const sincronizar = (inspeccionId: string, sesion: Record<string, string>, actorId: string) =>
      http.post(
        `/operaciones/inspecciones/${inspeccionId}/sincronizar`,
        {
          inspeccionId,
          operaciones: [
            {
              operationId: randomUUID(),
              tipo: 'REGISTRO_ESTACION',
              agregadoId: inspeccionId,
              actorId,
              clienteTimestamp: '2026-03-01T10:00:00.000Z',
              payload: { numeroEstacion: 1, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', posicion: { x: 1, y: 2 } },
            },
          ],
        },
        sesion,
      );
    const participantesDe = async (inspeccionId: string): Promise<string[]> =>
      (await t.db.query('SELECT tecnicos_participantes FROM inspecciones WHERE id = $1', [inspeccionId])).rows[0]
        .tecnicos_participantes.map((p: { id: string }) => p.id);

    it('A) dos técnicos, mismo servicio, visitas distintas: cada uno sincroniza la suya y no ve la del otro', async () => {
      const v1 = await visitaCon('2026-03-01', esc.tecnicoId);
      const v2 = await visitaCon('2026-03-15', otroId);

      const primera = await abrir({ servicioId: esc.servicioId, visitaId: v1 }, tecnico);
      expect(primera.status).toBe(201);
      expect((await sincronizar(primera.body.id, tecnico, esc.tecnicoId)).status).toBe(201);
      expect((await http.post(`/operaciones/inspecciones/${primera.body.id}/cerrar`, {}, tecnico)).status).toBe(201);

      const segunda = await abrir({ servicioId: esc.servicioId, visitaId: v2 }, otroTecnico);
      expect(segunda.status).toBe(201);
      expect(segunda.body.id).not.toBe(primera.body.id);
      expect((await sincronizar(segunda.body.id, otroTecnico, otroId)).status).toBe(201);

      expect((await consultar(tecnico, v2)).status).toBe(403);
      expect((await consultar(otroTecnico, v1)).status).toBe(403);
      // Ninguno se suma a la visita del otro para leerla.
      expect((await abrir({ servicioId: esc.servicioId, visitaId: v2 }, tecnico)).status).toBe(403);
      expect(await participantesDe(segunda.body.id)).toEqual([otroId]);
    });

    it('B) atención en sede sin visita: el borrador de T1 nunca bloquea a T2 con un 403', async () => {
      const deT1 = await abrir({ servicioId: esc.servicioId }, tecnico);
      expect(deT1.status).toBe(201);

      const consulta = await consultar(otroTecnico);
      expect(consulta.status).toBe(200);
      expect(consulta.body?.id).toBeUndefined();

      // T2 atiende la misma sede: se suma al borrador y sincroniza lo suyo.
      const deT2 = await abrir({ servicioId: esc.servicioId }, otroTecnico);
      expect(deT2.status).toBe(201);
      expect(deT2.body.id).toBe(deT1.body.id);
      expect((await sincronizar(deT2.body.id, otroTecnico, otroId)).status).toBe(201);
    });

    it('B) sin visita, el borrador de una visita asignada a otro técnico responde 409 (no 403) y no lo suma', async () => {
      const v1 = await visitaCon('2026-03-01', esc.tecnicoId);
      const deT1 = await abrir({ servicioId: esc.servicioId, visitaId: v1 }, tecnico);
      expect(deT1.status).toBe(201);

      const consulta = await consultar(tercero);
      expect(consulta.status).toBe(200);
      expect(consulta.body?.id).toBeUndefined();
      const res = await abrir({ servicioId: esc.servicioId }, tercero);
      expect(res.status).toBe(409);
      expect(res.body.codigo).toBe('INSPECCION_DE_OTRA_VISITA');
      expect(await participantesDe(deT1.body.id)).toEqual([esc.tecnicoId]);
    });

    it('C) visita sin titular: T2 se suma a la inspección de T1 y sincroniza', async () => {
      const v = await visitaCon('2026-03-01', null);
      const deT1 = await abrir({ servicioId: esc.servicioId, visitaId: v }, tecnico);
      expect(deT1.status).toBe(201);

      const deT2 = await abrir({ servicioId: esc.servicioId, visitaId: v }, otroTecnico);
      expect(deT2.status).toBe(201);
      expect(deT2.body.id).toBe(deT1.body.id);
      expect((await sincronizar(deT2.body.id, otroTecnico, otroId)).status).toBe(201);
      expect((await consultar(otroTecnico, v)).status).toBe(200);
    });

    it('C) visita con titular T1: un técnico no asignado recibe 403 al abrirla, sincronizarla y consultarla', async () => {
      const v = await visitaCon('2026-03-01', esc.tecnicoId);
      const deT1 = await abrir({ servicioId: esc.servicioId, visitaId: v }, tecnico);
      expect(deT1.status).toBe(201);

      expect((await abrir({ servicioId: esc.servicioId, visitaId: v }, tercero)).status).toBe(403);
      expect((await sincronizar(deT1.body.id, tercero, esc.tecnicoId)).status).toBe(403);
      expect((await consultar(tercero, v)).status).toBe(403);
      expect(await participantesDe(deT1.body.id)).toEqual([esc.tecnicoId]);
    });

    it('la visita ya cerrada responde 409 con el código INSPECCION_CERRADA al técnico que la cerró', async () => {
      const v = await visitaCon('2026-03-01', esc.tecnicoId);
      const insp = await abrir({ servicioId: esc.servicioId, visitaId: v }, tecnico);
      expect((await http.post(`/operaciones/inspecciones/${insp.body.id}/cerrar`, {}, tecnico)).status).toBe(201);

      const res = await abrir({ servicioId: esc.servicioId, visitaId: v }, tecnico);
      expect(res.status).toBe(409);
      expect(res.body.codigo).toBe('INSPECCION_CERRADA');
    });

    it('el estado del mapa de una inspección no lo consulta un técnico que no participa (403)', async () => {
      const insp = await abrir({ servicioId: esc.servicioId }, tecnico);
      expect((await sincronizar(insp.body.id, tecnico, esc.tecnicoId)).status).toBe(201);
      expect((await http.get(`/mapa-murino/inspecciones/${insp.body.id}/sincronizacion`, tecnico)).status).not.toBe(403);
      expect((await http.get(`/mapa-murino/inspecciones/${insp.body.id}/sincronizacion`, tercero)).status).toBe(403);
    });
  });
});
