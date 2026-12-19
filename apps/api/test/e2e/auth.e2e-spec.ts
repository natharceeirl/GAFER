import request = require('supertest');
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, crearUsuarioConClave, UsuarioPrueba } from '../support/auth';
import { resetDb } from '../support/db';
import { hashUsuarioLogin } from '../../src/auth/domain/intentos-login';

describe('Autenticación y Control de Acceso por Roles E2E (GAF-8 / Spec §12)', () => {
  let app: TestApp;

  let admin: UsuarioPrueba;
  let supervisor: UsuarioPrueba;
  let tecnico: UsuarioPrueba;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDb(app.db);
    admin = await crearUsuarioConClave(app.db, 'ADMINISTRADOR', 'adm.prueba');
    supervisor = await crearUsuarioConClave(app.db, 'SUPERVISOR', 'sup.prueba');
    tecnico = await crearUsuarioConClave(app.db, 'TECNICO_OPERADOR', 'tec.prueba');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/auth/login', () => {
    it('inicia sesión exitosamente como Administrador en la Web', async () => {
      const res = await request(app.baseUrl)
        .post('/api/auth/login')
        .send({
          usuario: 'adm.prueba',
          clave: admin.clave,
          cliente: 'web',
        });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeDefined();
      expect(res.body.usuario.cargo).toBe('ADMINISTRADOR');
      expect(res.body.usuario.usuario).toBe('ADM.PRUEBA');
    });

    it('inicia sesión exitosamente como Supervisor en la Web', async () => {
      const res = await request(app.baseUrl)
        .post('/api/auth/login')
        .send({
          usuario: 'sup.prueba',
          clave: supervisor.clave,
          cliente: 'web',
        });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeDefined();
      expect(res.body.usuario.cargo).toBe('SUPERVISOR');
    });

    it('inicia sesión exitosamente como Técnico Operador en la App Móvil', async () => {
      const res = await request(app.baseUrl)
        .post('/api/auth/login')
        .send({
          usuario: 'tec.prueba',
          clave: tecnico.clave,
          cliente: 'mobile',
        });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeDefined();
      expect(res.body.usuario.cargo).toBe('TECNICO_OPERADOR');
    });

    it('RECHAZA con 403 al Técnico Operador si intenta ingresar desde la Web (Spec §12 / C10 / §16)', async () => {
      const res = await request(app.baseUrl)
        .post('/api/auth/login')
        .send({
          usuario: 'tec.prueba',
          clave: tecnico.clave,
          cliente: 'web',
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toContain('solo tiene acceso a la aplicación móvil');
    });

    it('rechaza con 401 si las credenciales son incorrectas', async () => {
      const res = await request(app.baseUrl)
        .post('/api/auth/login')
        .send({
          usuario: 'adm.prueba',
          clave: 'PasswordIncorrecto',
          cliente: 'web',
        });

      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Credenciales inválidas');
    });
  });

  describe('Bloqueo de inicio de sesión persistente', () => {
    const entrar = (usuario: string, clave: string, cliente: 'web' | 'mobile' = 'web') =>
      request(app.baseUrl).post('/api/auth/login').send({ usuario, clave, cliente });

    async function bloquear(usuario: string) {
      for (let i = 0; i < 4; i += 1) {
        await entrar(usuario, 'clave incorrecta').expect(401);
      }
      return entrar(usuario, 'clave incorrecta').expect(429);
    }

    it('serializa fallos concurrentes y comparte el bloqueo entre web y móvil', async () => {
      const cuenta = await crearUsuarioConClave(app.db, 'SUPERVISOR', 'bloqueo.prueba');
      const respuestas = await Promise.all(
        Array.from({ length: 6 }, () => entrar(cuenta.usuario, 'clave incorrecta')),
      );
      expect(respuestas.map((respuesta) => respuesta.status).sort()).toEqual([401, 401, 401, 401, 429, 429]);
      const conocido = await entrar(' bloqueo.prueba ', cuenta.clave, 'mobile').expect(429);
      const desconocido = await bloquear('sin.cuenta');
      expect(conocido.body.message).toBe('Demasiados intentos fallidos. Vuelva a intentar en 15 minutos.');
      expect(desconocido.body.message).toBe(conocido.body.message);

      const estado = await app.db.query(
        'SELECT fallos, bloqueado_hasta FROM auth_intentos_login WHERE usuario_hash = $1',
        [hashUsuarioLogin(cuenta.usuario)],
      );
      expect(estado.rows).toEqual([{ fallos: 5, bloqueado_hasta: expect.any(Date) }]);
      const auditoria = await app.db.query(
        "SELECT actor_id, actor_usuario, payload_nuevo FROM auditoria_eventos WHERE accion = 'BLOQUEAR_LOGIN' AND entidad_id = $1",
        [cuenta.id],
      );
      expect(auditoria.rows).toEqual([{
        actor_id: null,
        actor_usuario: 'ANÓNIMO',
        payload_nuevo: { bloqueadoHasta: estado.rows[0].bloqueado_hasta.toISOString() },
      }]);

      await app.db.query(
        "UPDATE auth_intentos_login SET bloqueado_hasta = NOW() - INTERVAL '1 second' WHERE usuario_hash = $1",
        [hashUsuarioLogin(cuenta.usuario)],
      );
      await entrar(cuenta.usuario, cuenta.clave).expect(200);
    });

    it.each([
      { accion: 'restablecer la clave', sufijo: '/clave', datos: { clave: 'clave-nueva-de-prueba' } },
      { accion: 'reactivar al usuario', sufijo: '/activar', datos: {} },
      { accion: 'editar el usuario', sufijo: '', datos: { usuario: 'EDITADO.PRUEBA' } },
    ])('permite volver a entrar después de $accion como Administrador', async ({ sufijo, datos }) => {
      const cuenta = await crearUsuarioConClave(app.db, 'SUPERVISOR');
      await bloquear(cuenta.usuario);
      await entrar(cuenta.usuario, cuenta.clave).expect(429);

      const cabeceras = autorizacion('ADMINISTRADOR', { id: admin.id, usuario: admin.usuario });
      const ruta = `/api/mantenimiento/personal/${cuenta.id}`;
      if (sufijo === '/activar') {
        await request(app.baseUrl).patch(`${ruta}/desactivar`).set(cabeceras).expect(200);
      }
      if (datos.usuario) await bloquear(datos.usuario);

      await request(app.baseUrl).patch(ruta + sufijo).set(cabeceras).send(datos).expect(200);
      await entrar(datos.usuario ?? cuenta.usuario, datos.clave ?? cuenta.clave).expect(200);
      const anterior = await app.db.query('SELECT 1 FROM auth_intentos_login WHERE usuario_hash = $1', [
        hashUsuarioLogin(cuenta.usuario),
      ]);
      expect(anterior.rowCount).toBe(0);
    });
  });

  describe('Rutas protegidas y RBAC', () => {
    let adminToken: string;
    let supervisorToken: string;
    let tecnicoToken: string;

    beforeAll(async () => {
      const adminRes = await request(app.baseUrl)
        .post('/api/auth/login')
        .send({ usuario: 'adm.prueba', clave: admin.clave, cliente: 'web' });
      adminToken = adminRes.body.token;

      const supRes = await request(app.baseUrl)
        .post('/api/auth/login')
        .send({ usuario: 'sup.prueba', clave: supervisor.clave, cliente: 'web' });
      supervisorToken = supRes.body.token;

      const tecRes = await request(app.baseUrl)
        .post('/api/auth/login')
        .send({ usuario: 'tec.prueba', clave: tecnico.clave, cliente: 'mobile' });
      tecnicoToken = tecRes.body.token;
    });

    it('GET /api/auth/perfil sin token responde 401', async () => {
      const res = await request(app.baseUrl).get('/api/auth/perfil');
      expect(res.status).toBe(401);
    });

    it('GET /api/auth/perfil con token válido devuelve perfil', async () => {
      const res = await request(app.baseUrl)
        .get('/api/auth/perfil')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.cargo).toBe('ADMINISTRADOR');
      expect(res.body.usuario).toBe('ADM.PRUEBA');
    });

    it('GET /api/auth/verificar-admin solo permite a Administrador (Supervisor recibe 403)', async () => {
      const adminRes = await request(app.baseUrl)
        .get('/api/auth/verificar-admin')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.autorizado).toBe(true);

      const supRes = await request(app.baseUrl)
        .get('/api/auth/verificar-admin')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(supRes.status).toBe(403);
    });

    it('GET /api/auth/verificar-gestion permite a Administrador y Supervisor pero rechaza a Técnico (403)', async () => {
      const adminRes = await request(app.baseUrl)
        .get('/api/auth/verificar-gestion')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);

      const supRes = await request(app.baseUrl)
        .get('/api/auth/verificar-gestion')
        .set('Authorization', `Bearer ${supervisorToken}`);
      expect(supRes.status).toBe(200);

      const tecRes = await request(app.baseUrl)
        .get('/api/auth/verificar-gestion')
        .set('Authorization', `Bearer ${tecnicoToken}`);
      expect(tecRes.status).toBe(403);
    });
  });
});
