/**
 * estadisticas-panel.e2e-spec.ts
 * GAF-71 contra PostgreSQL real: resumen de clientes (último servicio, próxima visita, próximo vencimiento de
 * certificado y cumplimiento) y control de actividades por técnico, ambos por período y solo de lectura.
 */
import { randomUUID } from 'crypto';
import { ControlActividadesResponseSchema, ResumenClientesResponseSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { Api, api, crearEscenario, Escenario } from '../support/fixtures';
import { fechaHoyLima } from '../../src/shared/fecha-hoy';

/** Fecha de Lima desplazada `dias` desde hoy. */
function enDias(dias: number): string {
  const [a, m, d] = fechaHoyLima().split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

describe('GAF-71: resumen de clientes y control de actividades (PostgreSQL E2E)', () => {
  let t: TestApp;
  let http: Api;
  let supervisor: Record<string, string>;
  let correlativo = 0;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });
  beforeEach(async () => {
    await resetDb(t.db);
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.PANEL');
  });
  afterAll(async () => {
    await t.close();
  });

  async function visita(esc: Escenario, fecha: string, titularId: string | null = null): Promise<string> {
    const res = await t.db.query(
      `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, tecnico_titular_id, fecha, hora)
       VALUES ($1, $2, $3, $4, $5, '09:00') RETURNING id`,
      [esc.clienteId, esc.proyectoId, esc.servicioId, titularId, fecha],
    );
    return res.rows[0].id;
  }

  async function inspeccion(
    esc: Escenario,
    datos: { fecha: string; estado: string; visitaId?: string; tecnicos?: Array<{ id: string; nombre: string }> },
  ): Promise<void> {
    correlativo += 1;
    await t.db.query(
      `INSERT INTO inspecciones (servicio_id, visita_id, codigo_inspeccion, estado, fecha_ejecucion, tecnicos_participantes)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [esc.servicioId, datos.visitaId ?? null, `INS-GAF71-${correlativo}`, datos.estado, datos.fecha, JSON.stringify(datos.tecnicos ?? [])],
    );
  }

  describe('GET /estadisticas/clientes/resumen', () => {
    it('calcula último servicio, próxima visita, próximo vencimiento y cumplimiento de cada cliente activo', async () => {
      const esc = await crearEscenario(http);
      const sinActividad = await crearEscenario(http);
      const inactivo = await crearEscenario(http);
      await t.db.query(`UPDATE clientes SET estado = 'INACTIVO' WHERE id = $1`, [inactivo.clienteId]);

      // Tres visitas ya vencidas en el período: una ejecutada, una con borrador y una sin inspección.
      const ejecutada = await visita(esc, enDias(-10));
      await inspeccion(esc, { fecha: enDias(-10), estado: 'CERRADO', visitaId: ejecutada });
      const enBorrador = await visita(esc, enDias(-5));
      await inspeccion(esc, { fecha: enDias(-5), estado: 'BORRADOR', visitaId: enBorrador });
      await visita(esc, enDias(-3));
      // Una futura dentro del período: no cuenta para el cumplimiento, es la próxima visita.
      await visita(esc, enDias(4));
      await visita(esc, enDias(9));
      // Una inspección aprobada sin visita también es un servicio ejecutado (el más reciente).
      await inspeccion(esc, { fecha: enDias(-2), estado: 'APROBADO' });

      const res = await http.get(`/estadisticas/clientes/resumen?desde=${enDias(-20)}&hasta=${enDias(10)}`, supervisor);

      expect(res.status).toBe(200);
      const cuerpo = ResumenClientesResponseSchema.parse(res.body);
      expect(cuerpo).toMatchObject({ desde: enDias(-20), hasta: enDias(10) });
      expect(cuerpo.clientes.map((c) => c.clienteId)).toEqual([esc.clienteId, sinActividad.clienteId]);
      expect(cuerpo.clientes[0]).toEqual({
        clienteId: esc.clienteId,
        codigoCorto: expect.stringMatching(/^QA/),
        razonSocial: expect.stringMatching(/^Cliente Prueba/),
        ultimoServicio: enDias(-2),
        proximaVisita: enDias(4),
        // El servicio del escenario exige certificado con vigencia de 30 días.
        proximoVencimiento: enDias(28),
        visitasProgramadas: 3,
        visitasEjecutadas: 1,
        cumplimiento: 33,
      });
      expect(cuerpo.clientes[1]).toMatchObject({
        ultimoServicio: null,
        proximaVisita: null,
        proximoVencimiento: null,
        visitasProgramadas: 0,
        visitasEjecutadas: 0,
        cumplimiento: null,
      });
    });

    it('sin certificado obligatorio no hay vencimiento, y una inspección observada no cuenta como ejecutada', async () => {
      const esc = await crearEscenario(http);
      await t.db.query(`UPDATE servicios_contratados SET requiere_certificado = false, vigencia_dias = NULL WHERE id = $1`, [esc.servicioId]);
      const observada = await visita(esc, enDias(-4));
      await inspeccion(esc, { fecha: enDias(-4), estado: 'OBSERVADO', visitaId: observada });

      const res = await http.get(`/estadisticas/clientes/resumen?desde=${enDias(-7)}&hasta=${enDias(0)}`, supervisor);

      expect(res.status).toBe(200);
      expect(res.body.clientes[0]).toMatchObject({
        ultimoServicio: null,
        proximoVencimiento: null,
        visitasProgramadas: 1,
        visitasEjecutadas: 0,
        cumplimiento: 0,
      });
    });

    it('exige un período válido (400 con el campo) y es solo de Administración y Supervisión', async () => {
      const invertido = await http.get(`/estadisticas/clientes/resumen?desde=${enDias(0)}&hasta=${enDias(-1)}`, supervisor);
      expect(invertido.status).toBe(400);
      expect(invertido.body.errors[0].path).toBe('hasta');
      expect((await http.get(`/estadisticas/clientes/resumen?hasta=${enDias(0)}`, supervisor)).status).toBe(400);

      expect((await http.get(`/estadisticas/clientes/resumen?desde=${enDias(-1)}&hasta=${enDias(0)}`)).status).toBe(200);
      const tecnico = autorizacion('TECNICO_OPERADOR', { id: randomUUID(), usuario: 'TEC.PANEL' });
      expect((await http.get(`/estadisticas/clientes/resumen?desde=${enDias(-1)}&hasta=${enDias(0)}`, tecnico)).status).toBe(403);
    });
  });

  describe('GET /estadisticas/actividades', () => {
    it('resume visitas e inspecciones de cada técnico en el período, con las visitas sin titular aparte', async () => {
      const esc = await crearEscenario(http);
      const otro = await crearEscenario(http);
      await t.db.query(`UPDATE personal SET nombres = 'Ana', apellidos = 'Torres Ruiz' WHERE id = $1`, [otro.tecnicoId]);
      const juan = { id: esc.tecnicoId, nombre: 'Juan Perez Gomez' };
      const ana = { id: otro.tecnicoId, nombre: 'Ana Torres Ruiz' };

      const ejecutada = await visita(esc, enDias(-10), juan.id);
      await inspeccion(esc, { fecha: enDias(-10), estado: 'CERRADO', visitaId: ejecutada, tecnicos: [juan, ana] });
      const pendiente = await visita(esc, enDias(-5), juan.id);
      await inspeccion(esc, { fecha: enDias(-5), estado: 'BORRADOR', visitaId: pendiente, tecnicos: [juan] });
      await visita(esc, enDias(3), juan.id);
      await visita(esc, enDias(-3));
      // Fuera del período: no cuenta.
      await inspeccion(esc, { fecha: enDias(-40), estado: 'CERRADO', tecnicos: [juan] });

      const res = await http.get(`/estadisticas/actividades?desde=${enDias(-15)}&hasta=${enDias(15)}`, supervisor);

      expect(res.status).toBe(200);
      const cuerpo = ControlActividadesResponseSchema.parse(res.body);
      expect(cuerpo.tecnicos).toEqual([
        { tecnicoId: ana.id, tecnicoNombre: 'Ana Torres Ruiz', visitasProgramadas: 0, visitasEjecutadas: 0, cumplimiento: null, inspeccionesCerradas: 1, inspeccionesAbiertas: 0 },
        { tecnicoId: juan.id, tecnicoNombre: 'Juan Perez Gomez', visitasProgramadas: 2, visitasEjecutadas: 1, cumplimiento: 50, inspeccionesCerradas: 1, inspeccionesAbiertas: 1 },
        { tecnicoId: null, tecnicoNombre: null, visitasProgramadas: 1, visitasEjecutadas: 0, cumplimiento: 0, inspeccionesCerradas: 0, inspeccionesAbiertas: 0 },
      ]);

      const soloAna = await http.get(`/estadisticas/actividades?desde=${enDias(-15)}&hasta=${enDias(15)}&tecnicoId=${ana.id}`, supervisor);
      expect(soloAna.status).toBe(200);
      expect(soloAna.body.tecnicos.map((f: { tecnicoId: string }) => f.tecnicoId)).toEqual([ana.id]);
    });

    it('rechaza un técnico mal formado y no admite al Técnico Operador', async () => {
      const malo = await http.get(`/estadisticas/actividades?desde=${enDias(-1)}&hasta=${enDias(0)}&tecnicoId=t1`, supervisor);
      expect(malo.status).toBe(400);
      expect(malo.body.errors[0].path).toBe('tecnicoId');

      const tecnico = autorizacion('TECNICO_OPERADOR', { id: randomUUID(), usuario: 'TEC.PANEL' });
      expect((await http.get(`/estadisticas/actividades?desde=${enDias(-1)}&hasta=${enDias(0)}`, tecnico)).status).toBe(403);
    });
  });
});
