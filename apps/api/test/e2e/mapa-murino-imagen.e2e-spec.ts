/**
 * mapa-murino-imagen.e2e-spec.ts
 * Plano con imagen de fondo (GAF-101) contra la aplicación real y PostgreSQL: subida por URL prefirmada con
 * validación en el servidor, estaciones ubicadas con posición relativa a la imagen y reemplazo sin perder el historial.
 * El almacenamiento es el de memoria: las pruebas no necesitan MinIO.
 */
import { randomUUID } from 'crypto';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario } from '../support/fixtures';

/** Imágenes mínimas generadas en la prueba: basta su firma para reconocer el formato. */
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describe('Mapa Murino: plano con imagen de fondo (GAF-101)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Awaited<ReturnType<typeof crearEscenario>>;
  const A = randomUUID();
  const B = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
  });

  afterAll(async () => {
    await t.close();
  });

  async function crearVisita(fecha: string): Promise<string> {
    const res = await t.db.query(
      `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora) VALUES ($1, $2, $3, $4, '08:00') RETURNING id`,
      [esc.clienteId, esc.proyectoId, esc.servicioId, fecha],
    );
    return res.rows[0].id as string;
  }

  /** Plano de grilla con dos estaciones instaladas desde la app (posición en la grilla, como hoy). */
  async function planoConEstaciones(): Promise<{ planoId: string; visitaId: string }> {
    const plano = await http.post(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, { nombre: 'Almacén' });
    expect(plano.status).toBe(201);
    const visitaId = await crearVisita('2026-03-01');
    const instalar = (id: string, numero: number) => ({
      estacionId: id,
      numero,
      tipoEstacion: 'CEBO_RATICIDA',
      posicion: { x: 120 * numero, y: 80 },
      instalada: true,
    });
    const registro = await http.put(`/mapa-murino/planos/${plano.body.id}/visitas/${visitaId}`, { estaciones: [instalar(A, 1), instalar(B, 2)] });
    expect(registro.status).toBe(200);
    return { planoId: plano.body.id as string, visitaId };
  }

  async function subirImagen(planoId: string, bytes: Uint8Array = PNG, contentType = 'image/png', cargo: 'ADMINISTRADOR' | 'SUPERVISOR' = 'SUPERVISOR') {
    const subida = await http.post(`/mapa-murino/planos/${planoId}/imagen/subida`, { contentType, tamanoBytes: bytes.length }, autorizacion(cargo));
    expect(subida.status).toBe(201);
    t.imagenesPlano.guardar(subida.body.key, bytes);
    return http.put(`/mapa-murino/planos/${planoId}/imagen`, { key: subida.body.key }, autorizacion(cargo));
  }

  const ubicar = (planoId: string, estacionId: string, posicion: { x: number; y: number }, cargo: 'ADMINISTRADOR' | 'SUPERVISOR' | 'TECNICO_OPERADOR' = 'SUPERVISOR') =>
    http.put(`/mapa-murino/planos/${planoId}/estaciones/${estacionId}/ubicacion`, { posicion }, autorizacion(cargo));

  const listar = () => http.get(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, autorizacion('TECNICO_OPERADOR'));

  it('un plano con imagen y estaciones ubicadas se conserva al volver a leerlo', async () => {
    const { planoId, visitaId } = await planoConEstaciones();
    const subida = await subirImagen(planoId);
    expect(subida.status).toBe(200);
    expect(subida.body).toMatchObject({ version: 1, contentType: 'image/png', ubicaciones: [] });
    expect(subida.body.url).toMatch(new RegExp(`planos/${planoId}/[0-9a-f-]{36}\\.png$`));

    expect((await ubicar(planoId, A, { x: 0.25, y: 0.5 })).status).toBe(200);
    expect((await ubicar(planoId, B, { x: 0.1, y: 0.1 }, 'ADMINISTRADOR')).status).toBe(200);
    const movida = await ubicar(planoId, B, { x: 0.75, y: 0.4 });
    expect(movida.body.ubicaciones).toHaveLength(2);

    const [plano] = (await listar()).body;
    expect(plano.imagen.version).toBe(1);
    expect(plano.imagen.ubicaciones).toEqual(
      expect.arrayContaining([
        { estacionId: A, posicion: { x: 0.25, y: 0.5 } },
        { estacionId: B, posicion: { x: 0.75, y: 0.4 } },
      ]),
    );

    // El mapa de la visita trae la imagen con que se ve; lo registrado por la app no cambia.
    const mapa = await http.get(`/mapa-murino/planos/${planoId}/visitas/${visitaId}`, autorizacion('TECNICO_OPERADOR'));
    expect(mapa.status).toBe(200);
    expect(mapa.body.imagen.version).toBe(1);
    expect(mapa.body.estaciones.map((e: { posicion: unknown }) => e.posicion)).toEqual([
      { x: 120, y: 80 },
      { x: 240, y: 80 },
    ]);
  });

  it('un plano sin imagen sigue como hoy: sobre la cuadrícula, con imagen null', async () => {
    const { planoId, visitaId } = await planoConEstaciones();
    expect((await listar()).body[0].imagen).toBeNull();
    expect((await http.get(`/mapa-murino/planos/${planoId}/visitas/${visitaId}`, autorizacion('TECNICO_OPERADOR'))).body.imagen).toBeNull();
    const sinImagen = await ubicar(planoId, A, { x: 0.5, y: 0.5 });
    expect(sinImagen.status).toBe(409);
    expect(sinImagen.body.message).toContain('no tiene imagen');
  });

  it('reemplazar la imagen guarda otra clave y las visitas anteriores se siguen viendo con la imagen de ese día', async () => {
    const { planoId, visitaId } = await planoConEstaciones();
    const primera = await subirImagen(planoId);
    await ubicar(planoId, A, { x: 0.2, y: 0.2 });
    const segunda = await subirImagen(planoId, JPEG, 'image/jpeg', 'ADMINISTRADOR');
    expect(segunda.status).toBe(200);
    expect(segunda.body).toMatchObject({ version: 2, contentType: 'image/jpeg', ubicaciones: [] });
    expect(segunda.body.url).not.toBe(primera.body.url);

    const claves = await t.db.query('SELECT version, storage_key FROM planos_imagenes WHERE plano_id = $1 ORDER BY version', [planoId]);
    expect(claves.rows).toHaveLength(2);
    expect(claves.rows[0].storage_key).not.toBe(claves.rows[1].storage_key);

    // La visita del 2026-03-01 es anterior a las dos imágenes: se ve con la primera y sus ubicaciones.
    const mapa = await http.get(`/mapa-murino/planos/${planoId}/visitas/${visitaId}`, autorizacion('SUPERVISOR'));
    expect(mapa.body.imagen).toMatchObject({ version: 1, ubicaciones: [{ estacionId: A, posicion: { x: 0.2, y: 0.2 } }] });
    expect((await listar()).body[0].imagen.version).toBe(2);
  });

  it('una visita anterior muestra sobre su imagen las estaciones ubicadas en otra versión, marcadas como heredadas', async () => {
    const { planoId, visitaId } = await planoConEstaciones();
    await subirImagen(planoId);
    await ubicar(planoId, A, { x: 0.2, y: 0.2 });
    await subirImagen(planoId, JPEG, 'image/jpeg');
    await ubicar(planoId, B, { x: 0.7, y: 0.3 });

    // La visita es anterior a las dos imágenes: se ve con la primera, A con su lugar y B con el de la versión 2.
    const mapa = await http.get(`/mapa-murino/planos/${planoId}/visitas/${visitaId}`, autorizacion('TECNICO_OPERADOR'));
    expect(mapa.status).toBe(200);
    expect(mapa.body.imagen.version).toBe(1);
    expect(mapa.body.imagen.ubicaciones).toEqual([
      { estacionId: A, posicion: { x: 0.2, y: 0.2 } },
      { estacionId: B, posicion: { x: 0.7, y: 0.3 }, posicionHeredada: true },
    ]);

    // Las versiones guardadas no cambian: la herencia se calcula al leer, y la vigente trae solo lo ubicado en ella.
    const guardadas = await t.db.query('SELECT version, estacion_id FROM planos_imagen_ubicaciones WHERE plano_id = $1 ORDER BY version', [planoId]);
    expect(guardadas.rows).toEqual([
      { version: 1, estacion_id: A },
      { version: 2, estacion_id: B },
    ]);
    expect((await listar()).body[0].imagen.ubicaciones).toEqual([{ estacionId: B, posicion: { x: 0.7, y: 0.3 } }]);
  });

  it('la base no deja mover estaciones sobre una imagen reemplazada ni modificar una versión guardada', async () => {
    const { planoId } = await planoConEstaciones();
    await subirImagen(planoId);
    await ubicar(planoId, A, { x: 0.2, y: 0.2 });
    await subirImagen(planoId);
    await expect(
      t.db.query(`INSERT INTO planos_imagen_ubicaciones (plano_id, version, estacion_id, x, y) VALUES ($1, 1, $2, 0.5, 0.5)
                  ON CONFLICT (plano_id, version, estacion_id) DO UPDATE SET x = EXCLUDED.x`, [planoId, A]),
    ).rejects.toThrow('imagen vigente');
    await expect(t.db.query(`UPDATE planos_imagenes SET storage_key = 'otra' WHERE plano_id = $1`, [planoId])).rejects.toThrow('no se modifican');
    await expect(t.db.query(`DELETE FROM planos_imagenes WHERE plano_id = $1`, [planoId])).rejects.toThrow('no se modifican');
  });

  it('valida en el servidor el formato, el tamaño y la clave de la imagen', async () => {
    const { planoId } = await planoConEstaciones();
    const gif = await http.post(`/mapa-murino/planos/${planoId}/imagen/subida`, { contentType: 'image/gif', tamanoBytes: 10 });
    expect(gif.status).toBe(400);
    const grande = await http.post(`/mapa-murino/planos/${planoId}/imagen/subida`, { contentType: 'image/png', tamanoBytes: 10 * 1024 * 1024 + 1 });
    expect(grande.status).toBe(400);
    expect(JSON.stringify(grande.body.message)).toContain('10 MB');

    const falsa = await subirImagen(planoId, new TextEncoder().encode('no es una imagen'));
    expect(falsa.status).toBe(400);
    expect(falsa.body.message).toContain('PNG o JPEG');

    const ajena = await http.put(`/mapa-murino/planos/${planoId}/imagen`, { key: `planos/${randomUUID()}/${randomUUID()}.png` });
    expect(ajena.status).toBe(400);
    const sinSubir = await http.put(`/mapa-murino/planos/${planoId}/imagen`, { key: `planos/${planoId}/${randomUUID()}.png` });
    expect(sinSubir.status).toBe(400);
    expect((await listar()).body[0].imagen).toBeNull();
  });

  it('responde 404 con un plano o una estación que no existen y 400 con una posición fuera de la imagen', async () => {
    const { planoId } = await planoConEstaciones();
    await subirImagen(planoId);
    expect((await http.post(`/mapa-murino/planos/${randomUUID()}/imagen/subida`, { contentType: 'image/png', tamanoBytes: 10 })).status).toBe(404);
    expect((await ubicar(planoId, randomUUID(), { x: 0.5, y: 0.5 })).status).toBe(404);
    expect((await ubicar(planoId, A, { x: 1.5, y: 0.5 })).status).toBe(400);
  });

  it('un Técnico no titular recibe 403 al subir imagen o mover estaciones; el titular de una visita activa sí puede y confirmar es idempotente', async () => {
    const { planoId } = await planoConEstaciones();
    await t.db.query(`UPDATE servicios_contratados SET estado = 'INACTIVO' WHERE proyecto_id = $1`, [esc.proyectoId]);
    const otroTecnico = autorizacion('TECNICO_OPERADOR');
    expect((await http.post(`/mapa-murino/planos/${planoId}/imagen/subida`, { contentType: 'image/png', tamanoBytes: 10 }, otroTecnico)).status).toBe(403);
    expect((await http.put(`/mapa-murino/planos/${planoId}/imagen`, { key: 'x' }, otroTecnico)).status).toBe(403);
    await subirImagen(planoId);
    expect((await ubicar(planoId, A, { x: 0.5, y: 0.5 }, 'TECNICO_OPERADOR')).status).toBe(403);
    expect((await listar()).body[0].imagen.version).toBe(1);

    await t.db.query(
      `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora, tecnico_titular_id) VALUES ($1, $2, $3, '2026-03-10', '08:00', $4)`,
      [esc.clienteId, esc.proyectoId, esc.servicioId, esc.tecnicoId],
    );
    const titular = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId });
    const subida = await http.post(`/mapa-murino/planos/${planoId}/imagen/subida`, { contentType: 'image/png', tamanoBytes: PNG.length }, titular);
    expect(subida.status).toBe(201);
    t.imagenesPlano.guardar(subida.body.key, PNG);
    const conf1 = await http.put(`/mapa-murino/planos/${planoId}/imagen`, { key: subida.body.key }, titular);
    expect(conf1.status).toBe(200);
    expect(conf1.body.version).toBe(2);
    const conf2 = await http.put(`/mapa-murino/planos/${planoId}/imagen`, { key: subida.body.key }, titular);
    expect(conf2.status).toBe(200);
    expect(conf2.body.version).toBe(2);
    const ubicada = await http.put(`/mapa-murino/planos/${planoId}/estaciones/${A}/ubicacion`, { posicion: { x: 0.3, y: 0.7 } }, titular);
    expect(ubicada.status).toBe(200);
    expect(ubicada.body.ubicaciones).toEqual([{ estacionId: A, posicion: { x: 0.3, y: 0.7 } }]);
  });
});
