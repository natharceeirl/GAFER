/**
 * sync-mapa-murino.e2e-spec.ts
 * Puente entre la sincronización de campo (sync.v1) y el Mapa Murino contra la aplicación real y PostgreSQL (GAF-62):
 * las estaciones registradas en el campo aparecen en el mapa de la visita sin perder datos ni retirar estaciones
 * por un lote parcial.
 */
import { randomUUID } from 'crypto';
import { leerMigraciones } from '../../src/database/migrator';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal, crearUsuarioConClave } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);

const datosInspeccion = {
  tipoCebo: 'BLOQUE_10G',
  cantidadGramos: 20,
  lote: 'L-1',
  vencimiento: '2027-01-01',
  huboConsumo: false,
  estadoFisico: 'BUENAS_CONDICIONES',
  cantidadReposicion: 0,
};

describe('Sincronización de estaciones hacia el Mapa Murino (GAF-62)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId });
  });

  afterAll(async () => {
    await t.close();
  });

  /** Por defecto el técnico del escenario es el titular de la visita. */
  async function crearVisita(fecha: string, tecnicoTitularId: string | null = esc.tecnicoId): Promise<string> {
    const res = await t.db.query(
      `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora, tecnico_titular_id) VALUES ($1, $2, $3, $4, '08:00', $5) RETURNING id`,
      [esc.clienteId, esc.proyectoId, esc.servicioId, fecha, tecnicoTitularId],
    );
    return res.rows[0].id as string;
  }

  async function crearPlano(nombre: string): Promise<string> {
    const res = await http.post(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, { nombre, puntos: [], cerrado: false });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  /** Abre una inspección del servicio, vinculada a la visita si se indica (visitaId del contrato). */
  async function abrirInspeccion(visitaId?: string): Promise<string> {
    const res = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId, ...(visitaId ? { visitaId } : {}) }, tecnico);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  async function cerrarInspeccion(id: string) {
    expect((await http.post(`/operaciones/inspecciones/${id}/cerrar`, {}, tecnico)).status).toBe(201);
  }

  const operacion = (inspeccionId: string, payload: Record<string, unknown>, tipo = 'REGISTRO_ESTACION') => ({
    operationId: randomUUID(),
    tipo,
    agregadoId: inspeccionId,
    actorId: esc.tecnicoId,
    // Con señal: la marca del dispositivo es la de ahora (el día de trabajo en el campo es el de la inspección).
    clienteTimestamp: new Date().toISOString(),
    payload,
  });

  const sincronizar = (inspeccionId: string, operaciones: object[]) =>
    http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { inspeccionId, operaciones }, tecnico);

  const verMapa = (planoId: string, visitaId: string) => http.get(`/mapa-murino/planos/${planoId}/visitas/${visitaId}`, tecnico);

  const instalar = (inspeccionId: string, numero: number, extra: object = {}) =>
    operacion(inspeccionId, { numeroEstacion: numero, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', posicion: { x: 10 * numero, y: 20 }, ...extra });

  it('con planoId y posicion la estación aparece en el plano indicado del mapa de la visita', async () => {
    await crearPlano('Almacén');
    const patio = await crearPlano('Patio');
    const visita = await crearVisita('2026-03-01');
    const insp = await abrirInspeccion(visita);

    const res = await sincronizar(insp, [instalar(insp, 1, { planoId: patio, posicion: { x: 120, y: 80 }, tipoEstacion: 'TRAMPA_MECANICA' })]);

    expect(res.status).toBe(201);
    expect(res.body.procesadas).toHaveLength(1);
    expect(res.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: visita, planos: [patio], motivos: [] });
    const mapa = await verMapa(patio, visita);
    expect(mapa.status).toBe(200);
    expect(mapa.body.estaciones).toHaveLength(1);
    expect(mapa.body.estaciones[0]).toMatchObject({
      estacion: { numero: 1, tipoEstacion: 'TRAMPA_MECANICA', colorIcono: 'VERDE', colorAura: 'SIN_COLOR' },
      posicion: { x: 120, y: 80 },
      instaladaEnVisita: true,
    });
  });

  describe('GAF-102: tipo de dispositivo y estado de la estación', () => {
    it('la app instala con el tipo de dispositivo y luego informa el estado de la planilla', async () => {
      const plano = await crearPlano('Planta');
      const v1 = await crearVisita('2026-03-01');
      const v2 = await crearVisita('2026-03-15');

      const i1 = await abrirInspeccion(v1);
      const instalacion = await sincronizar(i1, [
        operacion(i1, { numeroEstacion: 1, esInstalacion: true, tipoDispositivo: 'TRAMPA_GOMA', posicion: { x: 10, y: 20 } }),
        operacion(i1, { numeroEstacion: 2, esInstalacion: true, tipoDispositivo: 'CEBO_RATICIDA', posicion: { x: 50, y: 20 } }),
      ]);
      expect(instalacion.body.mapa.estado).toBe('ACTUALIZADO');
      await cerrarInspeccion(i1);

      const i2 = await abrirInspeccion(v2);
      // Sin tipo declarado, la 1 conserva el suyo; la 2 queda sin acceso.
      const res = await sincronizar(i2, [
        operacion(i2, { numeroEstacion: 1, ...datosInspeccion, huboConsumo: true, porcentajeConsumo: 50, estadoFisico: undefined, estadoEstacion: 'CON_CONSUMO' }),
        operacion(i2, { numeroEstacion: 2, ...datosInspeccion, estadoEstacion: 'SIN_ACCESO', observaciones: 'Candado' }),
      ]);
      expect(res.body.mapa.estado).toBe('ACTUALIZADO');

      const mapa = await verMapa(plano, v2);
      const [e1, e2] = mapa.body.estaciones;
      expect(e1.estacion).toMatchObject({ numero: 1, tipoDispositivo: 'TRAMPA_GOMA', tipoEstacion: 'TRAMPA_MECANICA', estadoVisita: 'CON_ACTIVIDAD' });
      expect(e2.estacion).toMatchObject({ numero: 2, tipoDispositivo: 'CEBO_RATICIDA', estadoVisita: 'SIN_INSPECCION' });
      expect(mapa.body.resumen.porEstado).toEqual({ SIN_ACTIVIDAD: 0, CON_ACTIVIDAD: 1, SIN_INSPECCION: 1, CAMBIO_CEBO: 0 });
      expect(mapa.body.resumen.porTipo).toMatchObject({ CEBO_RATICIDA: 1, TRAMPA_GOMA: 1 });
      // La visita de instalación conserva su propio estado.
      expect((await verMapa(plano, v1)).body.estaciones.map((e: { estacion: { estadoVisita: string } }) => e.estacion.estadoVisita)).toEqual([
        'SIN_ACTIVIDAD',
        'SIN_ACTIVIDAD',
      ]);
    });

    it('una trampa se inspecciona sin cebo, lote ni vencimiento y su captura suma al aura; el cebo raticida los sigue exigiendo', async () => {
      const plano = await crearPlano('Planta');
      const visitas = [await crearVisita('2026-03-01'), await crearVisita('2026-03-15'), await crearVisita('2026-03-29')];

      const i1 = await abrirInspeccion(visitas[0]);
      await sincronizar(i1, [
        operacion(i1, { numeroEstacion: 1, esInstalacion: true, tipoDispositivo: 'TRAMPA_CAPTURA', posicion: { x: 10, y: 20 } }),
        operacion(i1, { numeroEstacion: 2, esInstalacion: true, tipoDispositivo: 'CEBO_RATICIDA', posicion: { x: 50, y: 20 } }),
      ]);
      await cerrarInspeccion(i1);

      for (const visita of visitas.slice(1)) {
        const insp = await abrirInspeccion(visita);
        const sinCebo = await sincronizar(insp, [
          operacion(insp, { numeroEstacion: 1, huboConsumo: true, estadoFisico: 'BUENAS_CONDICIONES', estadoEstacion: 'CON_CONSUMO', lote: '' }),
          operacion(insp, { numeroEstacion: 2, huboConsumo: false, estadoFisico: 'BUENAS_CONDICIONES', estadoEstacion: 'SIN_ACTIVIDAD' }),
        ]);
        // El cebo raticida sin sus datos deja el mapa pendiente y dice qué falta; la trampa no aparece en los motivos.
        expect(sinCebo.body.mapa.estado).toBe('PENDIENTE');
        expect(sinCebo.body.mapa.motivos[0]).toBe('Faltan datos de la inspección de la estación 2: tipoCebo, cantidadGramos, lote, vencimiento');
        expect(sinCebo.body.mapa.motivos.join(' ')).not.toMatch(/estación(es)? 1\b/);
        const completo = await sincronizar(insp, [operacion(insp, { numeroEstacion: 2, ...datosInspeccion })]);
        expect(completo.body.mapa.estado).toBe('ACTUALIZADO');
        await cerrarInspeccion(insp);
      }

      const [trampa] = (await verMapa(plano, visitas[2])).body.estaciones;
      expect(trampa.estacion).toMatchObject({ numero: 1, tipoDispositivo: 'TRAMPA_CAPTURA', estadoVisita: 'CON_ACTIVIDAD', colorIcono: 'ROJO' });
      expect(trampa.estacion.colorAura).not.toBe('SIN_COLOR');
      expect(trampa.consumosSeguidos).toBe(2);
      expect(trampa.historial.at(-1)).toEqual({
        fecha: '2026-03-29',
        huboConsumo: true,
        estadoFisico: 'BUENAS_CONDICIONES',
        estadoEstacion: 'CON_CONSUMO',
      });
    });

    it('la migración 022 completa el tipo de las estaciones anteriores desde su forma y es idempotente', async () => {
      const plano = await crearPlano('Planta');
      const visita = await crearVisita('2026-03-01');
      const insp = await abrirInspeccion(visita);
      await sincronizar(insp, [instalar(insp, 1), instalar(insp, 2, { tipoEstacion: 'TRAMPA_MECANICA' })]);

      // Simula la base anterior a 022: sin las columnas nuevas.
      const [down] = (await leerMigraciones('down')).filter((m) => m.nombre.startsWith('022_'));
      await t.db.query(down.sql);
      const [up] = (await leerMigraciones('up')).filter((m) => m.nombre.startsWith('022_'));
      for (let vuelta = 0; vuelta < 2; vuelta++) await t.db.query(up.sql);

      const filas = await t.db.query('SELECT numero, tipo_dispositivo FROM mapa_estaciones ORDER BY numero');
      expect(filas.rows).toEqual([
        { numero: 1, tipo_dispositivo: 'CEBO_RATICIDA' },
        { numero: 2, tipo_dispositivo: 'TRAMPA_SIN_ESPECIFICAR' },
      ]);
      const mapa = await verMapa(plano, visita);
      expect(mapa.body.estaciones.map((e: { estacion: { tipoDispositivo: string } }) => e.estacion.tipoDispositivo)).toEqual([
        'CEBO_RATICIDA',
        'TRAMPA_SIN_ESPECIFICAR',
      ]);

      // Quien inserta solo la forma (una API anterior durante el despliegue) recibe el tipo que le corresponde.
      await t.db.query(`INSERT INTO mapa_estaciones (id, plano_id, numero, tipo_estacion) VALUES ($1, $2, 3, 'TRAMPA_MECANICA')`, [randomUUID(), plano]);
      const tercera = await t.db.query('SELECT tipo_dispositivo FROM mapa_estaciones WHERE numero = 3');
      expect(tercera.rows[0].tipo_dispositivo).toBe('TRAMPA_SIN_ESPECIFICAR');
    });
  });

  it('sin plano, en un proyecto con un solo plano, usa ese plano y la posición que la estación ya tiene', async () => {
    const plano = await crearPlano('Planta');
    const v1 = await crearVisita('2026-03-01');
    const v2 = await crearVisita('2026-03-15');

    const i1 = await abrirInspeccion(v1);
    expect((await sincronizar(i1, [instalar(i1, 1, { posicion: { x: 40, y: 50 } })])).body.mapa.estado).toBe('ACTUALIZADO');
    await cerrarInspeccion(i1);

    const i2 = await abrirInspeccion(v2);
    const res = await sincronizar(i2, [operacion(i2, { numeroEstacion: 1, ...datosInspeccion, huboConsumo: true, porcentajeConsumo: 50, estadoFisico: undefined })]);

    expect(res.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: v2, planos: [plano], motivos: [] });
    const mapa = await verMapa(plano, v2);
    expect(mapa.body.estaciones[0]).toMatchObject({
      estacion: { numero: 1, colorIcono: 'ROJO', colorAura: 'VERDE' },
      posicion: { x: 40, y: 50 },
      reubicadaDesde: null,
    });
    expect(mapa.body.estaciones[0].historial).toEqual([
      {
        tipoCebo: 'BLOQUE_10G',
        cantidadGramos: 20,
        lote: 'L-1',
        vencimiento: '2027-01-01',
        huboConsumo: true,
        porcentajeConsumo: 50,
        cantidadReposicion: 0,
        fecha: '2026-03-15',
      },
    ]);
  });

  it('las observaciones del técnico sobre la estación quedan en su historial del mapa (§5.6)', async () => {
    const plano = await crearPlano('Planta');
    const v1 = await crearVisita('2026-03-01');
    const v2 = await crearVisita('2026-03-15');

    const i1 = await abrirInspeccion(v1);
    await sincronizar(i1, [instalar(i1, 1)]);
    await cerrarInspeccion(i1);

    const i2 = await abrirInspeccion(v2);
    const res = await sincronizar(i2, [
      operacion(i2, { numeroEstacion: 1, ...datosInspeccion, estadoFisico: 'MALAS_CONDICIONES', observaciones: 'Caja con humedad' }),
    ]);

    expect(res.body.mapa.estado).toBe('ACTUALIZADO');
    const mapa = await http.get(`/mapa-murino/planos/${plano}/visitas/${v2}`, autorizacion('SUPERVISOR'));
    expect(mapa.status).toBe(200);
    expect(mapa.body.estaciones[0].historial).toEqual([
      expect.objectContaining({ fecha: '2026-03-15', tipoCebo: 'BLOQUE_10G', estadoFisico: 'MALAS_CONDICIONES', observaciones: 'Caja con humedad' }),
    ]);
  });

  it('sin visita vinculada usa la única visita del servicio en la fecha de ejecución de la inspección', async () => {
    const plano = await crearPlano('Planta');
    const insp = await abrirInspeccion();
    const { rows } = await t.db.query(`SELECT to_char(fecha_ejecucion, 'YYYY-MM-DD') AS fecha FROM inspecciones WHERE id = $1`, [insp]);
    const visita = await crearVisita(rows[0].fecha);

    const res = await sincronizar(insp, [instalar(insp, 1)]);

    expect(res.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: visita, planos: [plano], motivos: [] });
  });

  describe('atención en sede sin visita programada (GAF-114)', () => {
    const fechaEjecucion = async (insp: string) =>
      (await t.db.query(`SELECT to_char(fecha_ejecucion, 'YYYY-MM-DD') AS fecha FROM inspecciones WHERE id = $1`, [insp])).rows[0].fecha as string;
    const visitasDelServicio = async () =>
      (
        await t.db.query(
          `SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, tecnico_titular_id, estado_campo, origen FROM visitas WHERE servicio_id = $1 ORDER BY created_at`,
          [esc.servicioId],
        )
      ).rows;
    const visitaDe = async (insp: string) => (await t.db.query('SELECT visita_id FROM inspecciones WHERE id = $1', [insp])).rows[0].visita_id as string | null;

    it('sin visita ese día crea la visita de la atención, la vincula y actualiza el mapa (no queda PENDIENTE)', async () => {
      const plano = await crearPlano('Planta');
      const insp = await abrirInspeccion();

      const res = await sincronizar(insp, [instalar(insp, 1)]);

      expect(res.status).toBe(201);
      const visitas = await visitasDelServicio();
      expect(visitas).toEqual([
        { id: expect.any(String), fecha: await fechaEjecucion(insp), tecnico_titular_id: esc.tecnicoId, estado_campo: 'EN_CURSO', origen: 'ATENCION_EN_SEDE' },
      ]);
      expect(res.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: visitas[0].id, planos: [plano], motivos: [] });
      expect(await visitaDe(insp)).toBe(visitas[0].id);
      expect((await verMapa(plano, visitas[0].id)).body.estaciones).toHaveLength(1);

      const auditoria = await t.db.query(
        `SELECT modulo, accion, entidad, entidad_id, actor_id, detalles FROM auditoria_eventos WHERE accion = 'CREAR_VISITA_ATENCION_EN_SEDE'`,
      );
      expect(auditoria.rows).toEqual([
        {
          modulo: 'OPERACIONES',
          accion: 'CREAR_VISITA_ATENCION_EN_SEDE',
          entidad: 'visita',
          entidad_id: visitas[0].id,
          actor_id: esc.tecnicoId,
          detalles: expect.objectContaining({ inspeccionId: insp, servicioId: esc.servicioId }),
        },
      ]);

      const programacion = await http.get(`/operaciones/visitas?servicioId=${esc.servicioId}`, autorizacion('SUPERVISOR'));
      expect(programacion.status).toBe(200);
      expect(programacion.body.items).toEqual([expect.objectContaining({ id: visitas[0].id, origen: 'ATENCION_EN_SEDE', editable: false })]);
      const agenda = await http.get(`/operaciones/agenda?fecha=${await fechaEjecucion(insp)}`, tecnico);
      expect(agenda.status).toBe(200);
      expect(agenda.body.visitas).not.toContainEqual(expect.objectContaining({ id: visitas[0].id }));
    });

    it('reenviar o sincronizar otro lote no crea una segunda visita', async () => {
      await crearPlano('Planta');
      const insp = await abrirInspeccion();
      const lote = [instalar(insp, 1)];

      const primero = await sincronizar(insp, lote);
      const reenvio = await sincronizar(insp, lote);
      const otro = await sincronizar(insp, [instalar(insp, 2)]);

      expect(reenvio.body.mapa).toEqual(primero.body.mapa);
      expect(otro.body.mapa).toMatchObject({ estado: 'ACTUALIZADO', visitaId: primero.body.mapa.visitaId });
      expect(await visitasDelServicio()).toHaveLength(1);
      const auditoria = await t.db.query(`SELECT count(*)::int AS n FROM auditoria_eventos WHERE accion = 'CREAR_VISITA_ATENCION_EN_SEDE'`);
      expect(auditoria.rows[0].n).toBe(1);
    });

    it('lotes simultáneos de la misma inspección crean una sola visita', async () => {
      await crearPlano('Planta');
      const insp = await abrirInspeccion();
      await Promise.all([sincronizar(insp, [instalar(insp, 1)]), sincronizar(insp, [instalar(insp, 2)])]);
      expect(await visitasDelServicio()).toHaveLength(1);
    });

    it('con una visita programada ese día se usa esa y no se crea otra', async () => {
      const plano = await crearPlano('Planta');
      const insp = await abrirInspeccion();
      const visita = await crearVisita(await fechaEjecucion(insp));

      const res = await sincronizar(insp, [instalar(insp, 1)]);

      expect(res.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: visita, planos: [plano], motivos: [] });
      expect((await visitasDelServicio()).map((v: { id: string; origen: string }) => [v.id, v.origen])).toEqual([[visita, 'PROGRAMADA']]);
    });

    it('la migración 021 es idempotente', async () => {
      const migraciones = await leerMigraciones('up');
      expect(migraciones.map((m) => m.nombre)).toContain('021_visita_atencion_en_sede.up.sql');
      for (let vuelta = 0; vuelta < 2; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
    });
  });

  it('con varios planos y sin planoId acepta el lote, deja el mapa PENDIENTE con un motivo visible y no escribe en el mapa', async () => {
    await crearPlano('Almacén');
    await crearPlano('Patio');
    const visita = await crearVisita('2026-03-01');
    const insp = await abrirInspeccion(visita);

    const res = await sincronizar(insp, [instalar(insp, 1)]);

    expect(res.status).toBe(201);
    expect(res.body.procesadas).toHaveLength(1);
    expect(res.body.mapa.estado).toBe('PENDIENTE');
    expect(res.body.mapa.motivos.join(' ')).toContain('envíe planoId');

    const estado = await http.get(`/mapa-murino/inspecciones/${insp}/sincronizacion`, tecnico);
    expect(estado.status).toBe(200);
    expect(estado.body).toEqual(res.body.mapa);

    const enMapa = await t.db.query('SELECT count(*)::int AS n FROM mapa_visita_estaciones');
    expect(enMapa.rows[0].n).toBe(0);
    const auditoria = await t.db.query(`SELECT count(*)::int AS n FROM inspecciones_auditoria WHERE inspeccion_id = $1 AND accion = 'REGISTRO_ESTACION'`, [insp]);
    expect(auditoria.rows[0].n).toBe(1);
  });

  it('un lote parcial no retira estaciones: queda PENDIENTE hasta que llega el resto y entonces registra la visita completa', async () => {
    const plano = await crearPlano('Planta');
    const v1 = await crearVisita('2026-03-01');
    const v2 = await crearVisita('2026-03-15');
    const i1 = await abrirInspeccion(v1);
    await sincronizar(i1, [instalar(i1, 1), instalar(i1, 2)]);
    await cerrarInspeccion(i1);

    const i2 = await abrirInspeccion(v2);
    const parcial = await sincronizar(i2, [operacion(i2, { numeroEstacion: 1, ...datosInspeccion })]);
    expect(parcial.status).toBe(201);
    expect(parcial.body.mapa.estado).toBe('PENDIENTE');
    expect(parcial.body.mapa.motivos[0]).toContain('Faltan sincronizar las estaciones 2 del plano "Planta"');
    expect((await verMapa(plano, v2)).status).toBe(404);
    expect((await verMapa(plano, v1)).body.estaciones).toHaveLength(2);

    const resto = await sincronizar(i2, [operacion(i2, { numeroEstacion: 2, ...datosInspeccion })]);
    expect(resto.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: v2, planos: [plano], motivos: [] });
    const mapa = await verMapa(plano, v2);
    expect(mapa.body.estaciones.map((e: { estacion: { numero: number } }) => e.estacion.numero)).toEqual([1, 2]);
  });

  it('una estación declarada retirada sale del mapa; las demás siguen', async () => {
    const plano = await crearPlano('Planta');
    const v1 = await crearVisita('2026-03-01');
    const v2 = await crearVisita('2026-03-15');
    const i1 = await abrirInspeccion(v1);
    await sincronizar(i1, [instalar(i1, 1), instalar(i1, 2)]);
    await cerrarInspeccion(i1);

    const i2 = await abrirInspeccion(v2);
    const res = await sincronizar(i2, [operacion(i2, { numeroEstacion: 1, ...datosInspeccion }), operacion(i2, { numeroEstacion: 2, retirada: true })]);

    expect(res.body.mapa.estado).toBe('ACTUALIZADO');
    const mapa = await verMapa(plano, v2);
    expect(mapa.body.estaciones.map((e: { estacion: { numero: number } }) => e.estacion.numero)).toEqual([1]);
  });

  it('reenviar el mismo lote es idempotente: no duplica auditoría ni cambia el mapa', async () => {
    const plano = await crearPlano('Planta');
    const visita = await crearVisita('2026-03-01');
    const insp = await abrirInspeccion(visita);
    const lote = [instalar(insp, 1), instalar(insp, 2)];

    const primero = await sincronizar(insp, lote);
    const mapaAntes = (await verMapa(plano, visita)).body;
    const filasAntes = await t.db.query('SELECT estacion_id, pos_x, pos_y, instalada FROM mapa_visita_estaciones ORDER BY estacion_id');

    const reenvio = await sincronizar(insp, lote);

    expect(reenvio.status).toBe(201);
    expect(reenvio.body.procesadas).toEqual([]);
    expect(reenvio.body.omitidasIdempotentes).toEqual(primero.body.procesadas);
    expect(reenvio.body.mapa).toEqual(primero.body.mapa);
    expect((await verMapa(plano, visita)).body).toEqual(mapaAntes);
    const filasDespues = await t.db.query('SELECT estacion_id, pos_x, pos_y, instalada FROM mapa_visita_estaciones ORDER BY estacion_id');
    expect(filasDespues.rows).toEqual(filasAntes.rows);
    const auditoria = await t.db.query(`SELECT count(*)::int AS n FROM inspecciones_auditoria WHERE inspeccion_id = $1 AND accion = 'REGISTRO_ESTACION'`, [insp]);
    expect(auditoria.rows[0].n).toBe(2);
  });

  it('un planoId de otro proyecto no se usa: el mapa queda PENDIENTE', async () => {
    await crearPlano('Planta');
    const otro = await crearEscenario(http);
    const ajeno = await http.post(`/mapa-murino/proyectos/${otro.proyectoId}/planos`, { nombre: 'Ajeno' });
    const visita = await crearVisita('2026-03-01');
    const insp = await abrirInspeccion(visita);

    const res = await sincronizar(insp, [instalar(insp, 1, { planoId: ajeno.body.id })]);

    expect(res.body.mapa.estado).toBe('PENDIENTE');
    expect(res.body.mapa.motivos[0]).toContain('no es del proyecto');
    const enMapa = await t.db.query('SELECT count(*)::int AS n FROM mapa_visita_estaciones');
    expect(enMapa.rows[0].n).toBe(0);
  });

  it('la visita de otro titular no se abre (403), pero quien ya participa en su inspección escribe el mapa y la visita conserva su titular', async () => {
    const plano = await crearPlano('Planta');
    const titular = await crearUsuarioConClave(t.db, 'TECNICO_OPERADOR');
    const visita = await crearVisita('2026-03-01', titular.id);
    // Un técnico no titular no abre la visita de otro (403, GAF-104); participa si se sumó en sede (cuadrilla)
    // antes de que la inspección quedara vinculada a esa visita.
    const directa = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId, visitaId: visita }, tecnico);
    expect(directa.status).toBe(403);
    const insp = await abrirInspeccion();
    await t.db.query('UPDATE inspecciones SET visita_id = $1 WHERE id = $2', [visita, insp]);

    const res = await sincronizar(insp, [instalar(insp, 1)]);

    expect(res.status).toBe(201);
    expect(res.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: visita, planos: [plano], motivos: [] });
    const { rows } = await t.db.query('SELECT tecnico_titular_id FROM visitas WHERE id = $1', [visita]);
    expect(rows[0].tecnico_titular_id).toBe(titular.id);
  });

  it('una inspección sin visita no escribe el mapa de la visita que otro técnico tiene ese día: queda PENDIENTE', async () => {
    await crearPlano('Planta');
    const titular = await crearUsuarioConClave(t.db, 'TECNICO_OPERADOR');
    const { rows: hoy } = await t.db.query(`SELECT to_char(now() AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS f`);
    await crearVisita(hoy[0].f, titular.id);
    const insp = await abrirInspeccion();

    const res = await sincronizar(insp, [instalar(insp, 1)]);

    expect(res.status).toBe(201);
    expect(res.body.mapa.estado).toBe('PENDIENTE');
    expect(res.body.mapa.motivos.join()).toContain('titular');
    const enMapa = await t.db.query('SELECT count(*)::int AS n FROM mapa_visita_estaciones');
    expect(enMapa.rows[0].n).toBe(0);
  });

  it('en una visita sin titular el técnico que la atiende escribe el mapa, queda a su nombre y la visita sigue sin titular', async () => {
    const plano = await crearPlano('Planta');
    const visita = await crearVisita('2026-03-01', null);
    const insp = await abrirInspeccion(visita);
    const res = await sincronizar(insp, [instalar(insp, 1), instalar(insp, 2)]);
    expect(res.status).toBe(201);
    expect(res.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: visita, planos: [plano], motivos: [] });
    expect((await verMapa(plano, visita)).body.estaciones).toHaveLength(2);
    const { rows } = await t.db.query('SELECT tecnico_titular_id FROM visitas WHERE id = $1', [visita]);
    expect(rows[0].tecnico_titular_id).toBeNull();
    const { rows: autores } = await t.db.query('SELECT DISTINCT actor_id FROM inspecciones_auditoria WHERE inspeccion_id = $1', [insp]);
    expect(autores).toEqual([{ actor_id: esc.tecnicoId }]);
  });

  it('un mapa que quedó PENDIENTE por la regla anterior se proyecta al reenviar el mismo lote', async () => {
    const plano = await crearPlano('Planta');
    const visita = await crearVisita('2026-03-01', null);
    const insp = await abrirInspeccion(visita);
    const lote = [instalar(insp, 1)];
    await sincronizar(insp, lote);
    // Se deja como lo dejaba la regla anterior: estaciones en la auditoría, sin mapa y PENDIENTE.
    await t.db.query('DELETE FROM mapa_visita_estaciones');
    await t.db.query(`UPDATE mapa_sync_inspecciones SET estado = 'PENDIENTE' WHERE inspeccion_id = $1`, [insp]);

    const res = await sincronizar(insp, lote);

    expect(res.body.omitidasIdempotentes).toHaveLength(1);
    expect(res.body.mapa).toMatchObject({ estado: 'ACTUALIZADO', planos: [plano] });
    expect((await verMapa(plano, visita)).body.estaciones).toHaveLength(1);
  });

  it('un estacionId que ya pertenece a otro plano deja el mapa PENDIENTE con el motivo del conflicto, sin fallar la sincronización', async () => {
    const almacen = await crearPlano('Almacén');
    const patio = await crearPlano('Patio');
    const visita = await crearVisita('2026-03-01');
    const insp = await abrirInspeccion(visita);
    const estacionId = randomUUID();
    expect((await sincronizar(insp, [instalar(insp, 1, { planoId: almacen, estacionId })])).body.mapa.estado).toBe('ACTUALIZADO');

    const res = await sincronizar(insp, [instalar(insp, 1, { planoId: almacen, estacionId }), instalar(insp, 2, { planoId: patio, estacionId })]);

    expect(res.status).toBe(201);
    expect(res.body.mapa.estado).toBe('PENDIENTE');
    expect(res.body.mapa.motivos.join()).toContain('otro plano');
    expect((await verMapa(patio, visita)).status).toBe(404);
  });

  it('consultar el estado de una inspección que no sincronizó estaciones responde 404 y sin sesión 401', async () => {
    const insp = await abrirInspeccion();
    expect((await http.get(`/mapa-murino/inspecciones/${insp}/sincronizacion`, tecnico)).status).toBe(404);
    expect((await api(t.baseUrl, null).get(`/mapa-murino/inspecciones/${insp}/sincronizacion`)).status).toBe(401);
  });

  describe('Fase 2: instalación y tres monitoreos sincronizados desde la app (offline, días después)', () => {
    /** Operación con la marca del dispositivo del día de la visita (la app la envía cuando recupera la señal). */
    const operacionEn = (fecha: string, inspeccionId: string, payload: Record<string, unknown>, tipo = 'REGISTRO_ESTACION') => ({
      ...operacion(inspeccionId, payload, tipo),
      clienteTimestamp: `${fecha}T15:00:00.000Z`,
    });

    /** Acta DRT mínima de la visita, como la envía la app (las estadísticas la leen). */
    const actaDrt = (planoA: string, planoB: string, conConsumo: boolean) => ({
      trampasActivadas: 0,
      roedoresDetectados: [],
      planillaEstaciones: [
        { numero: 1, planoId: planoA, estado: conConsumo ? 'CON_CONSUMO' : 'SIN_ACTIVIDAD', cantidadGramos: 20, consumoGramos: conConsumo ? 5 : 0 },
        { numero: 2, planoId: planoA, estado: 'SIN_ACTIVIDAD', cantidadGramos: 20, consumoGramos: 0 },
        { numero: 1, planoId: planoB, estado: 'SIN_ACTIVIDAD', cantidadGramos: 20, consumoGramos: 0 },
      ],
    });

    it('cuatro visitas: aura que escala, historial con sus fechas, visitas pasadas intactas, reenvío idempotente y estadísticas por mes', async () => {
      const planoA = await crearPlano('Almacén');
      const planoB = await crearPlano('Patio');
      // El plano A tiene imagen: la app ubica sus estaciones sobre ella.
      const subida = await http.post(`/mapa-murino/planos/${planoA}/imagen/subida`, { contentType: 'image/png', tamanoBytes: PNG.length }, autorizacion('SUPERVISOR'));
      expect(subida.status).toBe(201);
      t.imagenesPlano.guardar(subida.body.key, PNG);
      expect((await http.put(`/mapa-murino/planos/${planoA}/imagen`, { key: subida.body.key }, autorizacion('SUPERVISOR'))).status).toBe(200);
      const ubicacionEnImagen = async (estacionId: string) => {
        const planos = (await http.get(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, tecnico)).body as Array<{
          id: string;
          imagen: { ubicaciones: Array<{ estacionId: string; posicion: { x: number; y: number } }> } | null;
        }>;
        return planos.find((p) => p.id === planoA)?.imagen?.ubicaciones.find((u) => u.estacionId === estacionId)?.posicion;
      };
      const fechas = ['2026-01-05', '2026-02-05', '2026-03-05', '2026-04-05'];
      const visitas: string[] = [];
      for (const f of fechas) visitas.push(await crearVisita(f));

      // V0: instalación con posiciones sobre el plano (0..1); el mismo número 1 en dos planos es otra estación.
      const lugar = { a1: { x: 0.25, y: 0.5 }, a2: { x: 0.75, y: 0.5 }, b1: { x: 0.5, y: 0.25 } };
      const i0 = await abrirInspeccion(visitas[0]);
      const instalacion = await sincronizar(i0, [
        operacionEn(fechas[0], i0, { numeroEstacion: 1, planoId: planoA, esInstalacion: true, tipoDispositivo: 'CEBO_RATICIDA', posicionEnImagen: lugar.a1 }),
        operacionEn(fechas[0], i0, { numeroEstacion: 2, planoId: planoA, esInstalacion: true, tipoDispositivo: 'CEBO_RATICIDA', posicionEnImagen: lugar.a2 }),
        operacionEn(fechas[0], i0, { numeroEstacion: 1, planoId: planoB, esInstalacion: true, tipoDispositivo: 'CEBO_RATICIDA', posicionEnImagen: lugar.b1 }),
        operacionEn(fechas[0], i0, actaDrt(planoA, planoB, false), 'REGISTRO_SERVICIO_DRT'),
      ]);
      expect(instalacion.status).toBe(201);
      expect(instalacion.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: visitas[0], planos: [planoA, planoB], motivos: [] });
      await cerrarInspeccion(i0);

      const idsA = (await verMapa(planoA, visitas[0])).body.estaciones.map((e: { estacion: { id: string } }) => e.estacion.id);
      const idB = (await verMapa(planoB, visitas[0])).body.estaciones[0].estacion.id as string;
      expect(new Set([...idsA, idB]).size).toBe(3);

      let loteV2: object[] = [];
      let mapaV1: unknown = null;
      for (const [n, visita] of visitas.slice(1).entries()) {
        const fecha = fechas[n + 1];
        const insp = await abrirInspeccion(visita);
        // La app reenvía la posición de cada estación; en V2 con un temblor menor a la tolerancia (no es reubicación).
        const temblor = n === 1 ? 0.001 : 0;
        const lote = [
          operacionEn(fecha, insp, {
            numeroEstacion: 1,
            planoId: planoA,
            estacionId: idsA[0],
            posicionEnImagen: { x: lugar.a1.x + temblor, y: lugar.a1.y },
            ...datosInspeccion,
            huboConsumo: true,
            porcentajeConsumo: 50,
            estadoFisico: undefined,
            estadoEstacion: 'CON_CONSUMO',
          }),
          operacionEn(fecha, insp, { numeroEstacion: 2, planoId: planoA, estacionId: idsA[1], posicionEnImagen: lugar.a2, ...datosInspeccion, estadoEstacion: 'SIN_ACTIVIDAD' }),
          operacionEn(fecha, insp, { numeroEstacion: 1, planoId: planoB, estacionId: idB, posicionEnImagen: lugar.b1, ...datosInspeccion, estadoEstacion: 'SIN_ACTIVIDAD' }),
          operacionEn(fecha, insp, actaDrt(planoA, planoB, true), 'REGISTRO_SERVICIO_DRT'),
        ];
        const res = await sincronizar(insp, lote);
        expect(res.status).toBe(201);
        expect(res.body.mapa).toEqual({ estado: 'ACTUALIZADO', visitaId: visita, planos: [planoA, planoB], motivos: [] });
        const estado = await http.get(`/mapa-murino/inspecciones/${insp}/sincronizacion`, tecnico);
        expect(estado.body).toMatchObject({ estado: 'ACTUALIZADO', visitaId: visita });

        if (n === 0) mapaV1 = (await verMapa(planoA, visita)).body;
        if (n === 1) {
          loteV2 = lote;
          // El temblor no reescribe la ubicación sobre la imagen (no pisa lo ubicado en la web ni la corre de a poco).
          expect(await ubicacionEnImagen(idsA[0])).toEqual(lugar.a1);
          // Reenviar el mismo lote (la respuesta se perdió) no cambia nada.
          const antes = (await verMapa(planoA, visita)).body;
          const reenvio = await sincronizar(insp, lote);
          expect(reenvio.status).toBe(201);
          expect(reenvio.body.procesadas).toEqual([]);
          expect(reenvio.body.omitidasIdempotentes).toHaveLength(lote.length);
          expect(reenvio.body.mapa.estado).toBe('ACTUALIZADO');
          expect((await verMapa(planoA, visita)).body).toEqual(antes);
        }
        await cerrarInspeccion(insp);
      }
      expect(loteV2).toHaveLength(4);

      // Las cuatro visitas del plano, con sus fechas.
      const listadas = await http.get(`/mapa-murino/planos/${planoA}/visitas`, tecnico);
      expect(listadas.status).toBe(200);
      expect(listadas.body.map((v: { visitaId: string; fecha: string }) => [v.visitaId, v.fecha])).toEqual(visitas.map((v, i) => [v, fechas[i]]));

      // V3: la estación 1 con consumo en cada visita escaló su aura; la 2, sin consumo, sigue sin color.
      const v3 = (await verMapa(planoA, visitas[3])).body;
      const [a1, a2] = v3.estaciones;
      expect(a1.estacion).toMatchObject({ id: idsA[0], numero: 1, colorIcono: 'ROJO', colorAura: 'NARANJA' });
      expect(a1.consumosSeguidos).toBe(3);
      expect(a1.reubicadaDesde).toBeNull();
      expect(a1.reubicaciones).toEqual([]);
      expect(a1.posicion).toEqual({ x: 250, y: 500 });
      expect(a2.estacion).toMatchObject({ id: idsA[1], numero: 2, colorAura: 'SIN_COLOR' });
      // Historial por estación: las tres inspecciones con la fecha de su visita.
      expect(a1.historial.map((h: { fecha: string; huboConsumo: boolean }) => [h.fecha, h.huboConsumo])).toEqual([
        ['2026-02-05', true],
        ['2026-03-05', true],
        ['2026-04-05', true],
      ]);
      // La estación 1 del otro plano es otra estación: sin consumo, sin aura.
      const [b1] = (await verMapa(planoB, visitas[3])).body.estaciones;
      expect(b1.estacion).toMatchObject({ id: idB, numero: 1, colorAura: 'SIN_COLOR' });
      expect(b1.historial.map((h: { fecha: string }) => h.fecha)).toEqual(['2026-02-05', '2026-03-05', '2026-04-05']);

      // La visita V1 se sigue viendo como quedó.
      expect((await verMapa(planoA, visitas[1])).body).toEqual(mapaV1);

      // Estadísticas DRT: una inspección por mes, en el mes de su visita (sin tocar fecha_ejecucion).
      const supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.FASE2');
      const stats = await http.get(`/estadisticas/drt?desde=2026-01-01&hasta=2026-04-30&clienteId=${esc.clienteId}`, supervisor);
      expect(stats.status).toBe(200);
      expect(stats.body.resumenMensual.map((m: { mes: string; inspecciones: number }) => [m.mes, m.inspecciones])).toEqual([
        ['2026-01', 1],
        ['2026-02', 1],
        ['2026-03', 1],
        ['2026-04', 1],
      ]);
      expect(stats.body.ultimasInspecciones.map((i: { fecha: string }) => i.fecha)).toEqual(fechas);
    });
  });
});
