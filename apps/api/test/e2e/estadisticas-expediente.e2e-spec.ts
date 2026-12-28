/**
 * estadisticas-expediente.e2e-spec.ts
 * Expediente digital acumulativo del cliente contra PostgreSQL real (spec §1 y §3): historial completo de servicios,
 * paginado y ordenado por fecha o por servicio realizado, y carpeta de PDF CLIENTE / PROYECTO / SERVICIO / AÑO.
 */
import { randomUUID } from 'crypto';
import { CarpetaClienteResponseSchema, HistorialServiciosResponseSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { Api, api, crearEscenario, Escenario } from '../support/fixtures';
import { CLIENTE_REPOSITORY, ClienteRepository } from '../../src/mantenimiento/domain/ports/cliente.repository';

describe('Expediente acumulativo del cliente (PostgreSQL E2E)', () => {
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
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.EXPED');
  });
  afterAll(async () => {
    await t.close();
  });

  async function servicio(esc: Escenario, tipoServicio: string): Promise<string> {
    const res = await http.post('/mantenimiento/servicios-contratados', {
      proyectoId: esc.proyectoId,
      tipoServicio,
      frecuencia: 'MENSUAL',
      areaTotalM2: 100,
      areaTratarM2: 100,
      requiereCertificado: false,
    });
    expect(res.status).toBe(201);
    return res.body.id;
  }

  async function inspeccion(servicioId: string, fecha: string, estado = 'APROBADO'): Promise<string> {
    correlativo += 1;
    const res = await t.db.query(
      `INSERT INTO inspecciones (servicio_id, codigo_inspeccion, estado, fecha_ejecucion, tecnicos_participantes)
       VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING id`,
      [servicioId, `INS-EXP-${String(correlativo).padStart(3, '0')}`, estado, fecha, JSON.stringify([{ id: randomUUID(), nombre: 'Juan Perez Gomez' }])],
    );
    return res.rows[0].id;
  }

  async function documento(
    esc: Escenario,
    datos: { tipo: string; fecha: string; estado?: string; inspeccionId?: string | null; proyectoId?: string | null },
  ): Promise<{ id: string; codigo: string }> {
    correlativo += 1;
    const codigo = `${datos.tipo}-EXP-${String(correlativo).padStart(3, '0')}-${datos.fecha.slice(0, 4)}`;
    const res = await t.db.query(
      `INSERT INTO documentos (cliente_id, proyecto_id, inspeccion_id, tipo, codigo, numero_correlativo, estado, fecha)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [esc.clienteId, datos.proyectoId === undefined ? esc.proyectoId : datos.proyectoId, datos.inspeccionId ?? null, datos.tipo, codigo, correlativo, datos.estado ?? 'APROBADO', datos.fecha],
    );
    return { id: res.rows[0].id, codigo };
  }

  describe('recomendaciones cumplidas', () => {
    const TEXTO = 'Sellar la puerta del almacén';

    async function conRecomendacion(): Promise<Escenario> {
      const esc = await crearEscenario(http);
      const inspeccionId = await inspeccion(esc.servicioId, '2026-11-20');
      await t.db.query(
        `INSERT INTO inspecciones_auditoria (inspeccion_id, actor_id, accion, payload_nuevo) VALUES ($1, $2, 'REGISTRO_SERVICIO_CAMPO', $3::jsonb)`,
        [inspeccionId, esc.tecnicoId, JSON.stringify({ recomendaciones: [TEXTO] })],
      );
      return esc;
    }
    const marcar = (clienteId: string, cumplida: boolean) =>
      http.patch(`/estadisticas/clientes/${clienteId}/recomendaciones/cumplimiento`, { texto: TEXTO, cumplida }, supervisor);
    const recomendacion = async (clienteId: string) =>
      (await http.get(`/estadisticas/clientes/${clienteId}/recomendaciones`, supervisor)).body.items[0];

    it('editar el cliente con una ficha leída antes de la marca no la borra, y los demás campos se guardan', async () => {
      const { clienteId } = await conRecomendacion();
      const fichaAnterior = { sector: 'Privado', recomendacionesCumplidas: {} };
      expect((await marcar(clienteId, true)).status).toBe(200);

      const edicion = await http.patch(`/mantenimiento/clientes/${clienteId}`, { razonSocial: 'Cliente Editado S.A.', camposExtra: fichaAnterior });

      expect(edicion.status).toBe(200);
      expect(await recomendacion(clienteId)).toMatchObject({ texto: TEXTO, cumplida: true, marcadoPor: 'SUP.EXPED' });
      expect((await http.get(`/mantenimiento/clientes/${clienteId}`)).body.camposExtra).toMatchObject({ sector: 'Privado' });
    });

    it('una marca hecha entre la lectura y el guardado de la edición tampoco se pierde', async () => {
      const { clienteId } = await conRecomendacion();
      const repo = t.app.get<ClienteRepository>(CLIENTE_REPOSITORY);
      const leido = (await repo.buscarPorId(clienteId))!;
      expect((await marcar(clienteId, true)).status).toBe(200);
      leido.actualizarDatos({ razonSocial: 'Cliente Editado S.A.' });
      await repo.guardar(leido);
      expect(await recomendacion(clienteId)).toMatchObject({ cumplida: true });
    });

    it('marcar y reabrir quedan en la auditoría (spec §8.4)', async () => {
      const { clienteId } = await conRecomendacion();
      await marcar(clienteId, true);
      await marcar(clienteId, false);
      const { rows } = await t.db.query(
        `SELECT actor_usuario, actor_rol, accion, payload_anterior->>'cumplida' AS antes, payload_nuevo->>'cumplida' AS despues, detalles
           FROM auditoria_eventos WHERE entidad = 'cliente' AND entidad_id = $1 AND accion LIKE '%RECOMENDACION%' ORDER BY created_at`,
        [clienteId],
      );
      const comun = { actor_usuario: 'SUP.EXPED', actor_rol: 'SUPERVISOR', detalles: { recomendacion: TEXTO } };
      expect(rows).toEqual([
        { ...comun, accion: 'MARCAR_RECOMENDACION_CUMPLIDA', antes: 'false', despues: 'true' },
        { ...comun, accion: 'REABRIR_RECOMENDACION', antes: 'true', despues: 'false' },
      ]);
    });
  });

  describe('GET /estadisticas/clientes/:id/historial', () => {
    it('lista todo el historial sin límite de fechas, ordenado por fecha o por servicio, y pagina', async () => {
      const esc = await crearEscenario(http);
      const dsf = await servicio(esc, 'DSF');
      const antigua = await inspeccion(esc.servicioId, '2023-03-10');
      await inspeccion(dsf, '2026-11-20');
      await inspeccion(esc.servicioId, '2026-11-25', 'CERRADO');
      await inspeccion(dsf, '2025-06-01', 'ENVIADO_A_REVISION');
      // No ejecutadas: no forman parte del historial.
      await inspeccion(dsf, '2026-12-01', 'BORRADOR');
      await inspeccion(dsf, '2026-12-02', 'OBSERVADO');
      const informe = await documento(esc, { tipo: 'INFORME', fecha: '2023-03-11', inspeccionId: antigua });
      // Otro cliente: no aparece.
      const otro = await crearEscenario(http);
      await inspeccion(otro.servicioId, '2026-11-21');

      const porFecha = await http.get(`/estadisticas/clientes/${esc.clienteId}/historial`, supervisor);
      expect(porFecha.status).toBe(200);
      const cuerpo = HistorialServiciosResponseSchema.parse(porFecha.body);
      expect(cuerpo).toMatchObject({ total: 4, limit: 20, offset: 0, orden: 'fecha' });
      expect(cuerpo.items.map((i) => [i.fecha, i.tipoServicio])).toEqual([
        ['2026-11-25', 'DRT'],
        ['2026-11-20', 'DSF'],
        ['2025-06-01', 'DSF'],
        ['2023-03-10', 'DRT'],
      ]);
      expect(cuerpo.items[3]).toMatchObject({
        inspeccionId: antigua,
        proyectoId: esc.proyectoId,
        proyectoNombre: expect.stringMatching(/^PLANTA_/),
        tecnicos: ['Juan Perez Gomez'],
        estado: 'APROBADO',
        documentoId: informe.id,
        documentoCodigo: informe.codigo,
      });

      const porServicio = await http.get(`/estadisticas/clientes/${esc.clienteId}/historial?orden=servicio`, supervisor);
      expect(porServicio.body.items.map((i: { fecha: string; tipoServicio: string }) => [i.tipoServicio, i.fecha])).toEqual([
        ['DRT', '2026-11-25'],
        ['DRT', '2023-03-10'],
        ['DSF', '2026-11-20'],
        ['DSF', '2025-06-01'],
      ]);

      const pagina = await http.get(`/estadisticas/clientes/${esc.clienteId}/historial?limit=2&offset=2`, supervisor);
      expect(pagina.body).toMatchObject({ total: 4, limit: 2, offset: 2 });
      expect(pagina.body.items.map((i: { fecha: string }) => i.fecha)).toEqual(['2025-06-01', '2023-03-10']);

      const fuera = await http.get(`/estadisticas/clientes/${esc.clienteId}/historial?offset=40`, supervisor);
      expect(fuera.body).toMatchObject({ total: 4, items: [] });

      const soloDsf = await http.get(`/estadisticas/clientes/${esc.clienteId}/historial?tipoServicio=DSF&proyectoId=${esc.proyectoId}`, supervisor);
      expect(soloDsf.body.total).toBe(2);
    });

    it('valida la consulta, responde 404 si el cliente no existe y no admite al Técnico Operador', async () => {
      const esc = await crearEscenario(http);
      const malo = await http.get(`/estadisticas/clientes/${esc.clienteId}/historial?orden=tecnico`, supervisor);
      expect(malo.status).toBe(400);
      expect(malo.body.errors[0].path).toBe('orden');
      expect((await http.get(`/estadisticas/clientes/${esc.clienteId}/historial?limit=500`, supervisor)).status).toBe(400);
      expect((await http.get('/estadisticas/clientes/no-es-uuid/historial', supervisor)).status).toBe(400);
      expect((await http.get(`/estadisticas/clientes/${randomUUID()}/historial`, supervisor)).status).toBe(404);
      const tecnico = autorizacion('TECNICO_OPERADOR', { id: randomUUID(), usuario: 'TEC.EXPED' });
      expect((await http.get(`/estadisticas/clientes/${esc.clienteId}/historial`, tecnico)).status).toBe(403);
    });
  });

  describe('GET /estadisticas/clientes/:id/carpeta', () => {
    it('ubica cada PDF definitivo en CLIENTE / PROYECTO / SERVICIO / AÑO', async () => {
      const esc = await crearEscenario(http);
      const dsf = await servicio(esc, 'DSF');
      const inspDrt = await inspeccion(esc.servicioId, '2026-11-10');
      const inspDsf = await inspeccion(dsf, '2025-05-02');
      const informeDrt = await documento(esc, { tipo: 'INFORME', fecha: '2026-11-11', inspeccionId: inspDrt });
      const informeDsf = await documento(esc, { tipo: 'INFORME', fecha: '2025-05-03', inspeccionId: inspDsf, estado: 'ENVIADO' });
      // Certificado del informe DRT: el servicio sale del certificado.
      const certificado = await documento(esc, { tipo: 'CERTIFICADO', fecha: '2026-11-12', proyectoId: null });
      await t.db.query(
        `INSERT INTO certificados_saneamiento (documento_id, informe_id, inspeccion_id, servicio_id, fecha_servicio, vigencia_dias, vigente_hasta, datos)
         VALUES ($1, $2, $3, $4, '2026-11-10', 30, '2026-12-10', '{}'::jsonb)`,
        [certificado.id, informeDrt.id, inspDrt, esc.servicioId],
      );
      // Reporte de roedores: el servicio sale de su visita.
      const visita = await t.db.query(
        `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora) VALUES ($1, $2, $3, '2026-10-05', '09:00') RETURNING id`,
        [esc.clienteId, esc.proyectoId, esc.servicioId],
      );
      const reporte = await documento(esc, { tipo: 'REPORTE', fecha: '2026-10-06' });
      await t.db.query(`INSERT INTO reportes_roedores (documento_id, proyecto_id, visita_id, datos) VALUES ($1, $2, $3, '{}'::jsonb)`, [
        reporte.id,
        esc.proyectoId,
        visita.rows[0].id,
      ]);
      // Sin PDF definitivo: no está en la carpeta.
      await t.db.query(`INSERT INTO documentos (cliente_id, proyecto_id, tipo, estado) VALUES ($1, $2, 'INFORME', 'ENVIADO_A_REVISION')`, [
        esc.clienteId,
        esc.proyectoId,
      ]);

      const res = await http.get(`/estadisticas/clientes/${esc.clienteId}/carpeta`, supervisor);

      expect(res.status).toBe(200);
      const cuerpo = CarpetaClienteResponseSchema.parse(res.body);
      const codigo = cuerpo.codigoCorto;
      const sede = (await t.db.query('SELECT nombre FROM proyectos WHERE id = $1', [esc.proyectoId])).rows[0].nombre as string;
      expect(cuerpo.documentos.map((d) => [d.documentoId, d.tipoServicio, d.ruta])).toEqual([
        [certificado.id, 'DRT', `${codigo} / ${sede} / DRT / 2026`],
        [informeDrt.id, 'DRT', `${codigo} / ${sede} / DRT / 2026`],
        [reporte.id, 'DRT', `${codigo} / ${sede} / DRT / 2026`],
        [informeDsf.id, 'DSF', `${codigo} / ${sede} / DSF / 2025`],
      ]);

      expect((await http.get(`/estadisticas/clientes/${randomUUID()}/carpeta`, supervisor)).status).toBe(404);
    });
  });
});
