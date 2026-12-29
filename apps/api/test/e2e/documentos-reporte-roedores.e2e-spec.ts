/**
 * documentos-reporte-roedores.e2e-spec.ts
 * Reporte de Inspección de Roedores (GAF-63) contra la aplicación real y PostgreSQL: crea el documento REPORTE desde el
 * mapa murino, congela sus datos (migración 019) igual que el mapa web de la visita y los entrega al armar el PDF.
 */
import { randomUUID } from 'crypto';
import { leerMigraciones } from '../../src/database/migrator';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario } from '../support/fixtures';

const inspeccion = (huboConsumo: boolean) => ({
  tipoCebo: 'Bloque',
  cantidadGramos: 20,
  lote: 'L-1',
  vencimiento: '2027-01-01',
  huboConsumo,
  ...(huboConsumo ? { porcentajeConsumo: 50 } : { estadoFisico: 'BUENAS_CONDICIONES' }),
});
const instalar = (estacionId: string, numero: number) => ({
  estacionId,
  numero,
  tipoEstacion: 'CEBO_RATICIDA',
  posicion: { x: 64 * numero, y: 64 },
  instalada: true,
  reubicada: false,
  inspeccion: null,
});
const inspeccionar = (estacionId: string, numero: number, huboConsumo: boolean) => ({
  ...instalar(estacionId, numero),
  instalada: false,
  inspeccion: inspeccion(huboConsumo),
});

describe('Reporte de Inspección de Roedores (GAF-63)', () => {
  let t: TestApp;
  let http: Api;
  let clienteId: string;
  let proyectoId: string;
  let servicioId: string;
  let tecnicoId: string;
  /** Las transiciones guardan quién las hizo con clave foránea a `personal`: el actor debe existir. */
  let gestion: Record<'ADMINISTRADOR' | 'SUPERVISOR', Record<string, string>>;
  const A = randomUUID();
  const B = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    const esc = await crearEscenario(http);
    clienteId = esc.clienteId;
    proyectoId = esc.proyectoId;
    servicioId = esc.servicioId;
    tecnicoId = esc.tecnicoId;
    gestion = {
      ADMINISTRADOR: await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.ROE'),
      SUPERVISOR: await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.ROE'),
    };
  });

  afterAll(async () => {
    await t.close();
  });

  async function crearVisita(fecha: string): Promise<string> {
    const res = await t.db.query(
      `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora) VALUES ($1, $2, $3, $4, '08:00') RETURNING id`,
      [clienteId, proyectoId, servicioId, fecha],
    );
    return res.rows[0].id as string;
  }

  async function crearPlano(nombre: string): Promise<string> {
    const res = await http.post(`/mapa-murino/proyectos/${proyectoId}/planos`, {
      nombre,
      puntos: [{ x: 0, y: 0 }, { x: 320, y: 0 }, { x: 320, y: 256 }, { x: 0, y: 256 }],
      cerrado: true,
    });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  const registrar = async (planoId: string, visitaId: string, estaciones: object[]) => {
    const res = await http.put(`/mapa-murino/planos/${planoId}/visitas/${visitaId}`, { estaciones }, autorizacion('SUPERVISOR'));
    expect(res.status).toBe(200);
  };

  /** Cuatro visitas: instalación y tres inspecciones (A consume siempre, B solo en la tercera). */
  async function mapaConVisitas() {
    const planoId = await crearPlano('Planta baja');
    await crearPlano('Almacén');
    const visitas = [await crearVisita('2026-03-01'), await crearVisita('2026-03-08'), await crearVisita('2026-03-15'), await crearVisita('2026-03-22')];
    await registrar(planoId, visitas[0], [instalar(A, 1), instalar(B, 2)]);
    await registrar(planoId, visitas[1], [inspeccionar(A, 1, true), inspeccionar(B, 2, false)]);
    await registrar(planoId, visitas[2], [inspeccionar(A, 1, true), inspeccionar(B, 2, true)]);
    await registrar(planoId, visitas[3], [inspeccionar(A, 1, true), inspeccionar(B, 2, false)]);
    return { planoId, visitas };
  }

  const generar = (body: object, cargo: 'ADMINISTRADOR' | 'SUPERVISOR' | 'TECNICO_OPERADOR' = 'SUPERVISOR') =>
    http.post('/documentos/reportes-roedores', body, cargo === 'TECNICO_OPERADOR' ? autorizacion(cargo) : gestion[cargo]);

  it('la migración 019 es idempotente y existe en la lista', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('019_reportes_roedores.up.sql');
    for (let vuelta = 0; vuelta < 2; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
  });

  it('crea el REPORTE en revisión con los datos del mapa tal como los muestra la web para esa visita', async () => {
    const { planoId, visitas } = await mapaConVisitas();

    const res = await generar({ proyectoId, visitaId: visitas[3] });
    expect(res.status).toBe(201);
    // Spec §2: nace en revisión sin número ni código; los recibe al aprobarse.
    expect(res.body).toMatchObject({ estado: 'ENVIADO_A_REVISION', codigo: null, numeroCorrelativo: null, visitaId: visitas[3], fechaVisita: '2026-03-22' });

    const doc = await http.get(`/documentos/${res.body.id}`);
    expect(doc.body).toMatchObject({ tipo: 'REPORTE', estado: 'ENVIADO_A_REVISION' });

    const web = (await http.get(`/mapa-murino/planos/${planoId}/visitas/${visitas[3]}`)).body;
    const fila = await t.db.query('SELECT proyecto_id, visita_id, datos FROM reportes_roedores WHERE documento_id = $1', [res.body.id]);
    expect(fila.rows).toHaveLength(1);
    expect(fila.rows[0]).toMatchObject({ proyecto_id: proyectoId, visita_id: visitas[3] });
    const datos = fila.rows[0].datos;
    expect(datos.planos).toHaveLength(1);
    expect(datos.planosSinRegistro).toEqual(['Almacén']);
    expect(datos.planos[0].estaciones.map((e: { estacion: unknown }) => e.estacion)).toEqual(web.estaciones.map((e: { estacion: unknown }) => e.estacion));
    expect(datos.planos[0].resumen).toEqual(web.resumen);
    expect(datos.planos[0].irradiacion).toEqual(web.irradiacion);
    expect(datos.planos[0].estaciones.map((e: { estacion: { colorAura: string } }) => e.estacion.colorAura)).toEqual(['NARANJA', 'SIN_COLOR']);
    expect(datos.planos[0].estaciones[0].historial).toHaveLength(3);

    const auditoria = await t.db.query(`SELECT accion, payload_nuevo FROM auditoria_eventos WHERE entidad_id = $1`, [res.body.id]);
    expect(auditoria.rows).toEqual([expect.objectContaining({ accion: 'CREAR', payload_nuevo: expect.objectContaining({ tipo: 'REPORTE', visitaId: visitas[3] }) })]);
  });

  it('anula un reporte observado, mantiene su visita y crea otro para el mismo período', async () => {
    const { visitas } = await mapaConVisitas();
    const origen = { proyectoId, visitaId: visitas[2], incluirAura: false };
    const { body: anterior } = await generar(origen);
    const ruta = `/documentos/${anterior.id}`;
    const motivo = 'Se corrigió el registro de la visita';
    const sesion = gestion.SUPERVISOR;
    expect((await http.post(`${ruta}/transicion`, { nuevoEstado: 'OBSERVADO', motivo }, sesion)).status).toBe(201);
    expect((await http.post(`${ruta}/transicion`, { nuevoEstado: 'ANULADO', motivo }, sesion)).status).toBe(201);

    const detalle = (await http.get(ruta, sesion)).body;
    expect(detalle).toMatchObject({ estado: 'ANULADO', origenReporte: origen });
    const bandeja = await http.get('/documentos?estado=ANULADO', sesion);
    expect(bandeja.body).toEqual([expect.objectContaining({ id: anterior.id })]);
    const nuevo = await generar(detalle.origenReporte);
    expect(nuevo.status).toBe(201);
    expect(nuevo.body).toMatchObject({ numeroCorrelativo: null, visitaId: visitas[2], estado: 'ENVIADO_A_REVISION' });
    // El anulado nunca se aprobó: no consumió número, así que el nuevo toma el 1 al aprobarse.
    const aprobado = await http.post(`/documentos/${nuevo.body.id}/transicion`, { nuevoEstado: 'APROBADO' }, sesion);
    expect(aprobado.body).toMatchObject({ estado: 'APROBADO', numeroCorrelativo: 1 });
    expect(nuevo.body.id).not.toBe(anterior.id);
  });

  it('H-008: la visita tiene un solo reporte vigente, aunque se pida varias veces a la vez', async () => {
    const { visitas } = await mapaConVisitas();
    const pedido = { proyectoId, visitaId: visitas[3] };
    const respuestas = await Promise.all([generar(pedido), generar(pedido), generar({ proyectoId }), generar(pedido, 'ADMINISTRADOR')]);

    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    const creado = respuestas.find((r) => r.status === 201)!.body;
    for (const { body } of respuestas.filter((r) => r.status === 409)) {
      expect(body).toMatchObject({
        codigo: 'REPORTE_YA_EXISTE',
        documentoId: creado.id,
        message: 'Ya existe un reporte de roedores de la visita del 22/03/2026. Ábralo en Documentos o anúlelo antes de generar otro.',
      });
    }
    const vigentes = await t.db.query(`SELECT id FROM documentos WHERE tipo = 'REPORTE'`);
    expect(vigentes.rows).toEqual([{ id: creado.id }]);
    // Otra visita de la misma sede sí puede tener el suyo.
    expect((await generar({ proyectoId, visitaId: visitas[2] })).status).toBe(201);

    // Anulado, se puede reemplazar.
    const motivo = 'Se corrigió el registro de la visita';
    await http.post(`/documentos/${creado.id}/transicion`, { nuevoEstado: 'OBSERVADO', motivo }, gestion.SUPERVISOR);
    expect((await generar(pedido)).body.documentoId).toBe(creado.id);
    await http.post(`/documentos/${creado.id}/transicion`, { nuevoEstado: 'ANULADO', motivo }, gestion.SUPERVISOR);
    expect((await generar(pedido)).status).toBe(201);
  });

  it('H-008: con duplicados anteriores sin anular responde 409 con el más reciente', async () => {
    const { visitas } = await mapaConVisitas();
    const pedido = { proyectoId, visitaId: visitas[3] };
    const { body: primero } = await generar(pedido);
    const copia = await t.db.query(
      `INSERT INTO documentos (cliente_id, proyecto_id, tipo, estado, fecha, created_at)
       SELECT cliente_id, proyecto_id, tipo, estado, fecha, created_at + INTERVAL '1 minute' FROM documentos WHERE id = $1 RETURNING id`,
      [primero.id],
    );
    await t.db.query(
      'INSERT INTO reportes_roedores (documento_id, proyecto_id, visita_id, datos) SELECT $2, proyecto_id, visita_id, datos FROM reportes_roedores WHERE documento_id = $1',
      [primero.id, copia.rows[0].id],
    );
    const res = await generar(pedido);
    expect([res.status, res.body.documentoId]).toEqual([409, copia.rows[0].id]);
  });

  it('GAF-102: congela la leyenda de tipos y estados, con o sin aura según se pida', async () => {
    const { visitas } = await mapaConVisitas();
    const conAura = await generar({ proyectoId, visitaId: visitas[3] });
    const sinAura = await generar({ proyectoId, visitaId: visitas[1], incluirAura: false });
    const datos = async (id: string) => (await t.db.query('SELECT datos FROM reportes_roedores WHERE documento_id = $1', [id])).rows[0].datos;
    expect((await datos(conAura.body.id)).presentacion).toEqual({ marcador: 'TIPO_Y_ESTADO', aura: true });
    const congelado = await datos(sinAura.body.id);
    expect(congelado.presentacion).toEqual({ marcador: 'TIPO_Y_ESTADO', aura: false });
    expect(congelado.planos[0].estaciones.map((e: { estacion: { estadoVisita: string } }) => e.estacion.estadoVisita)).toEqual([
      'CON_ACTIVIDAD',
      'SIN_ACTIVIDAD',
    ]);
    expect((await generar({ proyectoId, incluirAura: 'no' })).status).toBe(400);
  });

  it('sin visita toma la última con estaciones registradas', async () => {
    const { visitas } = await mapaConVisitas();
    await crearVisita('2026-04-01'); // programada, sin registro
    const res = await generar({ proyectoId }, 'ADMINISTRADOR');
    expect(res.status).toBe(201);
    expect(res.body.visitaId).toBe(visitas[3]);
  });

  it('los datos quedan congelados: corregir después la visita no cambia el reporte y la base impide modificarlos', async () => {
    const { planoId, visitas } = await mapaConVisitas();
    const res = await generar({ proyectoId, visitaId: visitas[3] });
    const antes = (await t.db.query('SELECT datos FROM reportes_roedores WHERE documento_id = $1', [res.body.id])).rows[0].datos;

    await registrar(planoId, visitas[3], [inspeccionar(A, 1, false), inspeccionar(B, 2, true)]);
    const despues = (await t.db.query('SELECT datos FROM reportes_roedores WHERE documento_id = $1', [res.body.id])).rows[0].datos;
    expect(despues).toEqual(antes);

    await expect(t.db.query(`UPDATE reportes_roedores SET datos = '{}'::jsonb WHERE documento_id = $1`, [res.body.id])).rejects.toThrow(/no se modifican/);
    await expect(t.db.query('DELETE FROM reportes_roedores WHERE documento_id = $1', [res.body.id])).rejects.toThrow(/no se modifican/);
  });

  it('el PDF se arma con los datos congelados del reporte', async () => {
    const { planoId, visitas } = await mapaConVisitas();
    const res = await generar({ proyectoId, visitaId: visitas[3] });
    await registrar(planoId, visitas[3], [inspeccionar(A, 1, false), inspeccionar(B, 2, true)]);

    const datosPdf = await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(res.body.id);
    // Aún sin aprobar: el código dice que el número se asigna al aprobar (el PDF definitivo solo sale aprobado).
    expect(datosPdf?.documento).toMatchObject({ tipo: 'REPORTE', codigo: 'Sin número (se asigna al aprobar)', numeroCorrelativo: null });
    expect(datosPdf?.reporteRoedores?.visitaId).toBe(visitas[3]);
    expect(datosPdf?.reporteRoedores?.planos[0].estaciones.map((e) => e.estacion.colorAura)).toEqual(['NARANJA', 'SIN_COLOR']);
  });

  describe('spec §6.2 / §10.2: inspección de la visita, estadísticas y acciones pendientes', () => {
    const PNG_FOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY44YAAAAASUVORK5CYII=', 'base64');

    async function crearInspeccion(visitaId: string, fecha: string, estado = 'CERRADO'): Promise<string> {
      const id = randomUUID();
      await t.db.query(
        `INSERT INTO inspecciones (id, servicio_id, visita_id, codigo_inspeccion, estado, fecha_ejecucion, hora_inicio, hora_fin, tecnicos_participantes, snapshot_catalogos)
         VALUES ($1, $2, $3, $4, $5, $6, '09:15', '10:40', $7, '{}')`,
        [id, servicioId, visitaId, `INS-${id.slice(0, 8)}`, estado, fecha, JSON.stringify([{ id: tecnicoId, nombre: 'Técnico Demo Uno' }])],
      );
      return id;
    }

    const registrarServicio = (inspeccionId: string, payload: object) =>
      t.db.query(`INSERT INTO inspecciones_auditoria (inspeccion_id, actor_id, accion, payload_nuevo) VALUES ($1, $2, 'REGISTRO_SERVICIO_CAMPO', $3)`, [
        inspeccionId,
        tecnicoId,
        JSON.stringify({ operationId: randomUUID(), ...payload }),
      ]);

    const datosDe = async (documentoId: string) =>
      (await t.db.query('SELECT datos FROM reportes_roedores WHERE documento_id = $1', [documentoId])).rows[0].datos;

    it('congela la inspección de la visita, el cumplimiento del contrato y las estadísticas para el cliente', async () => {
      const { visitas } = await mapaConVisitas();
      await crearVisita('2026-04-01'); // programada en el contrato, aún sin ejecutar
      for (const [i, fecha] of ['2026-03-01', '2026-03-08', '2026-03-15'].entries()) await crearInspeccion(visitas[i], fecha);
      const actual = await crearInspeccion(visitas[3], '2026-03-22');

      const res = await generar({ proyectoId, visitaId: visitas[3] });
      expect(res.status).toBe(201);
      const datos = await datosDe(res.body.id);
      expect(datos.inspeccionId).toBe(actual);
      expect(datos.estadisticas).toMatchObject({
        visitaAcumulada: 4,
        cumplimiento: { realizadas: 4, programadas: 5, porcentaje: 80, desde: '2026-03-01', hasta: '2026-04-01' },
        porZona: [{ zona: 'Planta baja', estaciones: 2, conConsumo: 1 }],
        consumoPorEstacion: [{ numero: 1, estaciones: 1, peso: 50, porcentajeConsumo: 50 }],
        insumos: [{ rodenticida: 'Bloque', lote: 'L-1', vencimiento: '2027-01-01', estaciones: 2, cantidadRepuestaGramos: 0 }],
      });
      expect(datos.estadisticas.evolucion.map((v: { conConsumo: number }) => v.conConsumo)).toEqual([0, 1, 2, 1]);
      expect(datos.estadisticas.historialConsumo[0].filas).toHaveLength(2);
      expect(datos.planos[0].anterior).toMatchObject({ visitaId: visitas[2], fecha: '2026-03-15' });
      expect(datos.planos[0].estaciones.map((e: { tendencia: string }) => e.tendencia)).toEqual(['SUBE', 'BAJA']);
    });

    it('sin inspección en la visita el reporte se crea igual: sin inspección vinculada y sin personal ni fotos en el PDF', async () => {
      const { visitas } = await mapaConVisitas();
      const res = await generar({ proyectoId, visitaId: visitas[3] });
      expect((await datosDe(res.body.id)).inspeccionId).toBeNull();
      const pdf = await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(res.body.id);
      expect(pdf).toMatchObject({ personal: [], fotos: [], inspeccion: null, accionesPendientes: [] });
    });

    it('el PDF toma de la inspección de la visita los técnicos, la hora, las condiciones, las observaciones, hasta 12 fotos y la firma del técnico', async () => {
      const { visitas } = await mapaConVisitas();
      const anterior = await crearInspeccion(visitas[2], '2026-03-15');
      await registrarServicio(anterior, { recomendaciones: ['Sellar la puerta del almacén', 'Retirar cartones'] });
      const actual = await crearInspeccion(visitas[3], '2026-03-22');
      await registrarServicio(actual, {
        temperatura: '24 °C',
        humedad: '60 %',
        observaciones: ['Excretas frescas junto al almacén'],
        recomendaciones: ['Sellar la puerta del almacén.', 'Colocar malla en los ductos'],
        personalDetalle: [{ nombre: 'Técnico Demo Uno', cargo: 'Técnico' }],
        firmaTecnico: `data:image/png;base64,${PNG_FOTO.toString('base64')}`,
      });
      for (let i = 0; i < 14; i++) {
        const clave = `inspections/INS_${actual}/photos/PH_${i}.png`;
        await t.db.query(
          `INSERT INTO inspecciones_evidencias (id, inspeccion_id, tipo, storage_key, sha256, size_bytes, mime_type, capturada_en, actor_id, operation_id, recibida_en)
           VALUES ($1, $2, 'PHOTO', $3, $4, $5, 'image/png', $6, $7, $8, NOW())`,
          [randomUUID(), actual, clave, 'a'.repeat(64), PNG_FOTO.length, new Date(Date.UTC(2026, 2, 22, 15, i)).toISOString(), tecnicoId, randomUUID()],
        );
        await t.almacen.guardar(clave, PNG_FOTO);
      }

      const res = await generar({ proyectoId, visitaId: visitas[3] });
      const pdf = await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(res.body.id);
      expect(pdf?.personal).toEqual([{ nombre: 'Técnico Demo Uno', cargo: 'TECNICO_OPERADOR' }]);
      expect(pdf?.inspeccion?.horaInicio).toMatch(/^09:15/);
      expect(pdf?.inspeccion?.horaFin).toMatch(/^10:40/);
      expect(pdf?.registro?.condiciones).toMatchObject({ temperatura: '24 °C', humedad: '60 %' });
      expect(pdf?.observaciones).toMatchObject({
        observaciones: ['Excretas frescas junto al almacén'],
        recomendaciones: ['Sellar la puerta del almacén.', 'Colocar malla en los ductos'],
      });
      // §6.2: hasta 12 fotografías.
      expect(pdf?.fotos).toHaveLength(12);
      expect(pdf?.firmasInternas?.tecnico).toMatchObject({ nombre: 'Técnico Demo Uno', cargo: 'Técnico' });
      expect(Buffer.from(pdf?.firmasInternas?.tecnico?.firma ?? []).equals(PNG_FOTO)).toBe(true);
      // §10.2: la recomendación dada el 15/03 se repite el 22/03, así que sigue pendiente.
      expect(pdf?.accionesPendientes).toEqual([{ recomendacion: 'Sellar la puerta del almacén.', desde: '2026-03-15', visitas: 2 }]);

      // Marcada como cumplida en el expediente del cliente, deja de estar pendiente aunque el técnico la haya repetido.
      const { rows } = await t.db.query('SELECT cliente_id FROM documentos WHERE id = $1', [res.body.id]);
      const marca = await http.patch(
        `/estadisticas/clientes/${rows[0].cliente_id}/recomendaciones/cumplimiento`,
        { texto: 'Sellar la puerta del almacén.', cumplida: true },
        await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.RECOM'),
      );
      expect(marca.status).toBe(200);
      expect((await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(res.body.id))?.accionesPendientes).toEqual([]);
    });
  });

  describe('plano con imagen de fondo (GAF-101)', () => {
    /** Basta la firma PNG para que el servidor acepte la subida (imagen generada en la prueba). */
    const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);

    /** Sube una versión de la imagen (lo que haría el navegador con la URL prefirmada) y devuelve su clave. */
    async function subirImagen(planoId: string): Promise<string> {
      const subida = await http.post(`/mapa-murino/planos/${planoId}/imagen/subida`, { contentType: 'image/png', tamanoBytes: PNG.length }, autorizacion('SUPERVISOR'));
      expect(subida.status).toBe(201);
      t.imagenesPlano.guardar(subida.body.key, PNG);
      const confirmada = await http.put(`/mapa-murino/planos/${planoId}/imagen`, { key: subida.body.key }, autorizacion('SUPERVISOR'));
      expect(confirmada.status).toBe(200);
      return subida.body.key as string;
    }

    const ubicar = async (planoId: string, estacionId: string, posicion: { x: number; y: number }) => {
      const res = await http.put(`/mapa-murino/planos/${planoId}/estaciones/${estacionId}/ubicacion`, { posicion }, autorizacion('SUPERVISOR'));
      expect(res.status).toBe(200);
    };

    const datosDe = async (documentoId: string) =>
      (await t.db.query('SELECT datos FROM reportes_roedores WHERE documento_id = $1', [documentoId])).rows[0].datos;

    it('congela la versión de la imagen con que la web muestra la visita y las posiciones de sus estaciones sobre ella', async () => {
      const { planoId, visitas } = await mapaConVisitas();
      const clave = await subirImagen(planoId);
      await ubicar(planoId, A, { x: 0.25, y: 0.5 });

      const res = await generar({ proyectoId, visitaId: visitas[3] });
      expect(res.status).toBe(201);
      const web = (await http.get(`/mapa-murino/planos/${planoId}/visitas/${visitas[3]}`)).body;
      const { imagen } = (await datosDe(res.body.id)).planos[0];
      expect(imagen).toEqual({
        version: 1,
        storageKey: clave,
        contentType: 'image/png',
        vigenteDesde: web.imagen.vigenteDesde,
        ubicaciones: [{ estacionId: A, posicion: { x: 0.25, y: 0.5 } }],
      });
      expect(web.imagen.version).toBe(imagen.version);
      expect(web.imagen.ubicaciones).toEqual(imagen.ubicaciones);
    });

    it('mover estaciones o reemplazar la imagen después no cambia el reporte ya creado', async () => {
      const { planoId, visitas } = await mapaConVisitas();
      await subirImagen(planoId);
      await ubicar(planoId, A, { x: 0.25, y: 0.5 });
      const res = await generar({ proyectoId, visitaId: visitas[3] });
      const antes = await datosDe(res.body.id);

      await ubicar(planoId, A, { x: 0.9, y: 0.9 });
      await ubicar(planoId, B, { x: 0.1, y: 0.1 });
      await subirImagen(planoId);
      await ubicar(planoId, A, { x: 0.3, y: 0.3 });

      expect(await datosDe(res.body.id)).toEqual(antes);
      expect(antes.planos[0].imagen).toMatchObject({ version: 1, ubicaciones: [{ estacionId: A, posicion: { x: 0.25, y: 0.5 } }] });
    });

    it('el PDF lleva los bytes de la imagen congelada; si el archivo no está, el plano queda sin imagen (cuadrícula)', async () => {
      const { planoId, visitas } = await mapaConVisitas();
      const clave = await subirImagen(planoId);
      const res = await generar({ proyectoId, visitaId: visitas[3] });
      const pdf = t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS);

      expect((await pdf.cargar(res.body.id))?.imagenesPlanos).toEqual({});

      await t.almacen.guardar(clave, Buffer.from(PNG));
      const conImagen = await pdf.cargar(res.body.id);
      expect(conImagen?.reporteRoedores?.planos[0].imagen?.storageKey).toBe(clave);
      expect(Buffer.from(conImagen?.imagenesPlanos?.[planoId] ?? []).equals(Buffer.from(PNG))).toBe(true);
      // §10.2 mapa comparativo: la visita anterior se ve con la misma versión de la imagen.
      expect(conImagen?.reporteRoedores?.planos[0].anterior?.imagen?.storageKey).toBe(clave);
      expect(Buffer.from(conImagen?.imagenesPlanosAnteriores?.[planoId] ?? []).equals(Buffer.from(PNG))).toBe(true);
    });
  });

  it('un informe no lleva datos de reporte de roedores', async () => {
    const informe = await http.post('/documentos', { clienteId, tipo: 'INFORME', proyectoId }, gestion.ADMINISTRADOR);
    const datosPdf = await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(informe.body.id);
    expect(datosPdf?.reporteRoedores ?? null).toBeNull();
  });

  it('sigue el mismo ciclo del informe: al aprobarlo se pide su PDF', async () => {
    const { visitas } = await mapaConVisitas();
    const res = await generar({ proyectoId, visitaId: visitas[3] });
    const aprobado = await http.post(`/documentos/${res.body.id}/transicion`, { nuevoEstado: 'APROBADO' }, gestion.SUPERVISOR);
    expect(aprobado.status).toBe(201);
    const doc = await http.get(`/documentos/${res.body.id}`);
    expect(doc.body.estado).toBe('APROBADO');
    expect(['PENDIENTE', 'ERROR']).toContain(doc.body.pdf.estado);
  });

  it('responde 404, 409 y 400 sin consumir número, y el Técnico no puede generarlo (403)', async () => {
    expect((await generar({ proyectoId: randomUUID() })).status).toBe(404);
    expect((await generar({ proyectoId, visitaId: randomUUID() })).status).toBe(404);

    const sinRegistro = await generar({ proyectoId });
    expect(sinRegistro.status).toBe(409);
    expect(sinRegistro.body.message).toBe('El proyecto todavía no tiene visitas con estaciones registradas en su mapa murino');
    const visitaVacia = await crearVisita('2026-05-01');
    expect((await generar({ proyectoId, visitaId: visitaVacia })).status).toBe(409);

    const invalido = await generar({ proyectoId: 'x' });
    expect(invalido.status).toBe(400);
    expect(JSON.stringify(invalido.body.message)).toContain('proyectoId');

    await mapaConVisitas();
    expect((await generar({ proyectoId }, 'TECNICO_OPERADOR')).status).toBe(403);
    const primero = await generar({ proyectoId });
    const aprobado = await http.post(`/documentos/${primero.body.id}/transicion`, { nuevoEstado: 'APROBADO' }, gestion.SUPERVISOR);
    expect(aprobado.body.numeroCorrelativo).toBe(1);
  });
});
