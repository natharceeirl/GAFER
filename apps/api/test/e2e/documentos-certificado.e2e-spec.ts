/**
 * documentos-certificado.e2e-spec.ts
 * Certificado de Saneamiento Ambiental: se emite sobre un INFORME aprobado de un servicio que requiere certificado, ya
 * APROBADO, con numeración global, sus datos congelados (023) y su PDF encolado. Contra la aplicación real y PostgreSQL;
 * la cola y el almacenamiento van en memoria.
 */
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { leerMigraciones } from '../../src/database/migrator';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';

describe('Certificado de saneamiento (POST /documentos/:id/certificado)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;
  let supervisor: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    t.almacen.vaciar();
    t.cola.trabajos.length = 0;
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.CERT' });
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.CERT');
  });

  afterAll(async () => {
    await t.close();
  });

  /** Abre y cierra una inspección del servicio con un consumo; devuelve el informe emitido y la inspección. */
  async function informeDeInspeccion(servicioId = esc.servicioId): Promise<{ informeId: string; inspeccionId: string }> {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    const consumo = { insumoId: esc.insumoId, dosisAplicada: '7.5 ml/L', lote: 'L-2026-A', cantidadUtilizada: 2.5 };
    const cierre = await http.post(`/operaciones/inspecciones/${abierta.body.id}/cerrar`, { consumos: [consumo, consumo] }, tecnico);
    expect(cierre.status).toBe(201);
    const { rows } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [abierta.body.id]);
    return { informeId: rows[0].id, inspeccionId: abierta.body.id };
  }

  async function informeAprobado(servicioId?: string) {
    const r = await informeDeInspeccion(servicioId);
    expect((await http.post(`/documentos/${r.informeId}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor)).status).toBe(201);
    return r;
  }

  /** Spec §4, §7.3: quien emite ingresa las fechas; sin fechas dadas se usan las sugeridas por el detalle del informe. */
  async function emitir(informeId: string, sesion = supervisor, fechas?: { fechaEmision: string; vigenteHasta: string }) {
    const sugeridas = fechas ?? (await http.get(`/documentos/${informeId}`, supervisor)).body.certificado?.sugerencia;
    return http.post(`/documentos/${informeId}/certificado`, sugeridas ?? { fechaEmision: '2026-01-01', vigenteHasta: '2026-12-31' }, sesion);
  }

  async function fechaEjecucion(inspeccionId: string): Promise<string> {
    const { rows } = await t.db.query(`SELECT to_char(fecha_ejecucion, 'YYYY-MM-DD') AS f FROM inspecciones WHERE id = $1`, [inspeccionId]);
    return rows[0].f;
  }

  function sumarDias(fecha: string, dias: number): string {
    return new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
  }

  it('la migración 023 es idempotente', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('023_certificados_saneamiento.up.sql');
    for (let vuelta = 0; vuelta < 2; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
  });

  it('emite el certificado APROBADO, vinculado al informe, con las fechas que ingresó quien lo emite, y encola su PDF', async () => {
    const { informeId, inspeccionId } = await informeAprobado();
    const fecha = await fechaEjecucion(inspeccionId);

    expect((await http.post(`/documentos/${informeId}/certificado`, {}, supervisor)).status).toBe(400);
    const invertidas = await emitir(informeId, supervisor, { fechaEmision: sumarDias(fecha, 5), vigenteHasta: sumarDias(fecha, 5) });
    expect(invertidas.status).toBe(400);
    const antesDelServicio = await emitir(informeId, supervisor, { fechaEmision: sumarDias(fecha, -1), vigenteHasta: sumarDias(fecha, 60) });
    expect(antesDelServicio.status).toBe(400);
    expect(antesDelServicio.body.message).toMatch(/no puede ser anterior a la del servicio/);
    expect((await t.db.query(`SELECT count(*)::int AS n FROM documentos WHERE tipo = 'CERTIFICADO'`)).rows).toEqual([{ n: 0 }]);

    const res = await emitir(informeId, supervisor, { fechaEmision: sumarDias(fecha, 2), vigenteHasta: sumarDias(fecha, 45) });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      codigo: expect.stringMatching(/^CERTIFICADO-001-\d{4}$/),
      numeroCorrelativo: 1,
      estado: 'APROBADO',
      informeId,
      fechaServicio: fecha,
      fechaEmision: sumarDias(fecha, 2),
      vigenteHasta: sumarDias(fecha, 45),
    });
    const { rows: [fila] } = await t.db.query(
      `SELECT to_char(fecha_emision, 'YYYY-MM-DD') AS emision, to_char(vigente_hasta, 'YYYY-MM-DD') AS vence, vigencia_dias, datos
         FROM certificados_saneamiento WHERE documento_id = $1`, [res.body.id]);
    expect(fila).toMatchObject({ emision: sumarDias(fecha, 2), vence: sumarDias(fecha, 45), vigencia_dias: 30, datos: { version: 2 } });
    expect(t.cola.trabajos).toContain(res.body.id);

    const { rows } = await t.db.query(
      `SELECT d.tipo, d.cliente_id, d.proyecto_id, d.inspeccion_id, d.pdf_estado, c.informe_id, c.inspeccion_id AS insp, c.servicio_id
         FROM documentos d JOIN certificados_saneamiento c ON c.documento_id = d.id WHERE d.id = $1`,
      [res.body.id],
    );
    expect(rows).toEqual([
      {
        tipo: 'CERTIFICADO',
        cliente_id: esc.clienteId,
        proyecto_id: esc.proyectoId,
        inspeccion_id: null,
        pdf_estado: 'PENDIENTE',
        informe_id: informeId,
        insp: inspeccionId,
        servicio_id: esc.servicioId,
      },
    ]);

    const auditoria = await t.db.query(`SELECT actor_usuario, payload_nuevo FROM auditoria_eventos WHERE accion = 'EMITIR_CERTIFICADO' AND entidad_id = $1`, [res.body.id]);
    expect(auditoria.rows).toEqual([{
      actor_usuario: 'SUP.CERT',
      payload_nuevo: expect.objectContaining({ fechaEmision: sumarDias(fecha, 2), vigenteHasta: sumarDias(fecha, 45) }),
    }]);
  });

  it('el detalle del informe y del certificado se enlazan; el certificado aparece en el listado por tipo', async () => {
    const { informeId } = await informeAprobado();
    const antes = await http.get(`/documentos/${informeId}`, supervisor);
    expect(antes.body.certificado).toEqual({
      requerido: true, emitible: true, motivoNoEmitible: null, emitido: null,
      sugerencia: { fechaEmision: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), vigenteHasta: expect.any(String) },
    });
    const { fechaEmision, vigenteHasta } = antes.body.certificado.sugerencia;
    expect(vigenteHasta).toBe(sumarDias(fechaEmision, 30));

    const { body: cert } = await emitir(informeId);

    const informe = await http.get(`/documentos/${informeId}`, supervisor);
    expect(informe.body.certificado).toMatchObject({ requerido: true, emitible: false, emitido: { id: cert.id, codigo: cert.codigo, estado: 'APROBADO', vigenteHasta: cert.vigenteHasta } });
    const detalle = await http.get(`/documentos/${cert.id}`, supervisor);
    expect(detalle.body).toMatchObject({ tipo: 'CERTIFICADO', estado: 'APROBADO', certificado: null });
    expect(detalle.body.datosCertificado).toMatchObject({
      informeId,
      tiposServicio: ['DRT'],
      areaTratadaM2: 3500,
      vigenciaDias: 30,
      productos: [{ nombre: esc.insumoOriginal.nombreComercial, registroDigesa: esc.insumoOriginal.registroDigesa }],
    });
    expect(detalle.body.transiciones.map((x: { estadoNuevo: string }) => x.estadoNuevo)).toEqual(['BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'APROBADO']);

    const lista = await http.get('/documentos?tipo=CERTIFICADO', supervisor);
    expect(lista.status).toBe(200);
    expect(lista.body.map((d: { id: string }) => d.id)).toEqual([cert.id]);
  });

  it('un informe tiene un solo certificado: el segundo intento responde 409 y no gasta número', async () => {
    const { informeId } = await informeAprobado();
    expect((await emitir(informeId)).status).toBe(201);

    const otra = await emitir(informeId);
    expect(otra.status).toBe(409);
    expect(otra.body.message).toMatch(/ya tiene el certificado CERTIFICADO-001-/);

    const simultaneos = await Promise.all([emitir(informeId), emitir(informeId)]);
    expect(simultaneos.map((r) => r.status)).toEqual([409, 409]);
    const { rows } = await t.db.query(`SELECT count(*)::int AS n FROM documentos WHERE tipo = 'CERTIFICADO'`);
    expect(rows).toEqual([{ n: 1 }]);
  });

  it('dos emisiones simultáneas del mismo informe dejan un solo certificado', async () => {
    const { informeId } = await informeAprobado();
    const estados = (await Promise.all([emitir(informeId), emitir(informeId), emitir(informeId)])).map((r) => r.status).sort();
    expect(estados).toEqual([201, 409, 409]);
    const { rows } = await t.db.query('SELECT ultimo_numero FROM correlativos_globales');
    expect(rows).toEqual([{ ultimo_numero: 1 }]);
  });

  it('anula un certificado reabierto y admite una sola emisión nueva para el informe', async () => {
    const { informeId } = await informeAprobado();
    const { body: primero } = await emitir(informeId);
    const ruta = `/documentos/${primero.id}`;
    const motivo = 'El documento tiene datos incorrectos';
    const anular = (sesion = supervisor, texto?: string) => http.post(`${ruta}/transicion`, { nuevoEstado: 'ANULADO', motivo: texto }, sesion);
    expect((await anular(supervisor, motivo)).status).toBe(409);
    await t.db.query("UPDATE documentos SET pdf_estado = 'ERROR' WHERE id = $1", [primero.id]);
    const admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.CERT');
    expect((await http.post(`${ruta}/reabrir`, { motivoCatalogo: 'Error de digitación en campo', detalle: motivo }, admin)).status).toBe(201);
    expect((await anular(tecnico, motivo)).status).toBe(403);
    expect((await anular()).status).toBe(400);
    expect((await anular(supervisor, motivo)).status).toBe(201);

    const detalle = (await http.get(ruta, supervisor)).body;
    expect(detalle.estado).toBe('ANULADO');
    expect(detalle.transiciones.at(-1)).toMatchObject({ estadoAnterior: 'OBSERVADO', estadoNuevo: 'ANULADO', motivo });
    const auditoria = await t.db.query(
      "SELECT payload_anterior, payload_nuevo, detalles FROM auditoria_eventos WHERE entidad_id = $1 AND accion = 'TRANSICION'",
      [primero.id],
    );
    expect(auditoria.rows).toContainEqual({ payload_anterior: { estado: 'OBSERVADO' }, payload_nuevo: { estado: 'ANULADO' }, detalles: { motivo } });
    const emisiones = await Promise.all([emitir(informeId), emitir(informeId)]);
    expect(emisiones.map((r) => r.status).sort()).toEqual([201, 409]);
    const nuevo = emisiones.find((r) => r.status === 201)!.body;
    expect(nuevo).toMatchObject({ informeId, numeroCorrelativo: 2 });
    expect(nuevo.id).not.toBe(primero.id);
    expect((await http.get(`/documentos/${informeId}`, supervisor)).body.certificado.emitido.id).toBe(nuevo.id);
  });

  it('409 si el informe aún está en revisión o si su servicio no requiere certificado', async () => {
    const { informeId } = await informeDeInspeccion();
    const enRevision = await emitir(informeId);
    expect(enRevision.status).toBe(409);
    expect(enRevision.body.message).toMatch(/aún no está aprobado/);

    await t.db.query('UPDATE servicios_contratados SET requiere_certificado = false, vigencia_dias = NULL WHERE id = $1', [esc.servicioId]);
    const otro = await informeAprobado();
    const sinCertificado = await emitir(otro.informeId);
    expect(sinCertificado.status).toBe(409);
    expect(sinCertificado.body.message).toMatch(/no requiere certificado/);
    expect((await http.get(`/documentos/${otro.informeId}`, supervisor)).body.certificado).toMatchObject({ requerido: false, emitible: false });
    expect((await t.db.query(`SELECT count(*)::int AS n FROM documentos WHERE tipo = 'CERTIFICADO'`)).rows).toEqual([{ n: 0 }]);
  });

  it('404 si el informe no existe; 403 para el técnico', async () => {
    expect((await emitir('3f0f1c0e-5d7a-4a5e-9b6f-0d6a3c1d2e4f')).status).toBe(404);
    const { informeId } = await informeAprobado();
    expect((await emitir(informeId, tecnico)).status).toBe(403);
  });

  it('la base no admite cambiar ni borrar los datos congelados, ni un segundo certificado para el mismo informe', async () => {
    const { informeId } = await informeAprobado();
    const { body: cert } = await emitir(informeId);

    await expect(t.db.query(`UPDATE certificados_saneamiento SET vigencia_dias = 999 WHERE documento_id = $1`, [cert.id])).rejects.toThrow(/no se modifican/);
    await expect(t.db.query(`DELETE FROM certificados_saneamiento WHERE documento_id = $1`, [cert.id])).rejects.toThrow(/ni se borran/);
    await expect(
      t.db.query(
        `INSERT INTO certificados_saneamiento (documento_id, informe_id, inspeccion_id, servicio_id, fecha_servicio, vigencia_dias, vigente_hasta, datos)
         SELECT $1, informe_id, inspeccion_id, servicio_id, fecha_servicio, vigencia_dias, vigente_hasta, datos FROM certificados_saneamiento WHERE documento_id = $2`,
        [informeId, cert.id],
      ),
    ).rejects.toMatchObject({ code: '23505', constraint: 'uq_documentos_certificado_informe_no_anulado' });
  });

  it('los datos del PDF: el certificado lleva sus datos congelados y la resolución sanitaria; el informe, su certificado', async () => {
    const datos = t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS);
    const { informeId } = await informeAprobado();
    const { body: cert } = await emitir(informeId);

    const delCertificado = await datos.cargar(cert.id);
    expect(delCertificado?.certificado).toMatchObject({ informeId, vigenteHasta: cert.vigenteHasta });
    expect(delCertificado?.empresa.resolucionSanitaria).toBe('0023-2024-DESA/MINSA');
    expect(delCertificado?.sede?.nombre).toMatch(/^PLANTA_/);

    expect((await datos.cargar(informeId))?.certificadoAnexo).toEqual({ codigo: cert.codigo, vigenteHasta: cert.vigenteHasta, storageKey: null });
    await t.db.query(`UPDATE documentos SET pdf_estado = 'GENERADO', pdf_storage_key = 'documentos/x/cert.pdf', pdf_sha256 = $2 WHERE id = $1`, [
      cert.id,
      'a'.repeat(64),
    ]);
    expect((await datos.cargar(informeId))?.certificadoAnexo?.storageKey).toBe('documentos/x/cert.pdf');
  });

  it('la alerta de vencimiento del servicio enlaza al certificado emitido para la última inspección', async () => {
    const { informeId } = await informeAprobado();
    const { body: cert } = await emitir(informeId);

    const res = await http.get('/estadisticas/alertas', supervisor);
    const alerta = res.body.alertas.find((a: { categoria: string }) => a.categoria === 'CERTIFICADO_POR_VENCER');
    expect(alerta?.entidad).toMatchObject({ tipo: 'CLIENTE', servicioId: esc.servicioId, certificadoId: cert.id });
  });

  it('la alerta y el resumen del cliente usan el vencimiento ingresado en el certificado (Spec §4, §7.3)', async () => {
    const { informeId, inspeccionId } = await informeAprobado();
    const fecha = await fechaEjecucion(inspeccionId);
    const alertaDelServicio = async () =>
      (await http.get('/estadisticas/alertas', supervisor)).body.alertas.find((a: { categoria: string }) => a.categoria === 'CERTIFICADO_POR_VENCER');
    // Sin certificado: fecha del servicio + 30 días de vigencia.
    expect((await alertaDelServicio())?.fecha).toBe(sumarDias(fecha, 30));

    const { body: cert } = await emitir(informeId, supervisor, { fechaEmision: fecha, vigenteHasta: sumarDias(fecha, 200) });
    expect(await alertaDelServicio()).toBeUndefined();
    const resumen = await http.get(`/estadisticas/clientes/resumen?desde=${sumarDias(fecha, -10)}&hasta=${sumarDias(fecha, 10)}`, supervisor);
    expect(resumen.status).toBe(200);
    const cliente = resumen.body.clientes.find((c: { clienteId: string }) => c.clienteId === esc.clienteId);
    expect(cliente.proximoVencimiento).toBe(sumarDias(fecha, 200));
    expect(cert.vigenteHasta).toBe(sumarDias(fecha, 200));
  });
});
