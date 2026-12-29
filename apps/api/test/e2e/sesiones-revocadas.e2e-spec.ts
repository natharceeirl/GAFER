import request = require('supertest');
import { createHmac } from 'crypto';
import { createTestApp, TestApp } from '../support/app';
import { crearUsuarioConClave, UsuarioPrueba } from '../support/auth';
import { resetDb } from '../support/db';

const CLAVE_NUEVA = 'clave-nueva-de-prueba';

/** Token como los emitidos antes de la revocación de sesiones: sin `iat`. */
function tokenSinIat(token: string): string {
  const [cabecera, cuerpo] = token.split('.');
  const { iat: _iat, ...resto } = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
  const nuevo = `${cabecera}.${Buffer.from(JSON.stringify(resto)).toString('base64url')}`;
  return `${nuevo}.${createHmac('sha256', process.env.JWT_SECRET!).update(nuevo).digest('base64url')}`;
}

describe('Una sesión abierta termina al cambiar el acceso de la persona (H-007)', () => {
  let app: TestApp;
  let admin: UsuarioPrueba;
  let sesionAdmin: string;

  const entrar = async (cuenta: UsuarioPrueba, clave = cuenta.clave): Promise<string> => {
    const res = await request(app.baseUrl)
      .post('/api/auth/login')
      .send({ usuario: cuenta.usuario, clave, cliente: 'mobile' })
      .expect(200);
    return res.body.token;
  };
  const perfil = (token: string) => request(app.baseUrl).get('/api/auth/perfil').set('Authorization', `Bearer ${token}`);
  const editar = (id: string, sufijo: string, cuerpo: object = {}, token = sesionAdmin) =>
    request(app.baseUrl).patch(`/api/mantenimiento/personal/${id}${sufijo}`).set('Authorization', `Bearer ${token}`).send(cuerpo);

  beforeAll(async () => {
    app = await createTestApp();
    await resetDb(app.db);
    admin = await crearUsuarioConClave(app.db, 'ADMINISTRADOR');
    sesionAdmin = await entrar(admin);
  });

  afterAll(async () => {
    await app.close();
  });

  it('desactivada: 401 con el motivo en la siguiente petición, y reactivarla no revive la sesión anterior', async () => {
    const cuenta = await crearUsuarioConClave(app.db, 'SUPERVISOR');
    const token = await entrar(cuenta);
    await perfil(token).expect(200);

    await editar(cuenta.id, '/desactivar').expect(200);
    const rechazo = await perfil(token).expect(401);
    expect(rechazo.body).toMatchObject({
      codigo: 'USUARIO_DESACTIVADO',
      message: 'Su usuario fue desactivado. Comuníquese con el Administrador.',
    });

    await editar(cuenta.id, '/activar').expect(200);
    await perfil(token).expect(401);
    await perfil(await entrar(cuenta)).expect(200);
  });

  it('con otro cargo: 401, también si después vuelve al cargo anterior', async () => {
    const cuenta = await crearUsuarioConClave(app.db, 'SUPERVISOR');
    const token = await entrar(cuenta);

    await editar(cuenta.id, '', { cargo: 'TECNICO_OPERADOR' }).expect(200);
    expect((await perfil(token).expect(401)).body.codigo).toBe('ACCESO_ACTUALIZADO');

    await editar(cuenta.id, '', { cargo: 'SUPERVISOR' }).expect(200);
    await perfil(token).expect(401);
    await perfil(await entrar(cuenta)).expect(200);
  });

  it('con la contraseña restablecida: 401 aunque haya ingresado en ese mismo segundo; el nuevo ingreso vale enseguida', async () => {
    const cuenta = await crearUsuarioConClave(app.db, 'TECNICO_OPERADOR');
    const token = await entrar(cuenta);

    const cambio = await editar(cuenta.id, '/clave', { clave: CLAVE_NUEVA }).expect(200);
    expect(cambio.body.token).toBeUndefined();
    expect((await perfil(token).expect(401)).body.codigo).toBe('ACCESO_ACTUALIZADO');
    await perfil(await entrar(cuenta, CLAVE_NUEVA)).expect(200);
  });

  it('editar otros datos no cierra la sesión', async () => {
    const cuenta = await crearUsuarioConClave(app.db, 'SUPERVISOR');
    const token = await entrar(cuenta);
    await editar(cuenta.id, '', { nombres: 'Otro Nombre', telefono: '987654321' }).expect(200);
    await perfil(token).expect(200);
  });

  it('quien cambia su propia contraseña sigue trabajando con la sesión renovada; las demás se cierran', async () => {
    const otraSesion = await entrar(admin);

    const cambio = await editar(admin.id, '/clave', { clave: CLAVE_NUEVA }).expect(200);

    await perfil(cambio.body.token).expect(200);
    await perfil(otraSesion).expect(401);
    sesionAdmin = cambio.body.token;
  });

  it('un token emitido antes de este control sigue valiendo hasta que cambia el acceso', async () => {
    const cuenta = await crearUsuarioConClave(app.db, 'SUPERVISOR');
    const antiguo = tokenSinIat(await entrar(cuenta));
    await perfil(antiguo).expect(200);

    await editar(cuenta.id, '/clave', { clave: CLAVE_NUEVA }).expect(200);
    await perfil(antiguo).expect(401);
  });
});
