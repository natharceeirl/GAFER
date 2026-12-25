/**
 * documento-desde-inspeccion.e2e-spec.ts
 * El cierre de una inspección emite su INFORME, vinculado a ella y en la cola de revisión del Supervisor; el PDF de
 * ese documento carga la firma del cliente y las fotos sincronizadas. También el vínculo explícito al crear un
 * documento desde la web. Contra la aplicación real y PostgreSQL; el almacenamiento va en memoria (t.almacen).
 */
import { randomUUID } from 'crypto';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal, crearUsuarioConClave } from '../support/auth';
import { resetDb, sembrarInspeccionCerrada } from '../support/db';
import { leerMigraciones } from '../../src/database/migrator';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY44YAAAAASUVORK5CYII=', 'base64');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);

describe('Documento desde la inspección (cierre → informe en la cola de revisión)', () => {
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
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.CIERRE' });
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.DOCINSP');
  });

  afterAll(async () => {
    await t.close();
  });

  async function abrirInspeccion(): Promise<string> {
    const res = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  const cerrar = (inspeccionId: string) => http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {}, tecnico);

  async function documentosDe(inspeccionId: string) {
    const { rows } = await t.db.query('SELECT id, tipo, estado, cliente_id, proyecto_id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    return rows;
  }

  function registroArchivo(inspeccionId: string, tipo: 'PHOTO' | 'SIGNATURE', capturedAt: string) {
    const fileId = randomUUID();
    const ruta =
      tipo === 'PHOTO'
        ? `inspections/INS_${esc.servicioId}/photos/PH_${fileId}.jpg`
        : `inspections/INS_${esc.servicioId}/signatures/SIG_${fileId}.png`;
    return {
      clave: ruta.replace(`INS_${esc.servicioId}`, `INS_${inspeccionId}`),
      operacion: {
        operationId: randomUUID(),
        tipo: 'REGISTRO_ARCHIVO',
        agregadoId: inspeccionId,
        actorId: esc.tecnicoId,
        clienteTimestamp: capturedAt,
        payload: {
          fileId,
          fileType: tipo,
          localPathRelative: ruta,
          sha256: 'c'.repeat(64),
          sizeBytes: 100,
          mimeType: tipo === 'PHOTO' ? 'image/jpeg' : 'image/png',
          pinned: tipo === 'SIGNATURE',
          capturedAt,
        },
      },
    };
  }

  it('la migración 012 es idempotente', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('012_documento_inspeccion_unico.up.sql');
    for (let vuelta = 0; vuelta < 3; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
  });

  it('la base no admite dos documentos para la misma inspección', async () => {
    const insp = await abrirInspeccion();
    expect((await cerrar(insp)).status).toBe(201);
    const [doc] = await documentosDe(insp);
    await expect(
      t.db.query(
        `INSERT INTO documentos (cliente_id, inspeccion_id, tipo, codigo, numero_correlativo) VALUES ($1, $2, 'REPORTE', 'REPORTE-DUP-001-2026', 1)`,
        [doc.cliente_id, insp],
      ),
    ).rejects.toMatchObject({ code: '23505', constraint: 'uq_documentos_inspeccion' });
  });

  it('cerrar la inspección deja exactamente un INFORME vinculado en la cola de revisión, a nombre del técnico', async () => {
    const insp = await abrirInspeccion();

    expect((await cerrar(insp)).status).toBe(201);

    const docs = await documentosDe(insp);
    expect(docs).toEqual([
      { id: expect.any(String), tipo: 'INFORME', estado: 'ENVIADO_A_REVISION', cliente_id: esc.clienteId, proyecto_id: esc.proyectoId },
    ]);
    const cola = await http.get('/documentos?estado=ENVIADO_A_REVISION', supervisor);
    expect(cola.status).toBe(200);
    expect(cola.body).toEqual([expect.objectContaining({ id: docs[0].id, tipo: 'INFORME', inspeccionId: insp, clienteId: esc.clienteId })]);
    const detalle = await http.get(`/documentos/${docs[0].id}`, supervisor);
    // Spec §2: el informe entra a revisión sin número; lo recibe al aprobarse.
    expect(detalle.body).toMatchObject({ codigo: null, numeroCorrelativo: null });
    expect(detalle.body.transiciones.map((x: { estadoNuevo: string; actorUsuario: string }) => [x.estadoNuevo, x.actorUsuario])).toEqual([
      ['BORRADOR', 'TEC.CIERRE'],
      ['CERRADO', 'TEC.CIERRE'],
      ['ENVIADO_A_REVISION', 'TEC.CIERRE'],
    ]);
  });

  describe('quién puede cerrar (el cierre emite el informe)', () => {
    const numerosConsumidos = async () =>
      (await t.db.query('SELECT ultimo_numero FROM correlativos WHERE cliente_id = $1', [esc.clienteId])).rows;

    it('un técnico que no participa en la inspección recibe 403: no se cierra, no hay documento ni número', async () => {
      const insp = await abrirInspeccion();
      const otro = await crearUsuarioConClave(t.db, 'TECNICO_OPERADOR');
      const otroTecnico = autorizacion('TECNICO_OPERADOR', { id: otro.id, usuario: otro.usuario });

      const res = await http.post(`/operaciones/inspecciones/${insp}/cerrar`, {}, otroTecnico);

      expect(res.status).toBe(403);
      expect((await t.db.query('SELECT estado FROM inspecciones WHERE id = $1', [insp])).rows).toEqual([{ estado: 'BORRADOR' }]);
      expect(await documentosDe(insp)).toEqual([]);
      expect(await numerosConsumidos()).toEqual([]);
    });

    it('el técnico participante no puede cerrar con un personal que lo deja fuera (400, sin documento ni número)', async () => {
      const insp = await abrirInspeccion();
      const otro = await crearUsuarioConClave(t.db, 'TECNICO_OPERADOR');

      const res = await http.post(`/operaciones/inspecciones/${insp}/cerrar`, { personalIds: [otro.id] }, tecnico);

      expect(res.status).toBe(400);
      expect(await documentosDe(insp)).toEqual([]);
      expect(await numerosConsumidos()).toEqual([]);
    });

    it('el técnico participante cierra con un personal que lo incluye y sigue como participante', async () => {
      const insp = await abrirInspeccion();
      const otro = await crearUsuarioConClave(t.db, 'TECNICO_OPERADOR');

      const res = await http.post(`/operaciones/inspecciones/${insp}/cerrar`, { personalIds: [otro.id, esc.tecnicoId] }, tecnico);

      expect(res.status).toBe(201);
      expect(res.body.tecnicosParticipantes.map((p: { id: string }) => p.id)).toEqual([otro.id, esc.tecnicoId]);
      expect(await documentosDe(insp)).toHaveLength(1);
    });

    it('el supervisor cierra una inspección en la que no participa: 201 y un INFORME', async () => {
      const insp = await abrirInspeccion();

      const res = await http.post(`/operaciones/inspecciones/${insp}/cerrar`, {}, supervisor);

      expect(res.status).toBe(201);
      expect(await documentosDe(insp)).toEqual([expect.objectContaining({ tipo: 'INFORME', estado: 'ENVIADO_A_REVISION' })]);
    });
  });

  it('cerrar dos veces (reintento) responde 409 y sigue habiendo un solo documento, sin gastar números', async () => {
    const insp = await abrirInspeccion();
    expect((await cerrar(insp)).status).toBe(201);

    expect((await cerrar(insp)).status).toBe(409);

    expect(await documentosDe(insp)).toHaveLength(1);
    // Emitir el informe no consume número: se asigna al aprobarlo (spec §2).
    const { rows } = await t.db.query('SELECT ultimo_numero FROM correlativos WHERE cliente_id = $1 AND tipo = $2', [esc.clienteId, 'INFORME']);
    expect(rows).toEqual([]);
  });

  it('dos cierres simultáneos dejan una sola inspección cerrada con un solo documento', async () => {
    const insp = await abrirInspeccion();

    const estados = (await Promise.all([cerrar(insp), cerrar(insp), cerrar(insp)])).map((r) => r.status).sort();

    expect(estados).toEqual([201, 409, 409]);
    expect(await documentosDe(insp)).toHaveLength(1);
    // Emitir el informe no consume número: se asigna al aprobarlo (spec §2).
    const { rows } = await t.db.query('SELECT ultimo_numero FROM correlativos WHERE cliente_id = $1 AND tipo = $2', [esc.clienteId, 'INFORME']);
    expect(rows).toEqual([]);
  });

  it('si el informe no se puede emitir, la inspección no queda cerrada', async () => {
    const insp = await abrirInspeccion();
    // Un trigger temporal hace fallar el guardado del documento (simula una falla de la base a mitad del cierre).
    await t.db.query(`CREATE OR REPLACE FUNCTION fn_prueba_falla_documento() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'falla simulada'; END; $$ LANGUAGE plpgsql`);
    await t.db.query('CREATE TRIGGER tg_prueba_falla_documento BEFORE INSERT ON documentos FOR EACH ROW EXECUTE FUNCTION fn_prueba_falla_documento()');
    try {
      expect((await cerrar(insp)).status).toBe(500);
    } finally {
      await t.db.query('DROP TRIGGER IF EXISTS tg_prueba_falla_documento ON documentos');
      await t.db.query('DROP FUNCTION IF EXISTS fn_prueba_falla_documento()');
    }

    const { rows } = await t.db.query('SELECT estado FROM inspecciones WHERE id = $1', [insp]);
    expect(rows).toEqual([{ estado: 'BORRADOR' }]);
    expect((await t.db.query('SELECT 1 FROM correlativos WHERE cliente_id = $1', [esc.clienteId])).rows).toEqual([]);

    // El reintento funciona: el informe queda en revisión (sin número hasta aprobarlo).
    expect((await cerrar(insp)).status).toBe(201);
    const [doc] = await documentosDe(insp);
    expect((await http.get(`/documentos/${doc.id}`, supervisor)).body).toMatchObject({ estado: 'ENVIADO_A_REVISION', numeroCorrelativo: null });
  });

  it('los datos del PDF del informe emitido traen la firma del cliente y las fotos sincronizadas', async () => {
    const insp = await abrirInspeccion();
    const foto = registroArchivo(insp, 'PHOTO', '2026-11-30T14:05:00.000Z');
    const firma = registroArchivo(insp, 'SIGNATURE', '2026-11-30T14:10:00.000Z');
    const sync = await http.post(`/operaciones/inspecciones/${insp}/sincronizar`, { inspeccionId: insp, operaciones: [foto.operacion, firma.operacion] }, tecnico);
    expect(sync.status).toBe(201);
    await t.almacen.guardar(foto.clave, JPEG);
    await t.almacen.guardar(firma.clave, PNG);
    expect((await cerrar(insp)).status).toBe(201);
    const [doc] = await documentosDe(insp);

    const cargados = await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(doc.id);

    expect(cargados!.firmaCliente?.equals(PNG)).toBe(true);
    expect(cargados!.fotos.map((f) => f.imagen.equals(JPEG))).toEqual([true]);
  });

  it('los datos del PDF usan lo congelado al cierre y lo registrado en campo, no el catálogo actual (GAF-107, GAF-108)', async () => {
    // El insumo también lo autoriza un segundo servicio del proyecto: antes salía repetido en la tabla.
    await http.patch(`/mantenimiento/servicios-contratados/${esc.servicioId}`, { insumosAutorizados: [esc.insumoId], equiposAutorizados: [esc.equipoId] });
    const otroServicio = await http.post('/mantenimiento/servicios-contratados', {
      proyectoId: esc.proyectoId,
      tipoServicio: 'DSF',
      frecuencia: 'MENSUAL',
      areaTotalM2: 100,
      areaTratarM2: 80,
      requiereCertificado: false,
      vigenciaDias: 30,
    });
    expect(otroServicio.status).toBe(201);
    expect((await http.patch(`/mantenimiento/servicios-contratados/${otroServicio.body.id}`, { insumosAutorizados: [esc.insumoId] })).status).toBe(200);

    const insp = await abrirInspeccion();
    const cierre = await http.post(
      `/operaciones/inspecciones/${insp}/cerrar`,
      {
        consumos: [
          { insumoId: esc.insumoId, dosisAplicada: '5 ml/L', lote: 'L-DEMO-2026', cantidadUtilizada: 2.5, vencimiento: '2027-04-30', unidad: 'L', zonas: 'Almacén y perímetro' },
        ],
        equiposIds: [esc.equipoId],
        personalIds: [esc.tecnicoId],
      },
      tecnico,
    );
    expect(cierre.status).toBe(201);
    const [doc] = await documentosDe(insp);

    // Renombrar el insumo y el equipo después del cierre no cambia el informe.
    expect((await http.patch(`/mantenimiento/insumos/${esc.insumoId}`, { nombreComercial: 'Nombre cambiado después del cierre' })).status).toBe(200);
    expect((await http.patch(`/mantenimiento/equipos/${esc.equipoId}`, { nombre: 'Equipo renombrado' })).status).toBe(200);

    const d = (await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(doc.id))!;

    expect(d.insumos).toEqual([
      expect.objectContaining({
        producto: esc.insumoOriginal.nombreComercial,
        registroDigesa: esc.insumoOriginal.registroDigesa,
        lote: 'L-DEMO-2026',
        vencimiento: '2027-04-30',
        cantidad: '2.5 L',
        zonas: 'Almacén y perímetro',
      }),
    ]);
    expect(d.servicios).toHaveLength(1);
    expect(d.servicios[0].equipos).toEqual([expect.stringContaining('Nebulizadora')]);
    // El PDF lleva el DNI congelado del personal (requisito 17).
    expect(d.personal).toEqual([{ nombre: 'Juan Perez Gomez', cargo: 'TECNICO_OPERADOR', dni: '45890012' }]);
  });

  describe('anexos de los insumos consumidos (GAF-50)', () => {
    async function segundoInsumo(): Promise<string> {
      const res = await http.post('/mantenimiento/insumos', {
        nombreComercial: 'Producto Anexos Demo',
        principioActivo: 'Activo demo',
        registroDigesa: 'RD-DEMO-ANEXOS',
        concentracion: '10%',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        dosisEstandar: '1 ml/L',
        fichaTecnicaKey: 'insumos/ficha-tecnica/demo-b.pdf',
        hojaMsdsKey: 'insumos/hoja-msds/demo-b.pdf',
        resolucionKey: 'insumos/resolucion/demo-b.pdf',
      });
      expect(res.status).toBe(201);
      return res.body.id as string;
    }

    it('lleva cada insumo consumido una sola vez, con las claves congeladas al cierre', async () => {
      const otroId = await segundoInsumo();
      const insp = await abrirInspeccion();
      const consumo = (insumoId: string, lote: string) => ({ insumoId, dosisAplicada: '1 ml/L', lote, cantidadUtilizada: 1 });
      const cierre = await http.post(
        `/operaciones/inspecciones/${insp}/cerrar`,
        { consumos: [consumo(esc.insumoId, 'L-1'), consumo(otroId, 'L-2'), consumo(esc.insumoId, 'L-3')] },
        tecnico,
      );
      expect(cierre.status).toBe(201);
      const [doc] = await documentosDe(insp);

      // Reemplazar el archivo en el catálogo después del cierre no cambia los anexos de este informe.
      expect((await http.patch(`/mantenimiento/insumos/${esc.insumoId}`, { fichaTecnicaKey: 'insumos/ficha-tecnica/reemplazo.pdf' })).status).toBe(200);

      const d = (await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(doc.id))!;
      expect(d.anexos).toEqual({
        conInspeccion: true,
        resolucionSanitariaKey: null,
        insumos: [
          {
            producto: esc.insumoOriginal.nombreComercial,
            registroDigesa: esc.insumoOriginal.registroDigesa,
            claves: { FICHA_TECNICA: 'insumos/fichas/cipermetrina-25.pdf', HOJA_MSDS: 'insumos/msds/cipermetrina-25.pdf', RESOLUCION: 'insumos/resolucion/cipermetrina-25.pdf' },
          },
          {
            producto: 'Producto Anexos Demo',
            registroDigesa: 'RD-DEMO-ANEXOS',
            claves: { FICHA_TECNICA: 'insumos/ficha-tecnica/demo-b.pdf', HOJA_MSDS: 'insumos/hoja-msds/demo-b.pdf', RESOLUCION: 'insumos/resolucion/demo-b.pdf' },
          },
        ],
      });
    });

    it('una inspección cerrada antes de congelar las claves toma las del catálogo actual', async () => {
      const id = randomUUID();
      await sembrarInspeccionCerrada(t.db, {
        id,
        servicioId: esc.servicioId,
        codigo: `GAFER-2026-ANEXO-${id.slice(0, 4)}`,
        snapshot: { insumos: [{ insumoId: esc.insumoId, nombreHistorico: 'Nombre al cierre', registroDigesa: 'RD-AL-CIERRE' }] },
      });
      const doc = await http.post('/documentos', { clienteId: esc.clienteId, tipo: 'INFORME', inspeccionId: id }, supervisor);
      expect(doc.status).toBe(201);

      const d = (await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(doc.body.id))!;
      expect(d.anexos.insumos).toEqual([
        {
          producto: 'Nombre al cierre',
          registroDigesa: 'RD-AL-CIERRE',
          claves: { FICHA_TECNICA: 'insumos/fichas/cipermetrina-25.pdf', HOJA_MSDS: 'insumos/msds/cipermetrina-25.pdf', RESOLUCION: 'insumos/resolucion/cipermetrina-25.pdf' },
        },
      ]);
    });

    it('un documento sin inspección no adjunta anexos de insumos', async () => {
      const doc = await http.post('/documentos', { clienteId: esc.clienteId, tipo: 'INFORME', proyectoId: esc.proyectoId }, supervisor);
      expect(doc.status).toBe(201);
      const d = (await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(doc.body.id))!;
      expect(d.anexos).toEqual({ conInspeccion: false, resolucionSanitariaKey: null, insumos: [] });
    });
  });

  describe('observaciones y recomendaciones registradas (GAF-109)', () => {
    const registroServicio = (inspeccionId: string, tipo: 'REGISTRO_SERVICIO_CAMPO' | 'REGISTRO_SERVICIO_DRT', payload: Record<string, unknown>, cuando: string) => ({
      operationId: randomUUID(),
      tipo,
      agregadoId: inspeccionId,
      actorId: esc.tecnicoId,
      clienteTimestamp: cuando,
      payload,
    });

    async function datosDelInforme(inspeccionId: string) {
      expect((await cerrar(inspeccionId)).status).toBe(201);
      const [doc] = await documentosDe(inspeccionId);
      return (await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(doc.id))!;
    }

    it('formulario de campo: el PDF conserva el texto registrado aunque el catálogo se edite después', async () => {
      const agregado = await http.post('/mantenimiento/catalogos-texto/observaciones/items', { item: 'Observación de catálogo (demo)' }, supervisor);
      expect([200, 201]).toContain(agregado.status);
      const catalogo = await http.get('/mantenimiento/catalogos-texto/observaciones', supervisor);
      expect(catalogo.body.items).toContain('Observación de catálogo (demo)');

      const insp = await abrirInspeccion();
      const sync = await http.post(
        `/operaciones/inspecciones/${insp}/sincronizar`,
        {
          inspeccionId: insp,
          operaciones: [
            registroServicio(
              insp,
              'REGISTRO_SERVICIO_CAMPO',
              {
                observaciones: ['Observación de catálogo (demo)'],
                observacionesLibre: 'Nota libre del técnico',
                recomendaciones: ['Recomendación demo'],
                metodos: ['Aspersión'],
                temperatura: '22',
                humedad: '58',
                viento: 'Calmo',
                estadoGeneral: 'Bueno',
                nivelInfestacion: 'Bajo',
                hallazgos: ['Hallazgo demo'],
                acciones: ['Acción correctiva demo'],
                firmanteNombre: 'Responsable demo',
                firmanteCargo: 'Jefe demo',
                responsableNoDisponible: false,
              },
              '2026-11-30T15:00:00.000Z',
            ),
          ],
        },
        tecnico,
      );
      expect(sync.status).toBe(201);

      const editado = await http.put('/mantenimiento/catalogos-texto/observaciones', {
        items: (catalogo.body.items as string[]).map((i) => (i === 'Observación de catálogo (demo)' ? 'Texto del catálogo editado' : i)),
      }, supervisor);
      expect(editado.status).toBe(200);

      const d = await datosDelInforme(insp);

      expect(d.observaciones).toEqual({
        observaciones: ['Observación de catálogo (demo)', 'Nota libre del técnico'],
        recomendaciones: ['Recomendación demo'],
      });
      expect(d.registro).toMatchObject({
        origen: 'CAMPO',
        metodos: ['Aspersión'],
        condiciones: { temperatura: '22', humedad: '58', viento: 'Calmo' },
        diagnostico: { estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo', hallazgos: ['Hallazgo demo'] },
        acciones: ['Acción correctiva demo'],
        conformidad: { nombre: 'Responsable demo', cargo: 'Jefe demo', responsableNoDisponible: false },
      });
      expect(d.empresa.resolucionSanitaria).toEqual(expect.any(String));
    });

    it('acta DRT: usa el último registro sincronizado (observaciones del cliente y resultados/recomendaciones)', async () => {
      const insp = await abrirInspeccion();
      const sync = await http.post(
        `/operaciones/inspecciones/${insp}/sincronizar`,
        {
          inspeccionId: insp,
          operaciones: [
            registroServicio(insp, 'REGISTRO_SERVICIO_DRT', { observacionesCliente: 'Primera versión', resultadosRecomendaciones: 'Primera' }, '2026-11-30T15:00:00.000Z'),
            registroServicio(
              insp,
              'REGISTRO_SERVICIO_DRT',
              {
                observacionesCliente: 'Cliente conforme',
                resultadosRecomendaciones: 'Mantener orden en almacén',
                areaTratadaM2: 800,
                actividad: 'MONITOREO',
                cebosInstalados: 12,
                cebosConsumidos: 3,
                roedoresDetectados: ['R_RATTUS'],
                firmas: { responsableNoDisponible: true, motivoNoDisponible: 'Sin responsable en sede' },
              },
              '2026-11-30T16:00:00.000Z',
            ),
          ],
        },
        tecnico,
      );
      expect(sync.status).toBe(201);

      const d = await datosDelInforme(insp);

      expect(d.observaciones).toEqual({ observaciones: ['Cliente conforme'], recomendaciones: ['Mantener orden en almacén'] });
      expect(d.registro).toMatchObject({
        origen: 'DRT',
        areaTratadaM2: 800,
        controlRoedores: { actividad: 'MONITOREO', cebosInstalados: 12, cebosConsumidos: 3, especies: ['R_RATTUS'] },
        conformidad: { responsableNoDisponible: true, motivo: 'Sin responsable en sede' },
      });
    });

    it('acta DRT: un acta más antigua que llega después (reintento) no pisa a la más nueva del dispositivo', async () => {
      const insp = await abrirInspeccion();
      const enviar = (payload: Record<string, unknown>, cuando: string) =>
        http.post(`/operaciones/inspecciones/${insp}/sincronizar`, { inspeccionId: insp, operaciones: [registroServicio(insp, 'REGISTRO_SERVICIO_DRT', payload, cuando)] }, tecnico);
      expect((await enviar({ observacionesCliente: 'Versión nueva', resultadosRecomendaciones: 'Nueva' }, '2026-11-30T16:00:00.000Z')).status).toBe(201);
      expect((await enviar({ observacionesCliente: 'Versión vieja', resultadosRecomendaciones: 'Vieja' }, '2026-11-30T15:00:00.000Z')).status).toBe(201);

      const d = await datosDelInforme(insp);

      expect(d.observaciones).toEqual({ observaciones: ['Versión nueva'], recomendaciones: ['Nueva'] });
    });

    it('servicio DRT con formulario y acta: combina ambos, con observaciones del cliente, firmas internas y personal de campo (requisitos 15, 17, 18)', async () => {
      const firma =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const insp = await abrirInspeccion();
      const sync = await http.post(
        `/operaciones/inspecciones/${insp}/sincronizar`,
        {
          inspeccionId: insp,
          operaciones: [
            registroServicio(
              insp,
              'REGISTRO_SERVICIO_DRT',
              {
                observacionesCliente: 'Cliente conforme',
                areaTratadaM2: 300,
                actividad: 'MONITOREO',
                tipoCebo: 'BLOQUE_10G',
                lotes: [{ lote: 'L-1', vencimiento: '2027-05-01' }, { lote: 'L-2' }],
                capturasPorEspecie: [{ especie: 'MUS_MUSCULUS', cantidad: 2 }],
                firmas: { responsableNoDisponible: false, firmadoEn: '2026-11-30T15:10:00.000Z' },
              },
              '2026-11-30T15:00:00.000Z',
            ),
            registroServicio(
              insp,
              'REGISTRO_SERVICIO_CAMPO',
              {
                observaciones: ['Observación de catálogo'],
                recomendaciones: ['Recomendación demo'],
                metodos: ['Cebado'],
                firmanteNombre: 'Responsable demo',
                firmanteCargo: 'Jefe demo',
                responsableNoDisponible: false,
                observacionesCliente: 'Cliente conforme',
                areas: 'Almacén',
                firmaTecnico: firma,
                personalDetalle: [{ nombre: 'Técnico Demo', cargo: 'Técnico', dni: '12345678' }],
              },
              '2026-11-30T15:00:00.000Z',
            ),
          ],
        },
        tecnico,
      );
      expect(sync.status).toBe(201);
      const cierre = await http.post(
        `/operaciones/inspecciones/${insp}/cerrar`,
        { personalDetalle: [{ nombre: 'Técnico Demo', cargo: 'Técnico', dni: '12345678', rol: 'OPERADOR_TECNICO' }] },
        tecnico,
      );
      expect(cierre.status).toBe(201);
      // El técnico no ve el DNI en la respuesta del cierre.
      expect(cierre.body.snapshotCatalogos.personal).toEqual([expect.not.objectContaining({ dni: expect.anything() })]);
      const [doc] = await documentosDe(insp);
      const d = (await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(doc.id))!;

      expect(d.observaciones).toEqual({ observaciones: ['Observación de catálogo'], recomendaciones: ['Recomendación demo'], observacionesCliente: 'Cliente conforme' });
      expect(d.registro).toMatchObject({
        origen: 'CAMPO',
        metodos: ['Cebado'],
        areas: 'Almacén',
        areaTratadaM2: 300,
        controlRoedores: { actividad: 'MONITOREO', lotes: [{ lote: 'L-1', vencimiento: '2027-05-01' }, { lote: 'L-2', vencimiento: null }], capturas: [{ especie: 'MUS_MUSCULUS', cantidad: 2 }] },
        conformidad: { nombre: 'Responsable demo', firmadoEn: '2026-11-30T15:10:00.000Z' },
      });
      expect(d.firmasInternas?.tecnico).toMatchObject({ nombre: 'Técnico Demo', cargo: 'Técnico' });
      expect(d.firmasInternas?.tecnico?.firma).toBeInstanceOf(Buffer);
      expect(d.personal).toEqual([{ nombre: 'Técnico Demo', cargo: 'Técnico', dni: '12345678', rol: 'OPERADOR_TECNICO' }]);
    });

    it('sin registro sincronizado las listas llegan vacías (el PDF dice que no hay información)', async () => {
      const insp = await abrirInspeccion();
      const d = await datosDelInforme(insp);
      expect(d.observaciones).toEqual({ observaciones: [], recomendaciones: [] });
      expect(d.registro).toBeNull();
    });
  });

  it('cerrada sin personal explícito, el PDF lleva al técnico participante (GAF-108)', async () => {
    const insp = await abrirInspeccion();
    expect((await cerrar(insp)).status).toBe(201);
    const [doc] = await documentosDe(insp);

    const d = (await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(doc.id))!;

    expect(d.personal).toEqual([{ nombre: expect.any(String), cargo: 'TECNICO_OPERADOR' }]);
    expect(d.insumos).toEqual([]);
  });

  describe('vínculo explícito al crear el documento (POST /documentos con inspeccionId)', () => {
    async function inspeccionCerradaSinDocumento(): Promise<string> {
      const id = randomUUID();
      await sembrarInspeccionCerrada(t.db, { id, servicioId: esc.servicioId, codigo: `INSP-${id.slice(0, 8)}`, snapshot: {} });
      return id;
    }

    const crear = (cuerpo: Record<string, unknown>) => http.post('/documentos', { tipo: 'INFORME', ...cuerpo }, supervisor);

    it('vincula una inspección cerrada del mismo cliente y toma su proyecto', async () => {
      const insp = await inspeccionCerradaSinDocumento();

      const res = await crear({ clienteId: esc.clienteId, inspeccionId: insp });

      expect(res.status).toBe(201);
      expect(res.body.estado).toBe('BORRADOR');
      expect(await documentosDe(insp)).toEqual([
        { id: res.body.id, tipo: 'INFORME', estado: 'BORRADOR', cliente_id: esc.clienteId, proyecto_id: esc.proyectoId },
      ]);
      expect((await http.get(`/documentos/${res.body.id}`, supervisor)).body.inspeccionId).toBe(insp);
    });

    it('409 si la inspección ya tiene documento (p. ej. el emitido al cerrarla)', async () => {
      const insp = await abrirInspeccion();
      expect((await cerrar(insp)).status).toBe(201);

      const res = await crear({ clienteId: esc.clienteId, inspeccionId: insp });

      expect(res.status).toBe(409);
      // El informe emitido aún no tiene número: el mensaje no muestra «null».
      expect(res.body.message).toMatch(/ya tiene el documento sin número$/);
      expect(await documentosDe(insp)).toHaveLength(1);
    });

    it('dos vínculos simultáneos a la misma inspección: uno gana y el otro recibe 409', async () => {
      const insp = await inspeccionCerradaSinDocumento();

      const estados = (await Promise.all([1, 2, 3].map(() => crear({ clienteId: esc.clienteId, inspeccionId: insp })))).map((r) => r.status).sort();

      expect(estados).toEqual([201, 409, 409]);
      expect(await documentosDe(insp)).toHaveLength(1);
    });

    it('409 si la inspección sigue abierta', async () => {
      const insp = await abrirInspeccion();
      expect((await crear({ clienteId: esc.clienteId, inspeccionId: insp })).status).toBe(409);
    });

    it('400 si la inspección es de otro cliente o de otro proyecto; 404 si no existe', async () => {
      const insp = await inspeccionCerradaSinDocumento();
      const otro = await crearEscenario(http);

      expect((await crear({ clienteId: otro.clienteId, inspeccionId: insp })).status).toBe(400);
      expect((await crear({ clienteId: esc.clienteId, proyectoId: otro.proyectoId, inspeccionId: insp })).status).toBe(400);
      expect((await crear({ clienteId: esc.clienteId, inspeccionId: randomUUID() })).status).toBe(404);
      expect(await documentosDe(insp)).toEqual([]);
    });
  });
});
