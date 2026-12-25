/**
 * volumen.stress-spec.ts
 * Spec v6 §1.2: la plataforma debe soportar la información de 1,000 clientes. Siembra 1,000 clientes con sus sedes,
 * servicios, un año de visitas e inspecciones con insumos, documentos aprobados y planos del Mapa Murino, y mide los
 * endpoints que recorren toda la cartera contra un presupuesto de p95.
 *
 * No corre por defecto (tarda varios minutos y necesita su propia base): se activa con VOLUMEN=1 y una base
 * exclusiva cuyo nombre termine en _test, que se puede borrar al terminar. Ejemplo:
 *   VOLUMEN=1 TEST_DATABASE_URL=postgresql://gafer:gafer@localhost:55432/gafer_volumen_test \
 *     pnpm --filter @gafer/api test:stress -- volumen
 */
import { performance } from 'perf_hooks';
import { createTestApp, TestApp } from '../support/app';
import { autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api } from '../support/fixtures';

const ACTIVO = process.env.VOLUMEN === '1';
const describirSi = ACTIVO ? describe : describe.skip;

const CLIENTES = 1000;
/** Repeticiones por endpoint (más un calentamiento que no se cuenta). */
const REPETICIONES = 10;
/** Presupuesto de p95 por endpoint, en milisegundos. */
const PRESUPUESTO_P95_MS = 1000;

interface Medicion {
  endpoint: string;
  p50: number;
  p95: number;
  max: number;
  bytes: number;
}

function percentil(valores: number[], p: number): number {
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.min(orden.length - 1, Math.ceil((p / 100) * orden.length) - 1)];
}

/**
 * Siembra en SQL (unos segundos): por cliente 2 sedes; por sede un servicio DRT con certificado y uno DSF; por servicio
 * una visita al mes durante el último año (12) con su inspección ejecutada y 2 insumos congelados; un INFORME aprobado
 * por cada inspección de los últimos 3 meses; y un plano con 10 estaciones registradas en cada visita DRT de la sede
 * principal.
 */
async function sembrar(t: TestApp): Promise<void> {
  const sql = `
    INSERT INTO personal (dni, nombres, apellidos, cargo, telefono, usuario)
    SELECT lpad((70000000 + g)::text, 8, '0'), 'Tecnico', 'Volumen ' || g, 'TECNICO_OPERADOR', '999999999', 'TVOL' || g
      FROM generate_series(1, 20) g;

    INSERT INTO insumos (nombre_comercial, principio_activo, presentacion, unidad_medida, registro_digesa, concentracion,
                         dosis_estandar, ficha_tecnica_key, hoja_msds_key)
    SELECT 'Insumo volumen ' || g, 'Principio ' || g, 'LIQUIDO', 'L', 'RD-VOL-' || g, '10%', '5 ml/L', 'f/' || g, 'm/' || g
      FROM generate_series(1, 30) g;

    INSERT INTO clientes (razon_social, ruc, codigo_corto, direccion_fiscal, giro_negocio, contacto_nombre, contacto_cargo,
                          contacto_telefono, contacto_correo, created_at)
    SELECT 'Cliente Volumen ' || g || ' S.A.C.', (20000000000 + g)::text, 'VOL' || lpad(g::text, 4, '0'), 'Av. Prueba ' || g,
           'Industria', 'Contacto ' || g, 'Jefe', '999999999', 'c' || g || '@example.com', now() - interval '2 years'
      FROM generate_series(1, ${CLIENTES}) g;

    INSERT INTO proyectos (cliente_id, nombre, direccion_sede, distrito, provincia, departamento, contacto_nombre,
                           contacto_cargo, contacto_telefono)
    SELECT c.id, 'SEDE_' || s, 'Calle ' || s, 'Lima', 'Lima', 'Lima', 'Contacto', 'Jefe', '999999999'
      FROM clientes c CROSS JOIN generate_series(1, 2) s;

    INSERT INTO servicios_contratados (proyecto_id, tipo_servicio, frecuencia, area_total_m2, area_tratar_m2,
                                       requiere_certificado, vigencia_dias, created_at)
    SELECT p.id, t.tipo, 'MENSUAL', 1000, 800, t.tipo = 'DRT', CASE WHEN t.tipo = 'DRT' THEN 30 END, now() - interval '2 years'
      FROM proyectos p CROSS JOIN (VALUES ('DRT'), ('DSF')) t(tipo);

    WITH tecnicos AS (SELECT array_agg(id ORDER BY dni) AS ids FROM personal WHERE cargo = 'TECNICO_OPERADOR')
    INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, tecnico_titular_id, fecha, hora, estado_campo)
    SELECT p.cliente_id, p.id, s.id, (SELECT ids[1 + (abs(hashtext(s.id::text)) % 20)] FROM tecnicos),
           (current_date - (m * 30 + abs(hashtext(s.id::text)) % 25)),
           -- 10:00 marca las visitas atendidas; pasan a EN_REVISION después de registrar su mapa.
           CASE WHEN m = 0 THEN '09:00'::time ELSE '10:00'::time END, 'PENDIENTE'
      FROM servicios_contratados s JOIN proyectos p ON p.id = s.proyecto_id
     CROSS JOIN generate_series(0, 11) m;

    WITH insumos_ AS (SELECT array_agg(id ORDER BY nombre_comercial) AS ids FROM insumos)
    INSERT INTO inspecciones (servicio_id, visita_id, codigo_inspeccion, estado, fecha_ejecucion, tecnicos_participantes,
                              snapshot_catalogos)
    SELECT v.servicio_id, v.id, 'INS-VOL-' || row_number() OVER (ORDER BY v.id),
           CASE WHEN v.fecha > current_date - 20 THEN 'CERRADO' ELSE 'APROBADO' END, v.fecha,
           jsonb_build_array(jsonb_build_object('id', v.tecnico_titular_id::text, 'nombre', 'Tecnico Volumen')),
           jsonb_build_object('insumos', jsonb_build_array(
             jsonb_build_object('insumoId', (SELECT ids[1 + (abs(hashtext(v.id::text)) % 30)] FROM insumos_)::text,
                                'cantidadUtilizada', 500, 'unidad', 'ml'),
             jsonb_build_object('insumoId', (SELECT ids[1 + (abs(hashtext(v.servicio_id::text)) % 30)] FROM insumos_)::text,
                                'cantidadUtilizada', 1.5, 'unidad', 'L')))
      FROM visitas v
     WHERE v.hora = '10:00';

    INSERT INTO documentos (cliente_id, proyecto_id, inspeccion_id, tipo, codigo, numero_correlativo, estado, fecha)
    SELECT p.cliente_id, p.id, i.id, 'INFORME',
           'INFORME-VOL-' || row_number() OVER (ORDER BY i.id) || '-' || extract(year FROM i.fecha_ejecucion),
           row_number() OVER (PARTITION BY p.cliente_id ORDER BY i.fecha_ejecucion, i.id), 'APROBADO', i.fecha_ejecucion
      FROM inspecciones i
      JOIN servicios_contratados s ON s.id = i.servicio_id
      JOIN proyectos p ON p.id = s.proyecto_id
     WHERE i.fecha_ejecucion > current_date - 90;

    INSERT INTO planos (proyecto_id, nombre)
    SELECT p.id, 'Plano general' FROM proyectos p WHERE p.nombre = 'SEDE_1';

    INSERT INTO mapa_estaciones (id, plano_id, numero, tipo_estacion)
    SELECT gen_random_uuid(), pl.id, n, 'CEBO_RATICIDA' FROM planos pl CROSS JOIN generate_series(1, 10) n;

    INSERT INTO mapa_visita_estaciones (visita_id, estacion_id, plano_id, pos_x, pos_y, instalada, inspeccion)
    SELECT v.id, me.id, pl.id, me.numero * 0.05, 0.5, true, NULL
      FROM planos pl
      JOIN mapa_estaciones me ON me.plano_id = pl.id
      JOIN servicios_contratados s ON s.proyecto_id = pl.proyecto_id AND s.tipo_servicio = 'DRT'
      JOIN visitas v ON v.servicio_id = s.id;

    UPDATE visitas SET estado_campo = 'EN_REVISION' WHERE hora = '10:00';

    ANALYZE;
  `;
  await t.db.query(sql);
}

describirSi('Spec §1.2: volumen de 1,000 clientes (VOLUMEN=1)', () => {
  let t: TestApp;
  let http: Api;
  let supervisor: Record<string, string>;
  const mediciones: Medicion[] = [];

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
    const inicio = performance.now();
    // VOLUMEN_REUSAR=1 reutiliza una siembra anterior completa (para iterar sobre las consultas sin volver a sembrar).
    const sembrados = await t.db.query(`SELECT count(*)::int AS n FROM clientes WHERE codigo_corto LIKE 'VOL%'`);
    if (process.env.VOLUMEN_REUSAR !== '1' || sembrados.rows[0].n !== CLIENTES) {
      await resetDb(t.db);
      await sembrar(t);
    }
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.VOLUMEN');
    const conteo = await t.db.query(`
      SELECT (SELECT count(*) FROM clientes) AS clientes, (SELECT count(*) FROM proyectos) AS sedes,
             (SELECT count(*) FROM servicios_contratados) AS servicios, (SELECT count(*) FROM visitas) AS visitas,
             (SELECT count(*) FROM inspecciones) AS inspecciones, (SELECT count(*) FROM documentos) AS documentos,
             (SELECT count(*) FROM mapa_visita_estaciones) AS estaciones_visita`);
    process.stdout.write(`\n[volumen] datos listos en ${Math.round(performance.now() - inicio)} ms: ${JSON.stringify(conteo.rows[0])}\n`);
  }, 600_000);

  afterAll(async () => {
    // quiet.ts silencia la consola: el reporte va directo a stdout.
    process.stdout.write(`\n[volumen] p50 / p95 / máx en ms (${REPETICIONES} repeticiones), tamaño de la respuesta:\n`);
    for (const m of mediciones) process.stdout.write(`  ${m.endpoint}  ${m.p50} / ${m.p95} / ${m.max} ms  ${m.bytes} B\n`);
    await t?.close();
  });

  async function medir(endpoint: string, autorizacion?: Record<string, string>): Promise<Medicion> {
    const tiempos: number[] = [];
    let bytes = 0;
    for (let i = 0; i <= REPETICIONES; i += 1) {
      const inicio = performance.now();
      const res = await http.get(endpoint, autorizacion);
      const ms = performance.now() - inicio;
      expect(res.status).toBe(200);
      bytes = Buffer.byteLength(JSON.stringify(res.body));
      if (i > 0) tiempos.push(ms); // la primera calienta conexiones y planes
    }
    const medicion = {
      endpoint,
      p50: Math.round(percentil(tiempos, 50)),
      p95: Math.round(percentil(tiempos, 95)),
      max: Math.round(Math.max(...tiempos)),
      bytes,
    };
    mediciones.push(medicion);
    return medicion;
  }

  const hoy = () => new Date().toISOString().slice(0, 10);
  const haceDias = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10);
  const mes = () => `${hoy().slice(0, 8)}01`;

  it.each([
    ['lista de clientes', () => '/mantenimiento/clientes'],
    ['alertas del panel', () => '/estadisticas/alertas'],
    ['resumen de clientes (mes)', () => `/estadisticas/clientes/resumen?desde=${mes()}&hasta=${hoy()}`],
    ['resumen de clientes (año, DRT)', () => `/estadisticas/clientes/resumen?desde=${haceDias(365)}&hasta=${hoy()}&tipoServicio=DRT`],
    ['control de actividades (año)', () => `/estadisticas/actividades?desde=${haceDias(365)}&hasta=${hoy()}`],
    ['servicios por tipo (año)', () => `/estadisticas/servicios-por-tipo?desde=${haceDias(365)}&hasta=${hoy()}`],
    ['consumo de insumos (año)', () => `/estadisticas/consumo-insumos?desde=${haceDias(365)}&hasta=${hoy()}`],
    ['clientes sin servicio (DSF)', () => '/estadisticas/clientes/sin-servicio?tipoServicio=DSF'],
  ])('%s responde con p95 bajo el presupuesto', async (_nombre, ruta) => {
    const { p95 } = await medir(ruta(), supervisor);
    expect(p95).toBeLessThan(PRESUPUESTO_P95_MS);
  });

  it('expediente de un cliente: historial por servicio y carpeta de PDF', async () => {
    const { rows } = await t.db.query(`SELECT id FROM clientes ORDER BY codigo_corto OFFSET 500 LIMIT 1`);
    const clienteId = rows[0].id as string;
    expect((await medir(`/estadisticas/clientes/${clienteId}/historial?orden=servicio&offset=20`, supervisor)).p95).toBeLessThan(PRESUPUESTO_P95_MS);
    expect((await medir(`/estadisticas/clientes/${clienteId}/carpeta`, supervisor)).p95).toBeLessThan(PRESUPUESTO_P95_MS);
  });
});
