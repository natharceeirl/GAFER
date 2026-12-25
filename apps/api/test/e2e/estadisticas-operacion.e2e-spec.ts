/**
 * estadisticas-operacion.e2e-spec.ts
 * Servicios por tipo y consumo mensual de insumos del panel contra PostgreSQL real: se leen de las inspecciones
 * ejecutadas del período (tipo del servicio contratado e insumos congelados en el cierre).
 */
import { randomUUID } from 'crypto';
import { ConsumoInsumosResponseSchema, ServiciosPorTipoResponseSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { Api, api, crearEscenario, Escenario } from '../support/fixtures';

const CEROS = { DSF: 0, DSS: 0, DRT: 0, LRA: 0, LTG: 0, LTS: 0, LAM: 0 };

describe('Estadísticas: servicios por tipo y consumo de insumos (PostgreSQL E2E)', () => {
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
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.OPER');
  });
  afterAll(async () => {
    await t.close();
  });

  async function servicioDsf(esc: Escenario): Promise<string> {
    const res = await http.post('/mantenimiento/servicios-contratados', {
      proyectoId: esc.proyectoId,
      tipoServicio: 'DSF',
      frecuencia: 'MENSUAL',
      areaTotalM2: 100,
      areaTratarM2: 100,
      requiereCertificado: false,
    });
    expect(res.status).toBe(201);
    return res.body.id;
  }

  async function inspeccion(datos: {
    servicioId: string;
    fecha: string;
    estado: string;
    tecnicoId?: string;
    insumos?: Array<Record<string, unknown>>;
  }): Promise<string> {
    correlativo += 1;
    const res = await t.db.query(
      `INSERT INTO inspecciones (servicio_id, codigo_inspeccion, estado, fecha_ejecucion, tecnicos_participantes, snapshot_catalogos)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb) RETURNING id`,
      [
        datos.servicioId,
        `INS-OPER-${String(correlativo).padStart(3, '0')}`,
        datos.estado,
        datos.fecha,
        JSON.stringify(datos.tecnicoId ? [{ id: datos.tecnicoId, nombre: 'Juan Perez Gomez' }] : []),
        JSON.stringify({ insumos: datos.insumos ?? [], equipos: [], personal: [] }),
      ],
    );
    return res.rows[0].id;
  }

  it('cuenta las inspecciones ejecutadas por tipo y mes, con los filtros de cliente, sede y técnico', async () => {
    const esc = await crearEscenario(http);
    const dsf = await servicioDsf(esc);
    await inspeccion({ servicioId: esc.servicioId, fecha: '2026-10-08', estado: 'APROBADO', tecnicoId: esc.tecnicoId });
    await inspeccion({ servicioId: esc.servicioId, fecha: '2026-11-12', estado: 'CERRADO' });
    await inspeccion({ servicioId: dsf, fecha: '2026-11-20', estado: 'ENVIADO_A_REVISION', tecnicoId: esc.tecnicoId });
    // No ejecutadas o fuera del período: no cuentan.
    await inspeccion({ servicioId: dsf, fecha: '2026-11-21', estado: 'BORRADOR' });
    await inspeccion({ servicioId: dsf, fecha: '2026-11-22', estado: 'OBSERVADO' });
    await inspeccion({ servicioId: dsf, fecha: '2026-09-30', estado: 'APROBADO' });
    const otro = await crearEscenario(http);
    await inspeccion({ servicioId: otro.servicioId, fecha: '2026-11-05', estado: 'APROBADO' });

    const res = await http.get(`/estadisticas/servicios-por-tipo?desde=2026-10-01&hasta=2026-11-30&clienteId=${esc.clienteId}`, supervisor);

    expect(res.status).toBe(200);
    const cuerpo = ServiciosPorTipoResponseSchema.parse(res.body);
    expect(cuerpo.total).toBe(3);
    expect(cuerpo.totales).toEqual({ ...CEROS, DRT: 2, DSF: 1 });
    expect(cuerpo.porMes).toEqual([
      { mes: '2026-10', total: 1, porTipo: { ...CEROS, DRT: 1 } },
      { mes: '2026-11', total: 2, porTipo: { ...CEROS, DRT: 1, DSF: 1 } },
    ]);

    const todos = await http.get('/estadisticas/servicios-por-tipo?desde=2026-10-01&hasta=2026-11-30', supervisor);
    expect(todos.body.totales).toEqual({ ...CEROS, DRT: 3, DSF: 1 });
    const sede = await http.get(`/estadisticas/servicios-por-tipo?desde=2026-10-01&hasta=2026-11-30&proyectoId=${otro.proyectoId}`, supervisor);
    expect(sede.body.total).toBe(1);
    const tecnico = await http.get(`/estadisticas/servicios-por-tipo?desde=2026-10-01&hasta=2026-11-30&tecnicoId=${esc.tecnicoId}`, supervisor);
    expect(tecnico.body.totales).toEqual({ ...CEROS, DRT: 1, DSF: 1 });
  });

  it('suma por mes los insumos congelados en el cierre, en la unidad del insumo, por la fecha de ejecución', async () => {
    const esc = await crearEscenario(http);
    const linea = (cantidadUtilizada: number | null, unidad: string | null) => ({ insumoId: esc.insumoId, lote: 'L-1', cantidadUtilizada, unidad });
    await inspeccion({ servicioId: esc.servicioId, fecha: '2026-10-08', estado: 'APROBADO', insumos: [linea(500, 'ml'), linea(1, 'L')] });
    await inspeccion({ servicioId: esc.servicioId, fecha: '2026-11-12', estado: 'CERRADO', tecnicoId: esc.tecnicoId, insumos: [linea(2, null)] });
    // Unidad de otra dimensión o insumo inexistente: no suman y se cuentan; sin cantidad: no se cuenta.
    await inspeccion({
      servicioId: esc.servicioId,
      fecha: '2026-11-13',
      estado: 'CERRADO',
      insumos: [linea(3, 'kg'), { insumoId: randomUUID(), lote: 'X', cantidadUtilizada: 1, unidad: 'L' }, linea(null, null)],
    });
    await inspeccion({ servicioId: esc.servicioId, fecha: '2026-11-14', estado: 'OBSERVADO', insumos: [linea(9, 'L')] });

    const res = await http.get('/estadisticas/consumo-insumos?desde=2026-10-01&hasta=2026-11-30', supervisor);

    expect(res.status).toBe(200);
    const cuerpo = ConsumoInsumosResponseSchema.parse(res.body);
    expect(cuerpo.consumosSinConvertir).toBe(2);
    expect(cuerpo.insumos).toEqual([
      {
        insumoId: esc.insumoId,
        nombre: esc.insumoOriginal.nombreComercial,
        unidad: 'L',
        inspecciones: 2,
        total: 3.5,
        porMes: [
          { mes: '2026-10', cantidad: 1.5 },
          { mes: '2026-11', cantidad: 2 },
        ],
      },
    ]);

    const tecnico = await http.get(`/estadisticas/consumo-insumos?desde=2026-10-01&hasta=2026-11-30&tecnicoId=${esc.tecnicoId}`, supervisor);
    expect(tecnico.body.insumos[0].total).toBe(2);
  });

  it('filtra servicios por tipo y consumo de insumos por tipo de servicio (spec §10.1)', async () => {
    const esc = await crearEscenario(http);
    const dsf = await servicioDsf(esc);
    const linea = (cantidadUtilizada: number) => ({ insumoId: esc.insumoId, lote: 'L-1', cantidadUtilizada, unidad: 'L' });
    await inspeccion({ servicioId: esc.servicioId, fecha: '2026-11-08', estado: 'APROBADO', insumos: [linea(1)] });
    await inspeccion({ servicioId: dsf, fecha: '2026-11-10', estado: 'CERRADO', insumos: [linea(4)] });

    const tipos = await http.get('/estadisticas/servicios-por-tipo?desde=2026-11-01&hasta=2026-11-30&tipoServicio=DSF', supervisor);
    expect(tipos.status).toBe(200);
    expect(tipos.body.totales).toEqual({ ...CEROS, DSF: 1 });

    const consumoDrt = await http.get('/estadisticas/consumo-insumos?desde=2026-11-01&hasta=2026-11-30&tipoServicio=DRT', supervisor);
    expect(consumoDrt.status).toBe(200);
    expect(consumoDrt.body.insumos.map((i: { total: number }) => i.total)).toEqual([1]);
    const consumoDsf = await http.get('/estadisticas/consumo-insumos?desde=2026-11-01&hasta=2026-11-30&tipoServicio=DSF', supervisor);
    expect(consumoDsf.body.insumos.map((i: { total: number }) => i.total)).toEqual([4]);

    const malo = await http.get('/estadisticas/consumo-insumos?desde=2026-11-01&hasta=2026-11-30&tipoServicio=XYZ', supervisor);
    expect(malo.status).toBe(400);
    expect(malo.body.errors[0].path).toBe('tipoServicio');
  });

  it('exige un período válido de hasta 366 días y es solo de Administración y Supervisión', async () => {
    for (const ruta of ['servicios-por-tipo', 'consumo-insumos']) {
      const invertido = await http.get(`/estadisticas/${ruta}?desde=2026-11-30&hasta=2026-11-01`, supervisor);
      expect(invertido.status).toBe(400);
      expect(invertido.body.errors[0].path).toBe('hasta');
      expect((await http.get(`/estadisticas/${ruta}?desde=2025-01-01&hasta=2026-12-01`, supervisor)).status).toBe(400);
      expect((await http.get(`/estadisticas/${ruta}?desde=2026-11-01&hasta=2026-11-30&tecnicoId=t1`, supervisor)).status).toBe(400);
      expect((await http.get(`/estadisticas/${ruta}?desde=2026-11-01&hasta=2026-11-30`)).status).toBe(200);
      const tecnico = autorizacion('TECNICO_OPERADOR', { id: randomUUID(), usuario: 'TEC.OPER' });
      expect((await http.get(`/estadisticas/${ruta}?desde=2026-11-01&hasta=2026-11-30`, tecnico)).status).toBe(403);
    }
  });
});
