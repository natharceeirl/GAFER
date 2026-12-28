/**
 * mantenimiento-alcance-v6.e2e-spec.ts
 * Brechas del mantenimiento frente a la especificación v6, contra PostgreSQL real: observaciones del servicio (§7.3) y
 * del equipo (§7.5), frecuencia cada 10 días (§2), autorización DIGESA obligatoria en el alta del insumo (§7.4).
 *
 * Historial de versiones
 *   v1.0  2026-12-25  ihuayhuam  Creación del archivo.
 */
import { randomUUID } from 'crypto';
import { AgendaResponseSchema, SedesActivasResponseSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario } from '../support/fixtures';
import { leerMigraciones } from '../../src/database/migrator';

describe('Mantenimiento: brechas de la especificación v6 (E2E)', () => {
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

  describe('observaciones del servicio contratado (spec §7.3)', () => {
    it('se registran, se corrigen, se borran y el técnico las ve en su agenda y en la atención en sede', async () => {
      const esc = await crearEscenario(http);

      const conObs = await http.patch(`/mantenimiento/servicios-contratados/${esc.servicioId}`, { observaciones: '  Ingreso por la puerta 3  ' });
      expect(conObs.status).toBe(200);
      expect(conObs.body.observaciones).toBe('Ingreso por la puerta 3');
      expect((await http.get(`/mantenimiento/servicios-contratados/${esc.servicioId}`)).body.observaciones).toBe('Ingreso por la puerta 3');

      const visita = randomUUID();
      await t.db.query(`INSERT INTO visitas (id, cliente_id, proyecto_id, servicio_id, fecha, hora) VALUES ($1,$2,$3,$4,'2026-12-26','09:00')`, [
        visita,
        esc.clienteId,
        esc.proyectoId,
        esc.servicioId,
      ]);
      const tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'JPEREZ' });
      const agenda = AgendaResponseSchema.parse((await http.get('/operaciones/agenda?fecha=2026-12-26', tecnico)).body);
      expect(agenda.visitas[0].servicioObservaciones).toBe('Ingreso por la puerta 3');

      const sedes = SedesActivasResponseSchema.parse((await http.get('/operaciones/agenda/sedes-activas', tecnico)).body);
      expect(sedes.sedes[0].servicios[0].observaciones).toBe('Ingreso por la puerta 3');

      const sinObs = await http.patch(`/mantenimiento/servicios-contratados/${esc.servicioId}`, { observaciones: null });
      expect(sinObs.body.observaciones).toBeNull();
    });

    it('se aceptan en el alta y se rechazan si superan el largo máximo', async () => {
      const esc = await crearEscenario(http);
      const base = { proyectoId: esc.proyectoId, tipoServicio: 'DSF', frecuencia: 'MENSUAL', areaTotalM2: 100, areaTratarM2: 50 };

      const alta = await http.post('/mantenimiento/servicios-contratados', { ...base, observaciones: 'Coordinar con vigilancia' });
      expect(alta.status).toBe(201);
      expect(alta.body.observaciones).toBe('Coordinar con vigilancia');

      const larga = await http.post('/mantenimiento/servicios-contratados', { ...base, tipoServicio: 'DSS', observaciones: 'x'.repeat(1001) });
      expect(larga.status).toBe(400);
    });
  });

  describe('personas naturales bajo el cliente VARIOS (spec §7.1, migración 032)', () => {
    async function sembrarVarios(): Promise<string> {
      const migracion = (await leerMigraciones('up')).find((m) => m.nombre.startsWith('032_'));
      // resetDb vacía los clientes: se reaplica la migración (dos veces, para comprobar que es idempotente).
      await t.db.query(migracion!.sql);
      await t.db.query(migracion!.sql);
      const { rows } = await t.db.query(`SELECT id FROM clientes WHERE codigo_corto = 'VARIOS'`);
      expect(rows).toHaveLength(1);
      return rows[0].id;
    }

    const sede = (clienteId: string, extra: Record<string, unknown> = {}) => ({
      clienteId,
      nombre: 'JUAN_PEREZ',
      direccionSede: 'Calle Las Flores 123',
      distrito: 'Mollendo',
      provincia: 'Islay',
      departamento: 'Arequipa',
      contactoNombre: 'Juan Pérez',
      contactoCargo: 'Titular',
      contactoTelefono: '958123456',
      ...extra,
    });

    it('el cliente VARIOS existe con el código reservado y sus sedes exigen el DNI de la persona natural', async () => {
      const variosId = await sembrarVarios();
      const ficha = await http.get(`/mantenimiento/clientes/${variosId}`);
      expect(ficha.body).toMatchObject({ ruc: '12345678910', codigoCorto: 'VARIOS', estado: 'ACTIVO' });

      expect((await http.post('/mantenimiento/proyectos', sede(variosId))).status).toBe(400);
      const alta = await http.post('/mantenimiento/proyectos', sede(variosId, { dniPersona: '45891234' }));
      expect(alta.status).toBe(201);
      expect(alta.body.dniPersona).toBe('45891234');
      expect((await http.get(`/mantenimiento/proyectos/${alta.body.id}`)).body.dniPersona).toBe('45891234');

      // El mismo DNI no se repite dentro de VARIOS.
      expect((await http.post('/mantenimiento/proyectos', sede(variosId, { nombre: 'JUAN_PEREZ_2', dniPersona: '45891234' }))).status).toBe(409);
      // Al editar no se puede dejar sin DNI.
      expect((await http.patch(`/mantenimiento/proyectos/${alta.body.id}`, { dniPersona: null })).status).toBe(400);
      expect((await http.patch(`/mantenimiento/proyectos/${alta.body.id}`, { dniPersona: '41234567' })).body.dniPersona).toBe('41234567');
    });

    it('las sedes de los demás clientes no llevan DNI y el RUC reservado no se puede usar en otro cliente', async () => {
      await sembrarVarios();
      const esc = await crearEscenario(http);
      expect((await http.post('/mantenimiento/proyectos', sede(esc.clienteId, { dniPersona: '45891234' }))).status).toBe(400);
      expect((await http.patch(`/mantenimiento/proyectos/${esc.proyectoId}`, { dniPersona: '45891234' })).status).toBe(400);

      const otro = await http.post('/mantenimiento/clientes', {
        razonSocial: 'Persona Natural',
        ruc: '12345678910',
        codigoCorto: 'PNAT',
        direccionFiscal: 'Calle 1',
        giroNegocio: 'Hogar',
        contactoNombre: 'Ana',
        contactoCargo: 'Titular',
        contactoTelefono: '958123456',
        contactoCorreo: 'ana@example.com',
      });
      // El código reservado no es un RUC (no empieza con 10 ni 20): se rechaza en la validación, antes del duplicado.
      expect(otro.status).toBe(400);
      expect(JSON.stringify(otro.body)).toContain('El RUC empieza con 10');
    });
  });

  describe('nombre del proyecto (spec §7.2)', () => {
    it('un cambio de nombre exige 4 a 20 caracteres; una sede histórica de nombre largo se sigue leyendo y editando', async () => {
      const esc = await crearEscenario(http);
      expect((await http.patch(`/mantenimiento/proyectos/${esc.proyectoId}`, { nombre: 'PLANTA_CON_NOMBRE_MUY_LARGO' })).status).toBe(400);
      expect((await http.patch(`/mantenimiento/proyectos/${esc.proyectoId}`, { nombre: 'ABC' })).status).toBe(400);

      await t.db.query(`UPDATE proyectos SET nombre = 'PLANTA_HISTORICA_CON_NOMBRE_LARGO' WHERE id = $1`, [esc.proyectoId]);
      const lectura = await http.get(`/mantenimiento/proyectos/${esc.proyectoId}`);
      expect(lectura.status).toBe(200);
      expect(lectura.body.nombre).toBe('PLANTA_HISTORICA_CON_NOMBRE_LARGO');
      const edicion = await http.patch(`/mantenimiento/proyectos/${esc.proyectoId}`, { distrito: 'Islay' });
      expect(edicion.status).toBe(200);
      expect(edicion.body).toMatchObject({ nombre: 'PLANTA_HISTORICA_CON_NOMBRE_LARGO', distrito: 'Islay' });
      expect((await http.patch(`/mantenimiento/proyectos/${esc.proyectoId}`, { nombre: 'PLANTA_NUEVA' })).body.nombre).toBe('PLANTA_NUEVA');
    });
  });

  describe('frecuencia cada 10 días (spec §2)', () => {
    it('registra y actualiza un servicio con frecuencia DECADAL', async () => {
      const esc = await crearEscenario(http);
      const alta = await http.post('/mantenimiento/servicios-contratados', {
        proyectoId: esc.proyectoId,
        tipoServicio: 'DSS',
        frecuencia: 'DECADAL',
        areaTotalM2: 100,
        areaTratarM2: 80,
      });
      expect(alta.status).toBe(201);
      expect(alta.body.frecuencia).toBe('DECADAL');

      const cambio = await http.patch(`/mantenimiento/servicios-contratados/${esc.servicioId}`, { frecuencia: 'DECADAL' });
      expect(cambio.status).toBe(200);
      expect((await http.get(`/mantenimiento/servicios-contratados/${esc.servicioId}`)).body.frecuencia).toBe('DECADAL');
    });
  });

  describe('observaciones del equipo (spec §7.5)', () => {
    it('se registran en el alta, se listan y se corrigen', async () => {
      const alta = await http.post('/mantenimiento/equipos', {
        codigoInterno: 'EQ-OBS-01',
        nombre: 'Aspersora manual',
        tipo: 'ASPERSION',
        observaciones: 'Boquilla de repuesto en almacén',
      });
      expect(alta.status).toBe(201);
      expect(alta.body.observaciones).toBe('Boquilla de repuesto en almacén');

      const lista = await http.get('/mantenimiento/equipos?busqueda=EQ-OBS-01');
      expect(lista.body.items[0].observaciones).toBe('Boquilla de repuesto en almacén');

      const cambio = await http.patch(`/mantenimiento/equipos/${alta.body.id}`, { observaciones: 'Revisar motor' });
      expect(cambio.body.observaciones).toBe('Revisar motor');
      expect((await http.get(`/mantenimiento/equipos/${alta.body.id}`)).body.observaciones).toBe('Revisar motor');

      const estado = await http.patch(`/mantenimiento/equipos/${alta.body.id}/estado`, { estadoOperativo: 'MANTENIMIENTO' });
      expect(estado.body.observaciones).toBe('Revisar motor');
    });
  });

  describe('autorización DIGESA del insumo (spec §7.4)', () => {
    const insumo = {
      nombreComercial: 'Producto Sin Resolución',
      principioActivo: 'Ingrediente Demo',
      presentacion: 'LIQUIDO',
      unidadMedida: 'L',
      registroDigesa: 'RD-SIN-RES-001',
      concentracion: '10%',
      dosisEstandar: '5 ml/L',
      fichaTecnicaKey: 'insumos/fichas/demo.pdf',
      hojaMsdsKey: 'insumos/msds/demo.pdf',
    };

    it('el alta sin la resolución directoral se rechaza con 400', async () => {
      const res = await http.post('/mantenimiento/insumos', insumo);
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).toMatch(/resolucionKey/);
    });

    it('un insumo antiguo sin resolución se sigue leyendo y editando', async () => {
      const fila = await t.db.query(
        `INSERT INTO insumos (nombre_comercial, principio_activo, presentacion, unidad_medida, registro_digesa, concentracion, dosis_estandar, ficha_tecnica_key, hoja_msds_key)
         VALUES ('Antiguo', 'Ingrediente', 'LIQUIDO', 'L', 'RD-ANTIGUO-1', '5%', '1 ml/L', 'f.pdf', 'm.pdf') RETURNING id`,
      );
      const id = fila.rows[0].id;
      expect((await http.get(`/mantenimiento/insumos/${id}`)).body.resolucionKey).toBeNull();

      const edicion = await http.patch(`/mantenimiento/insumos/${id}`, { concentracion: '6%' });
      expect(edicion.status).toBe(200);
      expect(edicion.body).toMatchObject({ concentracion: '6%', resolucionKey: null });

      const conResolucion = await http.patch(`/mantenimiento/insumos/${id}`, { resolucionKey: 'insumos/resoluciones/antiguo.pdf' });
      expect(conResolucion.body.resolucionKey).toBe('insumos/resoluciones/antiguo.pdf');
    });
  });
});
