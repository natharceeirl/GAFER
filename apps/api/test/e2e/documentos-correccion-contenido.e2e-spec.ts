/**
 * documentos-correccion-contenido.e2e-spec.ts
 * Spec §4, §8.3, §8.4: antes de aprobar, el Administrador o el Supervisor corrige el contenido del informe. Lo
 * registrado en campo y los catálogos no cambian; cada campo corregido queda en la auditoría inmutable; el PDF aprobado
 * imprime lo corregido. Contra la aplicación real y PostgreSQL; cola y almacenamiento en memoria.
 */
import { randomUUID } from 'crypto';
import { EdicionContenidoInformeSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal, CLAVE_PRUEBA } from '../support/auth';
import { leerSnapshotCrudo, resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { GenerarPdfDocumentoUseCase } from '../../src/documentos/application/generar-pdf-documento.usecase';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../../src/documentos/domain/ports/documento.repository';
import { DatosInformePdf, DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';
import { TRANSACCION, TransaccionPort } from '../../src/documentos/domain/ports/transaccion.port';

const MOTIVO = 'El cliente reporta un error en el lote aplicado';

describe('Corrección del contenido del informe antes de aprobar (Spec §4)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;
  let supervisor: Record<string, string>;
  let admin: Record<string, string>;
  let impresos: DatosInformePdf[];
  let generar: GenerarPdfDocumentoUseCase;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
    generar = new GenerarPdfDocumentoUseCase(
      t.app.get<DocumentoRepository>(DOCUMENTO_REPOSITORY),
      t.app.get<TransaccionPort>(TRANSACCION),
      t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS),
      { renderizar: async (datos) => { impresos.push(datos); return Buffer.from(`%PDF-1.4\n% ${impresos.length}\n`); } },
      t.almacen,
    );
  });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    t.almacen.vaciar();
    t.cola.trabajos.length = 0;
    impresos = [];
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.COR' });
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.COR');
    admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.COR');
  });

  /** Inspección con formulario de campo sincronizado y cerrada: su informe queda en revisión. */
  async function informeEnRevision(): Promise<{ documentoId: string; inspeccionId: string }> {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    const inspeccionId = abierta.body.id as string;
    const personal = { nombre: 'María Paredes', cargo: 'Técnica', dni: '12345678', rol: 'OPERADOR_TECNICO' };
    const sync = await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, {
      operaciones: [{
        operationId: randomUUID(), tipo: 'REGISTRO_SERVICIO_CAMPO', agregadoId: inspeccionId, actorId: esc.tecnicoId,
        clienteTimestamp: new Date().toISOString(),
        payload: {
          servicioId: esc.servicioId, estado: 'ENVIADO_A_REVISION', areas: 'Almacén', personalDetalle: [personal],
          metodos: ['Aspersión'], temperatura: '22', estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo',
          hallazgos: ['Excretas frescas'], observaciones: ['Acceso restringido a zona'], recomendaciones: [],
        },
      }],
    }, tecnico);
    expect(sync.status).toBe(201);
    const cierre = await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {
      consumos: [{ insumoId: esc.insumoId, dosisAplicada: '5 ml/L', lote: 'L-1', cantidadUtilizada: 1.5, vencimiento: '2027-01-31', zonas: 'Almacén' }],
      equiposIds: [esc.equipoId],
      personalDetalle: [personal],
    }, tecnico);
    expect(cierre.status).toBe(201);
    const { rows: [doc] } = await t.db.query('SELECT id, estado FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    expect(doc.estado).toBe('ENVIADO_A_REVISION');
    return { documentoId: doc.id, inspeccionId };
  }

  const insumoCorregido = (insumoId: string, lote = 'L-2') => ({
    insumoId, lote, vencimiento: '2027-06-30', cantidad: 2, concentracion: '25% p/v', dosis: '5 ml/L', zonas: 'Almacén y patio',
  });

  it('el Supervisor corrige, la auditoría guarda cada campo y el PDF aprobado imprime lo corregido', async () => {
    const { documentoId, inspeccionId } = await informeEnRevision();
    const ruta = `/documentos/${documentoId}/contenido`;
    const snapshotAntes = await leerSnapshotCrudo(t.db, inspeccionId);
    const { rows: [insumoAntes] } = await t.db.query('SELECT * FROM insumos WHERE id = $1', [esc.insumoId]);

    expect((await http.get(`${ruta}/edicion`, tecnico)).status).toBe(403);
    expect((await http.put(ruta, { version: 0, cambios: { areas: 'Cocina' } }, tecnico)).status).toBe(403);
    expect((await api(t.baseUrl, null).put(ruta, { version: 0, cambios: {} })).status).toBe(401);

    const leida = await http.get(`${ruta}/edicion`, supervisor);
    expect(leida.status).toBe(200);
    const edicion = EdicionContenidoInformeSchema.parse(leida.body);
    expect(edicion).toMatchObject({ version: 0, editable: true, motivoNoEditable: null, correcciones: [] });
    expect(edicion.valores.insumos[0]).toMatchObject({ insumoId: esc.insumoId, lote: 'L-1', cantidad: 1.5 });
    expect(edicion.valores.personal).toEqual([{ personalId: null, nombre: 'María Paredes', cargo: 'Técnica' }]);
    expect(leida.text).not.toContain('12345678');

    const invalida = await http.put(ruta, {
      version: 0,
      claveConfirmacion: CLAVE_PRUEBA,
      cambios: { condicionesAmbientales: { temperatura: '99', humedad: null, viento: null } },
    }, supervisor);
    expect(invalida.status).toBe(400);
    expect(JSON.stringify(invalida.body.message)).toContain('temperatura');

    const guardada = await http.put(ruta, {
      version: 0,
      claveConfirmacion: CLAVE_PRUEBA,
      cambios: {
        insumos: [insumoCorregido(esc.insumoId)],
        diagnostico: { estadoGeneral: 'Regular', nivelInfestacion: 'Moderado', hallazgos: ['Excretas frescas'], detalle: 'Nidos bajo estantes' },
        observaciones: ['Humedad elevada en el almacén'],
      },
    }, supervisor);
    expect(guardada.status).toBe(200);
    expect(guardada.body).toMatchObject({ version: 1, editable: true });

    // Otra persona con la versión vieja no pisa la corrección.
    const vieja = await http.put(ruta, { version: 0, cambios: { observaciones: ['Otra'] } }, admin);
    expect(vieja.status).toBe(409);

    // La revisión muestra lo corregido; lo registrado en campo y el catálogo no cambian.
    const contenido = await http.get(ruta, supervisor);
    expect(contenido.body.insumos[0]).toMatchObject({ lote: 'L-2', vencimiento: '2027-06-30', cantidad: 2, zonas: 'Almacén y patio' });
    expect(contenido.body.diagnostico).toMatchObject({ estadoGeneral: 'Regular', nivelInfestacion: 'Moderado', detalle: 'Nidos bajo estantes' });
    expect(contenido.body.observaciones).toEqual(['Humedad elevada en el almacén']);
    expect(await leerSnapshotCrudo(t.db, inspeccionId)).toBe(snapshotAntes);
    const { rows: [insumoDespues] } = await t.db.query('SELECT * FROM insumos WHERE id = $1', [esc.insumoId]);
    expect(insumoDespues).toEqual(insumoAntes);

    const { rows: eventos } = await t.db.query(
      `SELECT id, actor_usuario, actor_rol, payload_anterior, payload_nuevo, detalles FROM auditoria_eventos
        WHERE accion = 'CORREGIR_CONTENIDO' AND entidad_id = $1 ORDER BY created_at, id`, [documentoId]);
    const porCampo = Object.fromEntries(eventos.map((e) => [e.payload_nuevo.campo, e]));
    expect(Object.keys(porCampo).sort()).toEqual([
      'diagnostico.detalle', 'diagnostico.estadoGeneral', 'diagnostico.nivelInfestacion',
      'insumos[0].cantidad', 'insumos[0].lote', 'insumos[0].vencimiento', 'insumos[0].zonas', 'observaciones',
    ]);
    expect(porCampo['insumos[0].lote']).toMatchObject({
      actor_usuario: 'SUP.COR', actor_rol: 'SUPERVISOR',
      payload_anterior: { campo: 'insumos[0].lote', valor: 'L-1' },
      payload_nuevo: { campo: 'insumos[0].lote', valor: 'L-2' },
      detalles: { valorOriginal: 'L-1', version: 1, estadoDocumento: 'ENVIADO_A_REVISION', autorizadoPor: null },
    });
    await expect(t.db.query('UPDATE auditoria_eventos SET actor_usuario = $1 WHERE id = $2', ['OTRO', eventos[0].id])).rejects.toThrow(/no se modifican/);

    const historial = EdicionContenidoInformeSchema.parse((await http.get(`${ruta}/edicion`, admin)).body).correcciones;
    expect(historial).toHaveLength(8);
    expect(historial).toContainEqual(expect.objectContaining({ campo: 'insumos[0].lote', anterior: 'L-1', nuevo: 'L-2', actorUsuario: 'SUP.COR' }));

    // Aprobado: el PDF lleva lo corregido y el contenido queda bloqueado (también en la base).
    expect((await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor)).status).toBe(201);
    await generar.ejecutar(documentoId);
    const [pdf] = impresos;
    expect(pdf.insumos[0]).toMatchObject({ lote: 'L-2', vencimiento: '2027-06-30', cantidad: '2 L', zonas: 'Almacén y patio' });
    expect(pdf.registro?.diagnostico).toMatchObject({ estadoGeneral: 'Regular', detalle: 'Nidos bajo estantes' });
    expect(pdf.observaciones.observaciones).toEqual(['Humedad elevada en el almacén']);
    expect(pdf.registro?.metodos).toEqual(['Aspersión']);

    const aprobado = await http.put(ruta, { version: 1, cambios: { areas: 'Cocina' } }, admin);
    expect(aprobado.status).toBe(409);
    expect((await http.get(`${ruta}/edicion`, admin)).body).toMatchObject({ editable: false, motivoNoEditable: expect.stringContaining('reabrirlo') });
    await expect(t.db.query(`UPDATE documentos_contenido_corregido SET version = 9 WHERE documento_id = $1`, [documentoId]))
      .rejects.toThrow(/no se puede corregir/);
  });

  it('rechaza con 403 la corrección del Supervisor sin la contraseña correcta', async () => {
    const { documentoId } = await informeEnRevision();
    const ruta = `/documentos/${documentoId}/contenido`;
    const solicitud = { version: 0, cambios: { areas: 'Cocina' } };

    const sinClave = await http.put(ruta, solicitud, supervisor);
    expect(sinClave.status).toBe(403);
    expect(sinClave.body.message).toContain('Confirme su contraseña de Supervisor');

    const claveIncorrecta = await http.put(ruta, { ...solicitud, claveConfirmacion: 'incorrecta' }, supervisor);
    expect(claveIncorrecta.status).toBe(403);
    expect(claveIncorrecta.body.message).toContain('contraseña de Supervisor es incorrecta');

    const edicion = EdicionContenidoInformeSchema.parse((await http.get(`${ruta}/edicion`, supervisor)).body);
    expect(edicion).toMatchObject({ version: 0, correcciones: [] });
  });

  it('5 confirmaciones incorrectas del Supervisor bloquean 15 minutos (429), auditan cada fallo y no bloquean su inicio de sesión', async () => {
    const { documentoId } = await informeEnRevision();
    const ruta = `/documentos/${documentoId}/contenido`;
    const incorrecta = { version: 0, cambios: { areas: 'Cocina' }, claveConfirmacion: 'incorrecta' };

    for (let intento = 1; intento <= 4; intento++) expect((await http.put(ruta, incorrecta, supervisor)).status).toBe(403);
    const bloqueada = await http.put(ruta, incorrecta, supervisor);
    expect(bloqueada.status).toBe(429);
    expect(bloqueada.body.message).toContain('Vuelva a intentar en 15 minutos');
    // Bloqueado, ni la contraseña correcta guarda.
    expect((await http.put(ruta, { ...incorrecta, claveConfirmacion: CLAVE_PRUEBA }, supervisor)).status).toBe(429);
    expect(EdicionContenidoInformeSchema.parse((await http.get(`${ruta}/edicion`, supervisor)).body).version).toBe(0);

    const { rows } = await t.db.query(
      `SELECT accion, actor_usuario, actor_rol FROM auditoria_eventos
        WHERE entidad_id = $1 AND accion IN ('CONFIRMAR_CLAVE_FALLIDA', 'BLOQUEAR_CONFIRMACION_CLAVE') ORDER BY created_at, id`,
      [documentoId],
    );
    expect(rows.map((r) => r.accion)).toEqual([...Array(5).fill('CONFIRMAR_CLAVE_FALLIDA'), 'BLOQUEAR_CONFIRMACION_CLAVE']);
    expect(rows[0]).toMatchObject({ actor_usuario: 'SUP.COR', actor_rol: 'SUPERVISOR' });

    // Contador propio: el inicio de sesión del Supervisor sigue disponible.
    const login = await api(t.baseUrl, null).post('/auth/login', { usuario: 'SUP.COR', clave: CLAVE_PRUEBA, cliente: 'web' });
    expect(login.status).toBe(200);

    // Vencido el bloqueo, la contraseña correcta guarda.
    await t.db.query(`UPDATE auth_intentos_login SET bloqueado_hasta = NOW() - INTERVAL '1 second'`);
    expect((await http.put(ruta, { ...incorrecta, claveConfirmacion: CLAVE_PRUEBA }, supervisor)).status).toBe(200);
  });

  it('los intentos incorrectos simultáneos no evitan el límite: solo se verifican 5', async () => {
    const { documentoId } = await informeEnRevision();
    const ruta = `/documentos/${documentoId}/contenido`;
    const incorrecta = { version: 0, cambios: { areas: 'Cocina' }, claveConfirmacion: 'incorrecta' };

    const respuestas = await Promise.all(Array.from({ length: 15 }, () => http.put(ruta, incorrecta, supervisor)));
    const estados = respuestas.map((r) => r.status);
    expect(estados.filter((s) => s === 403)).toHaveLength(4);
    expect(estados.filter((s) => s === 429)).toHaveLength(11);
    const { rows } = await t.db.query(
      `SELECT accion, count(*)::int AS n FROM auditoria_eventos
        WHERE entidad_id = $1 AND accion IN ('CONFIRMAR_CLAVE_FALLIDA', 'BLOQUEAR_CONFIRMACION_CLAVE') GROUP BY accion ORDER BY accion`,
      [documentoId],
    );
    expect(rows).toEqual([{ accion: 'BLOQUEAR_CONFIRMACION_CLAVE', n: 1 }, { accion: 'CONFIRMAR_CLAVE_FALLIDA', n: 5 }]);
    expect((await http.put(ruta, { ...incorrecta, claveConfirmacion: CLAVE_PRUEBA }, supervisor)).status).toBe(429);
  });

  it('tras reabrir el informe aprobado, la corrección registra al Administrador que la autorizó', async () => {
    const { documentoId } = await informeEnRevision();
    const ruta = `/documentos/${documentoId}/contenido`;
    expect((await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor)).status).toBe(201);
    await generar.ejecutar(documentoId);
    expect((await http.post(`/documentos/${documentoId}/reabrir`, { motivoCatalogo: 'Solicitud del cliente', detalle: MOTIVO }, admin)).status).toBe(201);

    const res = await http.put(ruta, {
      version: 0, claveConfirmacion: CLAVE_PRUEBA, cambios: { insumos: [insumoCorregido(esc.insumoId, 'L-7')] },
    }, supervisor);
    expect(res.status).toBe(200);
    const { rows } = await t.db.query(
      `SELECT detalles FROM auditoria_eventos WHERE accion = 'CORREGIR_CONTENIDO' AND entidad_id = $1`, [documentoId]);
    expect(rows.length).toBeGreaterThan(0);
    for (const { detalles } of rows) {
      expect(detalles).toMatchObject({ estadoDocumento: 'OBSERVADO', autorizadoPor: { usuario: 'ADM.COR', rol: 'ADMINISTRADOR', motivo: `Solicitud del cliente — ${MOTIVO}` } });
    }
    const edicion = EdicionContenidoInformeSchema.parse((await http.get(`${ruta}/edicion`, supervisor)).body);
    expect(edicion.correcciones[0].autorizadoPor).toEqual({ usuario: 'ADM.COR', rol: 'ADMINISTRADOR' });
  });

  it('solo admite insumos autorizados del servicio y personal activo, y congela lo elegido', async () => {
    const { documentoId } = await informeEnRevision();
    const ruta = `/documentos/${documentoId}/contenido`;
    const otro = await http.post('/mantenimiento/insumos', {
      nombreComercial: 'Deltametrina 5 SC', principioActivo: 'Deltametrina', registroDigesa: 'RD-0001-2025/DIGESA',
      concentracion: '5% p/v', presentacion: 'LIQUIDO', unidadMedida: 'L', dosisEstandar: '10 ml/L',
      fichaTecnicaKey: 'insumos/fichas/deltametrina.pdf', hojaMsdsKey: 'insumos/msds/deltametrina.pdf', resolucionKey: 'insumos/resoluciones/deltametrina.pdf',
    });
    expect(otro.status).toBe(201);
    const noAutorizado = await http.put(ruta, {
      version: 0, claveConfirmacion: CLAVE_PRUEBA, cambios: { insumos: [insumoCorregido(otro.body.id)] },
    }, supervisor);
    expect(noAutorizado.status).toBe(400);

    await t.db.query('UPDATE servicios_contratados SET insumos_autorizados = $1::jsonb WHERE id = $2', [JSON.stringify([otro.body.id]), esc.servicioId]);
    const edicion = EdicionContenidoInformeSchema.parse((await http.get(`${ruta}/edicion`, supervisor)).body);
    expect(edicion.opciones.insumos).toEqual([{ id: otro.body.id, nombre: 'Deltametrina 5 SC', unidad: 'L', concentracion: '5% p/v' }]);
    expect(edicion.opciones.personal.map((p) => p.nombre)).toContain('Juan Perez Gomez');

    const res = await http.put(ruta, {
      version: 0,
      claveConfirmacion: CLAVE_PRUEBA,
      cambios: {
        insumos: [insumoCorregido(esc.insumoId), insumoCorregido(otro.body.id, 'D-1')],
        personal: [{ actual: 0 }, { personalId: esc.tecnicoId }],
      },
    }, supervisor);
    expect(res.status).toBe(200);
    expect(res.body.valores.insumos[1]).toMatchObject({ nombre: 'Deltametrina 5 SC', lote: 'D-1', unidad: 'L' });
    expect(res.body.valores.personal).toEqual([
      { personalId: null, nombre: 'María Paredes', cargo: 'Técnica' },
      { personalId: esc.tecnicoId, nombre: 'Juan Perez Gomez', cargo: 'TECNICO_OPERADOR' },
    ]);
    // Cambiar el catálogo después no cambia lo congelado en la corrección (Spec §7.7).
    await t.db.query(`UPDATE insumos SET nombre_comercial = 'Renombrado' WHERE id = $1`, [otro.body.id]);
    const contenido = await http.get(ruta, supervisor);
    expect(contenido.body.insumos[1]).toMatchObject({ nombre: 'Deltametrina 5 SC', registroDigesa: 'RD-0001-2025/DIGESA' });
  });
});
