/**
 * estadisticas-drt.e2e-spec.ts
 * GAF-106 contra PostgreSQL real: gráficos DRT del panel (situación actual, últimas 5 inspecciones, resumen mensual,
 * consumo mensual de cebo y desglose por área) leídos del último acta DRT sincronizado de cada inspección ejecutada.
 */
import { randomUUID } from 'crypto';
import { EstadisticasDrtResponseSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { Api, api, crearEscenario, Escenario } from '../support/fixtures';

describe('GAF-106: estadísticas DRT (PostgreSQL E2E)', () => {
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
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.DRT');
  });
  afterAll(async () => {
    await t.close();
  });

  async function plano(esc: Escenario, nombre: string): Promise<string> {
    const res = await t.db.query(`INSERT INTO planos (proyecto_id, nombre, puntos) VALUES ($1, $2, '[]'::jsonb) RETURNING id`, [esc.proyectoId, nombre]);
    return res.rows[0].id;
  }

  /** Inspección con las actas DRT indicadas, sincronizadas en ese orden (la última es la vigente). */
  async function inspeccionDrt(esc: Escenario, datos: { fecha: string; estado: string; actas: Array<Record<string, unknown>> }): Promise<string> {
    correlativo += 1;
    const res = await t.db.query(
      `INSERT INTO inspecciones (servicio_id, codigo_inspeccion, estado, fecha_ejecucion, tecnicos_participantes)
       VALUES ($1, $2, $3, $4, '[]'::jsonb) RETURNING id`,
      [esc.servicioId, `INS-GAF106-${String(correlativo).padStart(3, '0')}`, datos.estado, datos.fecha],
    );
    const id: string = res.rows[0].id;
    for (const [i, acta] of datos.actas.entries()) {
      await t.db.query(
        `INSERT INTO inspecciones_auditoria (inspeccion_id, actor_id, accion, payload_nuevo, server_received_at)
         VALUES ($1, $2, 'REGISTRO_SERVICIO_DRT', $3::jsonb, now() + ($4 || ' seconds')::interval)`,
        [id, esc.tecnicoId, JSON.stringify({ operationId: randomUUID(), clienteTimestamp: new Date().toISOString(), ...acta }), String(i)],
      );
    }
    return id;
  }

  const est = (numero: number, estado: string, extra: Record<string, unknown> = {}) => ({ numero, estado, ...extra });

  it('calcula los cuatro gráficos y el desglose por área con el último acta de cada inspección ejecutada', async () => {
    const esc = await crearEscenario(http);
    const almacen = await plano(esc, 'Almacén');
    const patio = await plano(esc, 'Patio');

    await inspeccionDrt(esc, {
      fecha: '2026-10-08',
      estado: 'APROBADO',
      actas: [
        {
          trampasActivadas: 1,
          roedoresDetectados: ['MUS_MUSCULUS'],
          planillaEstaciones: [
            est(1, 'CON_CONSUMO', { planoId: almacen, cantidadGramos: 40, consumoGramos: 20, cantidadReposicion: 20 }),
            est(2, 'SIN_ACTIVIDAD', { planoId: patio, cantidadGramos: 40 }),
          ],
        },
      ],
    });
    const vigente = await inspeccionDrt(esc, {
      fecha: '2026-11-12',
      estado: 'CERRADO',
      actas: [
        // Primer envío: lo reemplaza el acta corregida que llega después.
        { trampasActivadas: 9, planillaEstaciones: [est(1, 'EXTRAVIADA')] },
        {
          trampasActivadas: 0,
          roedoresDetectados: [],
          planillaEstaciones: [
            est(1, 'SIN_ACTIVIDAD', { planoId: almacen, cantidadGramos: 40 }),
            est(2, 'SIN_ACCESO', { planoId: patio, cantidadGramos: 40 }),
            est(3, 'EXTRAVIADA'),
          ],
        },
      ],
    });
    // No ejecutadas, sin acta DRT o fuera del período: no cuentan.
    await inspeccionDrt(esc, { fecha: '2026-11-20', estado: 'BORRADOR', actas: [{ planillaEstaciones: [est(1, 'CON_CONSUMO')] }] });
    await inspeccionDrt(esc, { fecha: '2026-11-21', estado: 'OBSERVADO', actas: [{ planillaEstaciones: [est(1, 'CON_CONSUMO')] }] });
    await inspeccionDrt(esc, { fecha: '2026-11-22', estado: 'APROBADO', actas: [] });
    await inspeccionDrt(esc, { fecha: '2026-09-30', estado: 'APROBADO', actas: [{ planillaEstaciones: [est(1, 'CON_CONSUMO')] }] });
    // Otro cliente: queda fuera con el filtro de cliente.
    const otro = await crearEscenario(http);
    await inspeccionDrt(otro, { fecha: '2026-11-05', estado: 'ENVIADO_A_REVISION', actas: [{ trampasActivadas: 2, planillaEstaciones: [est(1, 'CON_CONSUMO')] }] });

    const res = await http.get(`/estadisticas/drt?desde=2026-10-01&hasta=2026-11-30&clienteId=${esc.clienteId}`, supervisor);

    expect(res.status).toBe(200);
    const cuerpo = EstadisticasDrtResponseSchema.parse(res.body);
    expect(cuerpo.situacionActual).toEqual({ inspecciones: 1, puntosControl: 3, sinMovimiento: 1, conConsumo: 0, sinAcceso: 1, extraviadas: 1, trampasActivadas: 0 });
    expect(cuerpo.ultimasInspecciones.map((i) => [i.fecha, i.proyectoId, i.clienteCodigoCorto])).toEqual([
      ['2026-10-08', esc.proyectoId, expect.stringMatching(/^QA/)],
      ['2026-11-12', esc.proyectoId, expect.stringMatching(/^QA/)],
    ]);
    expect(cuerpo.ultimasInspecciones[1].inspeccionId).toBe(vigente);
    expect(cuerpo.resumenMensual).toEqual([
      { mes: '2026-10', inspecciones: 1, puntosControl: 2, sinMovimiento: 1, conConsumo: 1, sinAcceso: 0, extraviadas: 0, trampasActivadas: 1, inspeccionesConRoedores: 1 },
      { mes: '2026-11', inspecciones: 1, puntosControl: 3, sinMovimiento: 1, conConsumo: 0, sinAcceso: 1, extraviadas: 1, trampasActivadas: 0, inspeccionesConRoedores: 0 },
    ]);
    expect(cuerpo.consumoMensualCebo).toEqual([
      { mes: '2026-10', ceboColocadoGramos: 80, ceboConsumidoGramos: 20, ceboRepuestoGramos: 20 },
      { mes: '2026-11', ceboColocadoGramos: 80, ceboConsumidoGramos: 0, ceboRepuestoGramos: 0 },
    ]);
    expect(cuerpo.porArea.map((a) => [a.area, a.puntosControl, a.conConsumo])).toEqual([
      ['Almacén', 2, 1],
      ['Patio', 2, 0],
      [null, 1, 0],
    ]);
    expect(cuerpo.areasDisponibles).toEqual(['Almacén', 'Patio']);

    // Sin filtro de cliente suma la última inspección de cada sede.
    const todos = await http.get(`/estadisticas/drt?desde=2026-10-01&hasta=2026-11-30`, supervisor);
    expect(todos.status).toBe(200);
    expect(todos.body.situacionActual).toMatchObject({ inspecciones: 2, puntosControl: 4, conConsumo: 1, trampasActivadas: 2 });

    // Filtro de sede y de área.
    const area = await http.get(`/estadisticas/drt?desde=2026-10-01&hasta=2026-11-30&proyectoId=${esc.proyectoId}&area=Almac%C3%A9n`, supervisor);
    expect(area.status).toBe(200);
    expect(area.body.porArea.map((a: { area: string | null }) => a.area)).toEqual(['Almacén']);
    expect(area.body.situacionActual).toMatchObject({ puntosControl: 1, sinMovimiento: 1, trampasActivadas: null });
  });

  it('toma el acta más nueva del dispositivo aunque una más antigua llegue después al servidor (reintento)', async () => {
    const esc = await crearEscenario(http);
    await inspeccionDrt(esc, {
      fecha: '2026-11-12',
      estado: 'CERRADO',
      actas: [
        { clienteTimestamp: '2026-11-12T16:00:00.000Z', trampasActivadas: 0, planillaEstaciones: [est(1, 'SIN_ACTIVIDAD')] },
        { clienteTimestamp: '2026-11-12T15:00:00.000Z', trampasActivadas: 7, planillaEstaciones: [est(1, 'CON_CONSUMO')] },
      ],
    });

    const res = await http.get(`/estadisticas/drt?desde=2026-11-01&hasta=2026-11-30&clienteId=${esc.clienteId}`, supervisor);

    expect(res.status).toBe(200);
    expect(res.body.situacionActual).toMatchObject({ inspecciones: 1, sinMovimiento: 1, conConsumo: 0, trampasActivadas: 0 });
  });

  it('exige un período válido de hasta 366 días y es solo de Administración y Supervisión', async () => {
    const invertido = await http.get('/estadisticas/drt?desde=2026-11-30&hasta=2026-11-01', supervisor);
    expect(invertido.status).toBe(400);
    expect(invertido.body.errors[0].path).toBe('hasta');
    expect((await http.get('/estadisticas/drt?desde=2025-01-01&hasta=2026-12-01', supervisor)).status).toBe(400);
    expect((await http.get('/estadisticas/drt?desde=2026-11-01&hasta=2026-11-30&clienteId=c1', supervisor)).status).toBe(400);

    const vacio = await http.get('/estadisticas/drt?desde=2026-11-01&hasta=2026-11-30');
    expect(vacio.status).toBe(200);
    expect(vacio.body.ultimasInspecciones).toEqual([]);
    const tecnico = autorizacion('TECNICO_OPERADOR', { id: randomUUID(), usuario: 'TEC.DRT' });
    expect((await http.get('/estadisticas/drt?desde=2026-11-01&hasta=2026-11-30', tecnico)).status).toBe(403);
  });
});
