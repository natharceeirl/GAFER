/**
 * documentos-seleccion-pdf.e2e-spec.ts
 * Spec §4, §6.1, §9: antes de aprobar, el Administrador o el Supervisor elige qué anexos de la biblioteca de cada
 * insumo se adjuntan y hasta 20 fotografías (y su orden) para el PDF del informe. Sin selección, el PDF lleva todos los
 * anexos y las primeras fotografías por orden de captura. Cada cambio queda en la auditoría inmutable y el PDF aprobado
 * aplica la selección. Contra la aplicación real y PostgreSQL; cola y almacenamiento en memoria.
 */
import { randomUUID } from 'crypto';
import { EdicionSeleccionPdfInformeSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { leerMigraciones } from '../../src/database/migrator';
import { GenerarPdfDocumentoUseCase } from '../../src/documentos/application/generar-pdf-documento.usecase';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../../src/documentos/domain/ports/documento.repository';
import { DatosInformePdf, DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';
import { TRANSACCION, TransaccionPort } from '../../src/documentos/domain/ports/transaccion.port';

/** JPEG mínimo distinto por foto: el PDF se compara por bytes. */
const jpeg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, n, 0xff, 0xd9]);

describe('Selección de anexos y fotografías del PDF del informe (Spec §4, §6.1, §9)', () => {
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
    // Insumo anterior a la regla de §7.4 (autorización DIGESA obligatoria): sin resolución en la biblioteca, así se
    // prueba que no se puede incluir en el PDF un anexo que el insumo no tiene.
    await t.db.query('UPDATE insumos SET resolucion_key = NULL WHERE id = $1', [esc.insumoId]);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.SEL' });
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.SEL');
    admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.SEL');
  });

  /** Inspección con `cantidad` fotos sincronizadas (con su archivo) y un insumo consumido, cerrada: queda en revisión. */
  async function informeConFotos(cantidad: number): Promise<{ documentoId: string; fotos: string[] }> {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    const inspeccionId = abierta.body.id as string;
    const fotos = Array.from({ length: cantidad }, (_, i) => {
      const fileId = randomUUID();
      const capturedAt = new Date(Date.UTC(2026, 10, 30, 14, i)).toISOString();
      const ruta = `inspections/INS_${esc.servicioId}/photos/PH_${fileId}.jpg`;
      return {
        fileId,
        clave: ruta.replace(`INS_${esc.servicioId}`, `INS_${inspeccionId}`),
        operacion: {
          operationId: randomUUID(), tipo: 'REGISTRO_ARCHIVO', agregadoId: inspeccionId, actorId: esc.tecnicoId, clienteTimestamp: capturedAt,
          payload: { fileId, fileType: 'PHOTO', localPathRelative: ruta, sha256: 'e'.repeat(64), sizeBytes: 100, mimeType: 'image/jpeg', pinned: false, capturedAt },
        },
      };
    });
    const sync = await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { operaciones: fotos.map((f) => f.operacion) }, tecnico);
    expect(sync.status).toBe(201);
    for (const [i, f] of fotos.entries()) await t.almacen.guardar(f.clave, jpeg(i));
    const cierre = await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {
      consumos: [{ insumoId: esc.insumoId, dosisAplicada: '5 ml/L', lote: 'L-1', cantidadUtilizada: 1.5, vencimiento: '2027-01-31', zonas: 'Almacén' }],
    }, tecnico);
    expect(cierre.status).toBe(201);
    const { rows: [doc] } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    const { rows } = await t.db.query(
      `SELECT id FROM inspecciones_evidencias WHERE inspeccion_id = $1 AND tipo = 'PHOTO' ORDER BY capturada_en, id`, [inspeccionId]);
    return { documentoId: doc.id, fotos: rows.map((r) => r.id as string) };
  }

  const aprobar = (id: string) => http.post(`/documentos/${id}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor);

  it('la migración 029 es idempotente', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('029_seleccion_pdf_informe.up.sql');
    for (let vuelta = 0; vuelta < 2; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
  });

  it('la licencia sanitaria se guarda en su propia columna, no como clave reservada del JSONB de anexos', async () => {
    const { documentoId } = await informeConFotos(1);
    const ruta = `/documentos/${documentoId}/seleccion-pdf`;
    const guardada = await http.put(ruta, { version: 0, incluirLicenciaSanitaria: false }, supervisor);
    expect(guardada.status).toBe(200);
    expect(guardada.body.incluirLicenciaSanitaria).toBe(false);

    const { rows: [fila] } = await t.db.query(
      'SELECT incluir_licencia_sanitaria, anexos_excluidos FROM documentos_seleccion_pdf WHERE documento_id = $1', [documentoId]);
    expect(fila).toEqual({ incluir_licencia_sanitaria: false, anexos_excluidos: {} });

    expect((await http.put(ruta, { version: 1, incluirLicenciaSanitaria: true }, supervisor)).body.incluirLicenciaSanitaria).toBe(true);
    const { rows: [otra] } = await t.db.query(
      'SELECT incluir_licencia_sanitaria FROM documentos_seleccion_pdf WHERE documento_id = $1', [documentoId]);
    expect(otra.incluir_licencia_sanitaria).toBe(true);
  });

  it('la migración 041 pasa la clave antigua a la columna (también en informes aprobados) y sigue leyéndola', async () => {
    const { documentoId } = await informeConFotos(1);
    // Fila guardada antes de la 041: la licencia excluida solo como clave reservada del JSONB.
    await t.db.query(
      `INSERT INTO documentos_seleccion_pdf (documento_id, anexos_excluidos, version, actualizado_por_usuario)
       VALUES ($1, '{"incluirLicenciaSanitaria": false}'::jsonb, 1, 'SUP.SEL')`, [documentoId]);
    // Mientras no se migre, la clave antigua se sigue leyendo.
    const leida = EdicionSeleccionPdfInformeSchema.parse((await http.get(`/documentos/${documentoId}/seleccion-pdf`, supervisor)).body);
    expect(leida.incluirLicenciaSanitaria).toBe(false);
    expect((await aprobar(documentoId)).status).toBe(201);

    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('041_seleccion_pdf_licencia_columna.up.sql');
    for (let vuelta = 0; vuelta < 2; vuelta++) for (const m of migraciones) await t.db.query(m.sql);

    const { rows: [fila] } = await t.db.query(
      'SELECT incluir_licencia_sanitaria FROM documentos_seleccion_pdf WHERE documento_id = $1', [documentoId]);
    expect(fila.incluir_licencia_sanitaria).toBe(false);
    // El informe aprobado sigue protegido.
    await expect(t.db.query('UPDATE documentos_seleccion_pdf SET incluir_licencia_sanitaria = TRUE WHERE documento_id = $1', [documentoId]))
      .rejects.toThrow(/no se puede cambiar/);
  });

  it('sin selección, el PDF aprobado lleva todos los anexos y las primeras 20 fotografías por orden de captura', async () => {
    const { documentoId, fotos } = await informeConFotos(22);
    const leida = EdicionSeleccionPdfInformeSchema.parse((await http.get(`/documentos/${documentoId}/seleccion-pdf`, supervisor)).body);
    expect(leida.anexos).toEqual([expect.objectContaining({
      insumoId: esc.insumoId, disponibles: ['FICHA_TECNICA', 'HOJA_MSDS'], incluidos: ['FICHA_TECNICA', 'HOJA_MSDS'],
    })]);
    expect(leida.fotos).toMatchObject({ maximo: 20, personalizada: false, fotosSeleccionadas: fotos.slice(0, 20) });
    expect(leida.fotos.disponibles).toHaveLength(22);

    expect((await aprobar(documentoId)).status).toBe(201);
    await generar.ejecutar(documentoId);
    const [pdf] = impresos;
    expect(pdf.fotos.map((f) => f.imagen)).toEqual(Array.from({ length: 20 }, (_, i) => jpeg(i)));
    expect(pdf).toMatchObject({ origenFotos: 'CAPTURA', fotosRegistradas: 22 });
    expect(pdf.anexos.insumos).toEqual([expect.not.objectContaining({ excluidos: expect.anything() })]);
  });

  it('el Supervisor elige anexos y fotografías; la auditoría lo guarda y el PDF aprobado lo aplica', async () => {
    const { documentoId, fotos } = await informeConFotos(3);
    const ruta = `/documentos/${documentoId}/seleccion-pdf`;

    expect((await http.get(ruta, tecnico)).status).toBe(403);
    expect((await http.put(ruta, { version: 0, fotosSeleccionadas: [] }, tecnico)).status).toBe(403);
    expect((await api(t.baseUrl, null).put(ruta, { version: 0 })).status).toBe(401);
    expect((await http.put(ruta, { version: 0, fotosSeleccionadas: Array.from({ length: 21 }, () => randomUUID()) }, supervisor)).status).toBe(400);
    expect((await http.put(ruta, { version: 0, fotosSeleccionadas: [randomUUID()] }, supervisor)).status).toBe(400);
    expect((await http.put(ruta, { version: 0, anexos: [{ insumoId: esc.insumoId, incluidos: ['RESOLUCION'] }] }, supervisor)).status).toBe(400);

    const guardada = await http.put(ruta, {
      version: 0,
      anexos: [{ insumoId: esc.insumoId, incluidos: ['HOJA_MSDS'] }],
      fotosSeleccionadas: [fotos[2], fotos[0]],
    }, supervisor);
    expect(guardada.status).toBe(200);
    expect(guardada.body).toMatchObject({ version: 1, fotos: { personalizada: true, fotosSeleccionadas: [fotos[2], fotos[0]] } });
    expect(guardada.body.anexos[0].incluidos).toEqual(['HOJA_MSDS']);

    // Otra persona con la versión vieja no pisa la selección.
    expect((await http.put(ruta, { version: 0, fotosSeleccionadas: [fotos[1]] }, admin)).status).toBe(409);

    const { rows: eventos } = await t.db.query(
      `SELECT id, actor_usuario, actor_rol, payload_anterior, payload_nuevo, detalles FROM auditoria_eventos
        WHERE accion = 'SELECCIONAR_CONTENIDO_PDF' AND entidad_id = $1 ORDER BY created_at, id`, [documentoId]);
    expect(eventos).toHaveLength(2);
    // Los eventos de un mismo guardado comparten la hora de la transacción: se identifican por campo.
    const porCampo = Object.fromEntries(eventos.map((e) => [e.payload_nuevo.campo, e]));
    expect(porCampo.anexos).toMatchObject({
      actor_usuario: 'SUP.SEL', actor_rol: 'SUPERVISOR',
      payload_anterior: { campo: 'anexos', valor: { insumoId: esc.insumoId, incluidos: ['FICHA_TECNICA', 'HOJA_MSDS'] } },
      payload_nuevo: { campo: 'anexos', valor: { insumoId: esc.insumoId, incluidos: ['HOJA_MSDS'] } },
      detalles: { version: 1, estadoDocumento: 'ENVIADO_A_REVISION', autorizadoPor: null },
    });
    expect(porCampo.fotosSeleccionadas.payload_nuevo).toEqual({
      campo: 'fotosSeleccionadas', valor: [{ id: fotos[2], etiqueta: 'Foto 3' }, { id: fotos[0], etiqueta: 'Foto 1' }],
    });
    await expect(t.db.query('UPDATE auditoria_eventos SET actor_usuario = $1 WHERE id = $2', ['OTRO', eventos[0].id])).rejects.toThrow(/no se modifican/);

    const historial = EdicionSeleccionPdfInformeSchema.parse((await http.get(ruta, admin)).body).cambios;
    expect(historial.map((c) => c.campo).sort()).toEqual(['anexos', 'fotosSeleccionadas']);

    expect((await aprobar(documentoId)).status).toBe(201);
    await generar.ejecutar(documentoId);
    const [pdf] = impresos;
    expect(pdf.fotos.map((f) => f.imagen)).toEqual([jpeg(2), jpeg(0)]);
    expect(pdf).toMatchObject({ origenFotos: 'SELECCION', fotosRegistradas: 3 });
    expect(pdf.anexos.insumos[0]).toMatchObject({
      claves: { FICHA_TECNICA: 'insumos/fichas/cipermetrina-25.pdf', HOJA_MSDS: 'insumos/msds/cipermetrina-25.pdf' },
      excluidos: ['FICHA_TECNICA'],
    });

    // Aprobado: no se cambia (también en la base); se modifica reabriéndolo.
    expect((await http.put(ruta, { version: 1, fotosSeleccionadas: null }, admin)).status).toBe(409);
    expect((await http.get(ruta, admin)).body).toMatchObject({ editable: false, motivoNoEditable: expect.stringContaining('reabrirlo') });
    await expect(t.db.query('UPDATE documentos_seleccion_pdf SET version = 9 WHERE documento_id = $1', [documentoId]))
      .rejects.toThrow(/no se puede cambiar/);

    expect((await http.post(`/documentos/${documentoId}/reabrir`, { motivoCatalogo: 'Solicitud del cliente', detalle: 'Cambiar el orden de las fotos' }, admin)).status).toBe(201);
    const reabierta = await http.put(ruta, { version: 1, fotosSeleccionadas: null }, supervisor);
    expect(reabierta.status).toBe(200);
    expect(reabierta.body.fotos).toMatchObject({ personalizada: false, fotosSeleccionadas: fotos });
    const { rows: [ultimo] } = await t.db.query(
      `SELECT detalles FROM auditoria_eventos WHERE accion = 'SELECCIONAR_CONTENIDO_PDF' AND entidad_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
      [documentoId]);
    expect(ultimo.detalles).toMatchObject({ estadoDocumento: 'OBSERVADO', autorizadoPor: { usuario: 'ADM.SEL', rol: 'ADMINISTRADOR' } });
  });
});
