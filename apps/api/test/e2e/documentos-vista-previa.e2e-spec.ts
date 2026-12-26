/**
 * documentos-vista-previa.e2e-spec.ts
 * Spec §8.3: vista previa (borrador) del PDF de un Reporte de Inspección de Roedores en revisión, contra la aplicación
 * real y PostgreSQL. La cola y el almacenamiento van en memoria; el cargador de datos es el mismo del PDF final y el
 * dibujo se simula (el real vive en apps/worker).
 *
 * Historial de versiones
 *   v1.0  2026-12-25  ihuayhuam  Creación del archivo.
 */
import { randomUUID } from 'crypto';
import { MENSAJE_VISTA_PREVIA_SIN_RESPUESTA, TIEMPO_MAXIMO_VISTA_PREVIA_MS } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { GenerarVistaPreviaUseCase } from '../../src/documentos/application/generar-vista-previa.usecase';
import { GenerarPdfDocumentoUseCase } from '../../src/documentos/application/generar-pdf-documento.usecase';
import { TRANSACCION, TransaccionPort } from '../../src/documentos/domain/ports/transaccion.port';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../../src/documentos/domain/ports/documento.repository';
import { DatosInformePdf, DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';
import { claveVistaPrevia } from '../../src/documentos/domain/vista-previa';

const MOTIVO_OBSERVACION = 'Falta revisar la estación del almacén';
const REAPERTURA = { motivoCatalogo: 'Solicitud del cliente', detalle: 'El cliente pidió corregir la fecha de la visita' };

describe('Vista previa (borrador) del PDF de un reporte en revisión (spec §8.3)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let supervisor: Record<string, string>;
  let admin: Record<string, string>;
  let generar: GenerarVistaPreviaUseCase;
  let generarFinal: GenerarPdfDocumentoUseCase;
  const dibujados: DatosInformePdf[] = [];

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
    // Hace lo que el worker: mismo cargador de datos del PDF final, dibujo simulado.
    generar = new GenerarVistaPreviaUseCase(
      t.app.get<DocumentoRepository>(DOCUMENTO_REPOSITORY),
      t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS),
      {
        renderizar: async (d) => {
          dibujados.push(d);
          return Buffer.from(`%PDF-1.4\n% BORRADOR ${d.documento.codigo}\n`);
        },
      },
      t.almacenVistaPrevia,
    );
    generarFinal = new GenerarPdfDocumentoUseCase(
      t.app.get<DocumentoRepository>(DOCUMENTO_REPOSITORY),
      t.app.get<TransaccionPort>(TRANSACCION),
      t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS),
      { renderizar: async (d) => Buffer.from(`%PDF-1.4\n% FINAL ${d.documento.codigo}\n`) },
      t.almacen,
    );
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.VP');
    admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.VP');
    t.cola.trabajos.length = 0;
    t.colaVistaPrevia.vaciar();
    t.almacenVistaPrevia.vaciar();
    t.almacen.vaciar();
    dibujados.length = 0;
  });

  afterAll(async () => {
    await t.close();
  });

  /** Reporte de roedores recién creado desde el mapa murino: nace en revisión, sin número. */
  async function reporteEnRevision(): Promise<string> {
    const plano = await http.post(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, {
      nombre: `Planta ${randomUUID().slice(0, 8)}`,
      puntos: [{ x: 0, y: 0 }, { x: 320, y: 0 }, { x: 320, y: 256 }, { x: 0, y: 256 }],
      cerrado: true,
    });
    expect(plano.status).toBe(201);
    const { rows } = await t.db.query(
      `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora) VALUES ($1, $2, $3, '2026-12-20', '08:00') RETURNING id`,
      [esc.clienteId, esc.proyectoId, esc.servicioId],
    );
    const visitaId = rows[0].id as string;
    const estacion = { estacionId: randomUUID(), numero: 1, tipoEstacion: 'CEBO_RATICIDA', posicion: { x: 64, y: 64 }, instalada: true, reubicada: false, inspeccion: null };
    expect((await http.put(`/mapa-murino/planos/${plano.body.id}/visitas/${visitaId}`, { estaciones: [estacion] }, autorizacion('SUPERVISOR'))).status).toBe(200);
    const res = await http.post('/documentos/reportes-roedores', { proyectoId: esc.proyectoId, visitaId }, supervisor);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ estado: 'ENVIADO_A_REVISION', codigo: null });
    return res.body.id as string;
  }

  async function informeEnRevision(): Promise<string> {
    const res = await http.post('/documentos', { clienteId: esc.clienteId, tipo: 'INFORME', proyectoId: esc.proyectoId }, supervisor);
    expect(res.status).toBe(201);
    for (const estado of ['CERRADO', 'ENVIADO_A_REVISION']) {
      expect((await http.post(`/documentos/${res.body.id}/transicion`, { nuevoEstado: estado }, supervisor)).status).toBe(201);
    }
    return res.body.id as string;
  }

  /** Todo lo que distingue al documento: estado, número, PDF final, versiones e historial. */
  async function fotoDelDocumento(id: string) {
    const fila = await t.db.query(
      `SELECT estado, numero_correlativo, codigo, pdf_estado, pdf_storage_key, pdf_sha256, pdf_version, pdf_intentos, pdf_error, pdf_generado_at
         FROM documentos WHERE id = $1`,
      [id],
    );
    const transiciones = await t.db.query(`SELECT count(*)::int AS n FROM documentos_transiciones WHERE documento_id = $1`, [id]);
    const versiones = await t.db.query(`SELECT count(*)::int AS n FROM documentos_versiones_pdf WHERE documento_id = $1`, [id]);
    return { ...fila.rows[0], transiciones: transiciones.rows[0].n, versiones: versiones.rows[0].n };
  }

  const pedir = (id: string, quien = supervisor) => http.post(`/documentos/${id}/vista-previa`, {}, quien);
  const estado = (id: string, solicitudId: string, quien = supervisor) => http.get(`/documentos/${id}/vista-previa/${solicitudId}`, quien);
  const archivo = (id: string, solicitudId: string, quien: Record<string, string> = supervisor) =>
    fetch(`${t.baseUrl}/api/documentos/${id}/vista-previa/${solicitudId}/pdf`, { headers: quien });

  /** Lo que hace el worker con el trabajo encolado, y la cola lo marca terminado. */
  async function dibujar(solicitudId: string): Promise<void> {
    const trabajo = t.colaVistaPrevia.trabajos.find((x) => x.solicitudId === solicitudId);
    if (!trabajo) throw new Error(`no se encoló ${solicitudId}`);
    await generar.ejecutar(trabajo);
    t.colaVistaPrevia.terminar(solicitudId, 'LISTA');
  }

  it('el Administrador y el Supervisor la piden y la ven, sin que cambie nada del documento ni de su PDF final', async () => {
    const id = await reporteEnRevision();
    const antes = await fotoDelDocumento(id);

    const pedido = await pedir(id);
    expect(pedido.status).toBe(202);
    expect(pedido.body).toEqual({ solicitudId: expect.any(String), estado: 'PENDIENTE', error: null });
    const { solicitudId } = pedido.body;
    expect((await pedir(id, admin)).status).toBe(202);
    expect((await estado(id, solicitudId)).body.estado).toBe('PENDIENTE');

    // El Administrador pidió otra después: la última es la que vale. Se dibuja la del Supervisor de nuevo.
    const ultima = await pedir(id);
    await dibujar(ultima.body.solicitudId);
    expect((await estado(id, ultima.body.solicitudId)).body).toEqual({ solicitudId: ultima.body.solicitudId, estado: 'LISTA', error: null });

    // Mismo cargador del PDF final: sin número aún y sin aprobación.
    expect(dibujados[0].documento).toMatchObject({ id, tipo: 'REPORTE', codigo: 'Sin número (se asigna al aprobar)', estado: 'ENVIADO_A_REVISION' });
    expect(dibujados[0].aprobacion).toBeNull();
    expect(dibujados[0].reporteRoedores).toBeTruthy();

    const res = await archivo(id, ultima.body.solicitudId);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toBe('inline; filename="BORRADOR-REPORTE-sin-numero.pdf"');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(Buffer.from(await res.arrayBuffer()).toString()).toContain('BORRADOR Sin número');

    // Nada del documento cambió: ni estado, ni número, ni PDF final, ni huella, ni versión, ni historial.
    expect(await fotoDelDocumento(id)).toEqual(antes);
    expect(antes).toMatchObject({ estado: 'ENVIADO_A_REVISION', numero_correlativo: null, codigo: null, pdf_estado: null, pdf_storage_key: null, pdf_sha256: null, versiones: 0 });
    expect(t.cola.trabajos).toHaveLength(0);
    // Las rutas del PDF final nunca entregan el borrador.
    expect((await http.get(`/documentos/${id}/pdf`, supervisor)).status).toBe(409);
    expect((await http.post(`/documentos/${id}/pdf`, {}, supervisor)).status).not.toBe(202);
    expect(t.cola.trabajos).toHaveLength(0);
    expect(await fotoDelDocumento(id)).toEqual(antes);
  });

  it('el Técnico no la pide ni la ve (403)', async () => {
    const id = await reporteEnRevision();
    const { body } = await pedir(id);
    const tecnico = autorizacion('TECNICO_OPERADOR');
    expect((await pedir(id, tecnico)).status).toBe(403);
    expect((await estado(id, body.solicitudId, tecnico)).status).toBe(403);
    expect((await archivo(id, body.solicitudId, tecnico)).status).toBe(403);
    expect(t.colaVistaPrevia.trabajos).toHaveLength(1);
  });

  it('un informe no la lleva: su contenido se revisa en pantalla (409)', async () => {
    const id = await informeEnRevision();
    const res = await pedir(id);
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('solo está disponible para el Reporte de Inspección de Roedores');
    expect(t.colaVistaPrevia.trabajos).toHaveLength(0);
  });

  it('aprobado ya no se pide ni se entrega (409) y sus borradores se borran', async () => {
    const id = await reporteEnRevision();
    const { body } = await pedir(id);
    await dibujar(body.solicitudId);
    expect(t.almacenVistaPrevia.claves()).toEqual([claveVistaPrevia(id, body.solicitudId)]);

    expect((await http.post(`/documentos/${id}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor)).status).toBe(201);

    expect(t.almacenVistaPrevia.claves()).toEqual([]);
    expect((await archivo(id, body.solicitudId)).status).toBe(409);
    const res = await pedir(id);
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('Aprobado');
  });

  it('un reporte reabierto no muestra a quien lo aprobó antes: queda pendiente de aprobación', async () => {
    const id = await reporteEnRevision();
    expect((await http.post(`/documentos/${id}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor)).status).toBe(201);
    await generarFinal.ejecutar(id);
    expect((await http.post(`/documentos/${id}/reabrir`, REAPERTURA, admin)).status).toBe(201);
    // El cargador del PDF final sí encuentra la aprobación anterior en el historial.
    const final = await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(id);
    expect(final?.aprobacion?.usuario).toBe('SUP.VP');

    const { body } = await pedir(id);
    await dibujar(body.solicitudId);

    expect(dibujados[0].documento.estado).toBe('OBSERVADO');
    expect(dibujados[0].aprobacion).toBeNull();
  });

  it('con el worker caído no queda PENDIENTE para siempre: a los 2 minutos informa el error', async () => {
    const id = await reporteEnRevision();
    const { body } = await pedir(id);
    t.colaVistaPrevia.envejecer(body.solicitudId, TIEMPO_MAXIMO_VISTA_PREVIA_MS - 5_000);
    expect((await estado(id, body.solicitudId)).body.estado).toBe('PENDIENTE');
    t.colaVistaPrevia.envejecer(body.solicitudId, 10_000);
    expect((await estado(id, body.solicitudId)).body).toEqual({ solicitudId: body.solicitudId, estado: 'ERROR', error: MENSAJE_VISTA_PREVIA_SIN_RESPUESTA });
  });

  it('un borrador pedido antes de que el documento cambiara no se vuelve a entregar (409)', async () => {
    const id = await reporteEnRevision();
    const { body } = await pedir(id);
    await dibujar(body.solicitudId);
    expect((await archivo(id, body.solicitudId)).status).toBe(200);

    expect((await http.post(`/documentos/${id}/transicion`, { nuevoEstado: 'OBSERVADO', motivo: MOTIVO_OBSERVACION }, supervisor)).status).toBe(201);
    // Aunque el archivo siguiera guardado, ya no es el documento actual.
    await t.almacenVistaPrevia.guardar(claveVistaPrevia(id, body.solicitudId), Buffer.from('%PDF-viejo'));

    const res = await archivo(id, body.solicitudId);
    expect(res.status).toBe(409);
    expect((await res.json()).message).toContain('cambió desde que pidió la vista previa');
    expect((await estado(id, body.solicitudId)).status).toBe(409);
    // Observado sigue admitiendo una vista previa nueva.
    expect((await pedir(id)).status).toBe(202);
  });

  it('pedir otra borra la anterior del mismo documento; una solicitud de otro documento no se entrega (404)', async () => {
    const a = await reporteEnRevision();
    const b = await reporteEnRevision();
    const primera = (await pedir(a)).body.solicitudId;
    await dibujar(primera);
    const deB = (await pedir(b)).body.solicitudId;
    await dibujar(deB);

    const segunda = (await pedir(a)).body.solicitudId;

    expect(t.almacenVistaPrevia.claves().sort()).toEqual([claveVistaPrevia(b, deB)].sort());
    expect((await archivo(a, primera)).status).toBe(404);
    expect((await estado(b, segunda)).status).toBe(404);
    expect((await archivo(b, primera)).status).toBe(404);
  });
});
