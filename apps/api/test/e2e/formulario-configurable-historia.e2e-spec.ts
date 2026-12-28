/**
 * formulario-configurable-historia.e2e-spec.ts
 * Spec §13 — criterio de aceptación (condición de pago): GAFER modifica un texto del catálogo y verifica que los
 * documentos anteriores a ese cambio mantienen el texto original. Cubre los catálogos del formulario de campo, la
 * etiqueta de un código fijo (tipo de cebo) y un campo personalizado (§4.5), en el contenido del informe y en los datos
 * del PDF.
 */
import { randomUUID } from 'crypto';
import { ContenidoInformeSchema, type CatalogoEtiquetas } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal, CLAVE_PRUEBA } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';

describe('Editar catálogos no cambia los documentos ya registrados (§13)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;
  let supervisor: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDb(t.db);
    t.cola.trabajos.length = 0;
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.HIS' });
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.HIS');
  });

  async function informeCerrado(campoId: string): Promise<string> {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    const inspeccionId = abierta.body.id as string;
    const personal = { nombre: 'María Paredes', cargo: 'Técnica', dni: '12345678', rol: 'OPERADOR_TECNICO' };
    const operacion = (tipo: string, payload: Record<string, unknown>) => ({
      operationId: randomUUID(),
      tipo,
      agregadoId: inspeccionId,
      actorId: esc.tecnicoId,
      clienteTimestamp: new Date().toISOString(),
      payload,
    });
    const sync = await http.post(
      `/operaciones/inspecciones/${inspeccionId}/sincronizar`,
      {
        operaciones: [
          operacion('REGISTRO_SERVICIO_CAMPO', {
            servicioId: esc.servicioId,
            estado: 'ENVIADO_A_REVISION',
            personalDetalle: [personal],
            metodos: ['Aspersión'],
            estadoGeneral: 'Bueno',
            nivelInfestacion: 'Bajo',
            tipoInfestacion: 'Roedores',
            hallazgos: ['Excretas frescas'],
            hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }],
            acciones: [],
            observaciones: [],
            recomendaciones: [],
            camposPersonalizados: [
              { campoId, bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', tipo: 'NUMERO', requerido: true, valor: 4 },
            ],
          }),
          operacion('REGISTRO_SERVICIO_DRT', { actividad: 'MONITOREO', tipoCebo: 'PELLETS', cebosInstalados: 4 }),
        ],
      },
      tecnico,
    );
    expect(sync.status).toBe(201);
    const cierre = await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { personalDetalle: [personal] }, tecnico);
    expect(cierre.status).toBe(201);
    const {
      rows: [doc],
    } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    return doc.id as string;
  }

  it('un documento cerrado conserva los textos originales tras editar catálogos, etiquetas y campos', async () => {
    const campo = await http.post('/mantenimiento/campos-personalizados', {
      tipoServicio: 'DRT',
      bloque: 'DIAGNOSTICO',
      etiqueta: 'Temperatura de cámara',
      tipo: 'NUMERO',
      requerido: true,
    });
    expect(campo.status).toBe(201);
    const documentoId = await informeCerrado(campo.body.id);

    const esperado = {
      metodos: ['Aspersión'],
      diagnostico: {
        estadoGeneral: 'Bueno',
        nivelInfestacion: 'Bajo',
        tipoInfestacion: 'Roedores',
        hallazgos: ['Excretas frescas'],
        hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }],
      },
      camposPersonalizados: [{ bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', valor: '4' }],
      drt: { tipoCebo: 'PELLETS', tipoCeboEtiqueta: 'Pellets' },
    };
    const antes = await http.get(`/documentos/${documentoId}/contenido`, supervisor);
    expect(antes.status).toBe(200);
    expect(ContenidoInformeSchema.safeParse(antes.body).success).toBe(true);
    expect(antes.body).toMatchObject(esperado);

    // GAFER edita los textos en Mantenimiento.
    expect((await http.put('/mantenimiento/catalogos-texto/metodos-aplicacion', { items: ['Aspersión dirigida', 'Nebulización'] })).status).toBe(200);
    expect((await http.put('/mantenimiento/catalogos-texto/estados-generales', { items: ['Óptimo', 'Regular', 'Deficiente'] })).status).toBe(200);
    expect((await http.put('/mantenimiento/catalogos-texto/tipos-infestacion', { items: ['Murinos'] })).status).toBe(200);
    const etiquetas = (await http.get('/mantenimiento/etiquetas-catalogo')).body as CatalogoEtiquetas[];
    const cebo = etiquetas.find((c) => c.id === 'tipos-cebo')!;
    const opciones = cebo.opciones.map((o) => (o.codigo === 'PELLETS' ? { ...o, etiqueta: 'Pellet granulado' } : o));
    expect((await http.put('/mantenimiento/etiquetas-catalogo/tipos-cebo', { opciones })).status).toBe(200);
    expect((await http.patch(`/mantenimiento/campos-personalizados/${campo.body.id}`, { etiqueta: 'Temperatura interior' })).status).toBe(200);

    // El documento anterior mantiene el texto original, en la revisión y en el PDF.
    const despues = await http.get(`/documentos/${documentoId}/contenido`, supervisor);
    expect(despues.body).toMatchObject(esperado);
    const pdf = await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(documentoId);
    expect(pdf?.registro).toMatchObject({
      metodos: ['Aspersión'],
      diagnostico: { estadoGeneral: 'Bueno', tipoInfestacion: 'Roedores' },
      camposPersonalizados: [{ etiqueta: 'Temperatura de cámara', valor: '4' }],
      controlRoedores: { tipoCebo: 'PELLETS', tipoCeboEtiqueta: 'Pellets' },
    });

    // Un documento cerrado después del cambio ya usa la etiqueta nueva del código fijo.
    const nuevo = await informeCerrado(campo.body.id);
    const contenidoNuevo = await http.get(`/documentos/${nuevo}/contenido`, supervisor);
    expect(contenidoNuevo.body.drt.tipoCeboEtiqueta).toBe('Pellet granulado');
  });

  it('el formulario de corrección ofrece las opciones vigentes y valida contra ellas', async () => {
    const campo = await http.post('/mantenimiento/campos-personalizados', {
      tipoServicio: null,
      bloque: 'CONFORMIDAD',
      etiqueta: 'Turno',
      tipo: 'TEXTO',
      requerido: false,
    });
    const documentoId = await informeCerrado(campo.body.id);
    await http.put('/mantenimiento/catalogos-texto/niveles-infestacion', { items: ['Nulo', 'Bajo', 'Moderado', 'Alto', 'Severo'] });

    const edicion = await http.get(`/documentos/${documentoId}/contenido/edicion`, supervisor);
    expect(edicion.status).toBe(200);
    expect(edicion.body.opciones.nivelesInfestacion).toContain('Severo');
    expect(edicion.body.valores.diagnostico).toMatchObject({ tipoInfestacion: 'Roedores' });

    const base = { estadoGeneral: 'Bueno', nivelInfestacion: 'Severo', hallazgos: ['Excretas frescas'], detalle: null };
    const valida = await http.put(
      `/documentos/${documentoId}/contenido`,
      { version: 0, claveConfirmacion: CLAVE_PRUEBA, cambios: { diagnostico: base } },
      supervisor,
    );
    expect(valida.status).toBe(200);
    // El tipo de infestación no enviado y la zona del hallazgo se conservan.
    const contenido = await http.get(`/documentos/${documentoId}/contenido`, supervisor);
    expect(contenido.body.diagnostico).toMatchObject({
      nivelInfestacion: 'Severo',
      tipoInfestacion: 'Roedores',
      hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }],
    });

    const invalida = await http.put(
      `/documentos/${documentoId}/contenido`,
      { version: 1, claveConfirmacion: CLAVE_PRUEBA, cambios: { diagnostico: { ...base, nivelInfestacion: 'Inventado' } } },
      supervisor,
    );
    expect(invalida.status).toBe(400);
  });
});
