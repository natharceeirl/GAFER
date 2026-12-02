/**
 * evidencias-almacenamiento.e2e-spec.ts
 * URLs firmadas de evidencias de campo contra la aplicación real y PostgreSQL:
 * el técnico solo sube fotos y firmas a inspecciones abiertas donde participa, y solo descarga evidencias de
 * inspecciones donde participa. El Administrador conserva la clave libre.
 */
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, crearUsuarioConClave } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';

describe('Evidencias de campo en el almacenamiento: autorización del técnico', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;
  let otroTecnico: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId });
    const otro = await crearUsuarioConClave(t.db, 'TECNICO_OPERADOR');
    otroTecnico = autorizacion('TECNICO_OPERADOR', { id: otro.id, usuario: otro.usuario });
  });

  afterAll(async () => {
    await t.close();
  });

  async function abrirInspeccion(servicioId: string, sesion: Record<string, string>): Promise<string> {
    const res = await http.post('/operaciones/inspecciones', { servicioId }, sesion);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  const foto = (inspeccionId: string) => `inspections/INS_${inspeccionId}/photos/PH_${'a'.repeat(8)}.jpg`;
  const firma = (inspeccionId: string) => `inspections/INS_${inspeccionId}/signatures/SIG_${'b'.repeat(8)}.png`;
  const subir = (key: string, sesion: Record<string, string>) =>
    http.post('/mantenimiento/storage/upload-url', { key, contentType: 'image/jpeg' }, sesion);
  const descargar = (key: string, sesion: Record<string, string>) =>
    http.post('/mantenimiento/storage/download-url', { key }, sesion);

  describe('upload-url', () => {
    it('el técnico sube fotos y firmas a la inspección abierta donde participa', async () => {
      const propia = await abrirInspeccion(esc.servicioId, tecnico);

      const resFoto = await subir(foto(propia), tecnico);
      expect(resFoto.status).toBe(201);
      expect(resFoto.body.key).toBe(foto(propia));
      expect((await subir(firma(propia), tecnico)).status).toBe(201);
    });

    it('niega 403 la clave de otra inspección, de un id que no es inspección y de una inspección cerrada', async () => {
      const otroServicio = (await crearEscenario(http)).servicioId;
      const propia = await abrirInspeccion(esc.servicioId, tecnico);
      const ajena = await abrirInspeccion(otroServicio, otroTecnico);

      expect((await subir(foto(ajena), tecnico)).status).toBe(403);
      // La clave con el id del servicio (no de la inspección) ya no se acepta.
      expect((await subir(foto(esc.servicioId), tecnico)).status).toBe(403);

      expect((await http.post(`/operaciones/inspecciones/${propia}/cerrar`, {}, tecnico)).status).toBe(201);
      expect((await subir(foto(propia), tecnico)).status).toBe(403);
    });

    it('el Administrador conserva la clave libre', async () => {
      const res = await subir('insumos/fichas/otra.pdf', autorizacion('ADMINISTRADOR'));
      expect(res.status).toBe(201);
    });
  });

  describe('download-url', () => {
    it('el técnico descarga evidencias de sus inspecciones, también ya cerradas', async () => {
      const propia = await abrirInspeccion(esc.servicioId, tecnico);
      expect((await descargar(foto(propia), tecnico)).status).toBe(201);

      expect((await http.post(`/operaciones/inspecciones/${propia}/cerrar`, {}, tecnico)).status).toBe(201);
      expect((await descargar(firma(propia), tecnico)).status).toBe(201);
    });

    it('niega 403 al técnico las evidencias de otra inspección y cualquier clave que no sea evidencia', async () => {
      const otroServicio = (await crearEscenario(http)).servicioId;
      await abrirInspeccion(esc.servicioId, tecnico);
      const ajena = await abrirInspeccion(otroServicio, otroTecnico);

      expect((await descargar(foto(ajena), tecnico)).status).toBe(403);
      expect((await descargar('documentos/x/INF-001.pdf', tecnico)).status).toBe(403);
      expect((await descargar('insumos/fichas/cipermetrina-25.pdf', tecnico)).status).toBe(403);
    });

    it('el Administrador descarga cualquier clave', async () => {
      const res = await descargar('documentos/x/INF-001.pdf', autorizacion('ADMINISTRADOR'));
      expect(res.status).toBe(201);
    });
  });
});
