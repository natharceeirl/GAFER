import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Usuario } from './domain/usuario';
import { TokenService } from './infrastructure/token.service';
import { LoginUseCase } from './application/login.usecase';
import { UsuarioRepository } from './domain/ports/usuario.repository';
import { generarHashClave } from './domain/clave-hash';
import { AuthGuard } from './infrastructure/guards/auth.guard';
import { RolesGuard } from './infrastructure/guards/roles.guard';
import { ROLES_KEY } from './infrastructure/decorators/roles.decorator';
import { IS_PUBLIC_KEY } from './infrastructure/decorators/public.decorator';
import {
  hashUsuarioLogin,
  IntentosLogin,
  IntentosLoginRepository,
  registrarResultadoLogin,
} from './domain/intentos-login';
import { AuditoriaService } from '../shared/auditoria/auditoria.service';

const CLAVE_ADMIN = 'clave-admin-de-prueba';
const CLAVE_SUPERVISOR = 'clave-supervisor-de-prueba';
const CLAVE_TECNICO = 'clave-tecnico-de-prueba';

class UsuarioRepositoryEnMemoria implements UsuarioRepository {
  constructor(private readonly usuarios: Usuario[]) {}

  async buscarPorUsuario(usuario: string): Promise<Usuario | null> {
    return this.usuarios.find((u) => u.usuario === usuario.trim().toUpperCase()) ?? null;
  }

  async buscarPorId(id: string): Promise<Usuario | null> {
    return this.usuarios.find((u) => u.id === id) ?? null;
  }
}

class IntentosLoginEnMemoria implements IntentosLoginRepository {
  private readonly estados = new Map<string, IntentosLogin>();

  async buscarBloqueo(usuario: string): Promise<Date | null> {
    return this.estados.get(hashUsuarioLogin(usuario))?.bloqueado_hasta ?? null;
  }

  async registrarIntento(usuario: string, claveValida: boolean) {
    const hash = hashUsuarioLogin(usuario);
    const anterior = this.estados.get(hash) ?? { fallos: 0, bloqueado_hasta: null };
    const nuevo = registrarResultadoLogin(anterior, claveValida, Date.now());
    this.estados.set(hash, nuevo);
    return {
      bloqueadoHasta: nuevo.bloqueado_hasta,
      bloqueoNuevo: nuevo !== anterior && nuevo.bloqueado_hasta !== null,
    };
  }
}

describe('Autenticación y Roles (GAF-8 / Spec §12 y Decisión C10)', () => {
  let tokenService: TokenService;
  let usuarioRepo: UsuarioRepository;
  let loginUseCase: LoginUseCase;
  const auditoria = { registrarEvento: jest.fn() };

  beforeAll(async () => {
    const usuarios = [
      new Usuario('u-admin', '10000001', 'Rosa', 'Admin', 'ADMINISTRADOR', '958000001', 'R.ADMIN', await generarHashClave(CLAVE_ADMIN)),
      new Usuario('u-super', '10000002', 'Sara', 'Super', 'SUPERVISOR', '958000002', 'S.SUPER', await generarHashClave(CLAVE_SUPERVISOR)),
      new Usuario('u-tec', '10000003', 'Tomas', 'Tecnico', 'TECNICO_OPERADOR', '958000003', 'T.TECNICO', await generarHashClave(CLAVE_TECNICO)),
      new Usuario('u-sin-clave', '10000004', 'Sin', 'Clave', 'SUPERVISOR', '958000004', 'SIN.CLAVE', null),
      new Usuario('u-inactivo', '10000005', 'Ines', 'Inactiva', 'SUPERVISOR', '958000005', 'I.INACTIVA', await generarHashClave(CLAVE_SUPERVISOR), 'INACTIVO'),
    ];
    tokenService = new TokenService();
    usuarioRepo = new UsuarioRepositoryEnMemoria(usuarios);
  });

  beforeEach(() => {
    auditoria.registrarEvento.mockClear();
    loginUseCase = new LoginUseCase(
      usuarioRepo,
      tokenService,
      new IntentosLoginEnMemoria(),
      auditoria as unknown as AuditoriaService,
    );
  });

  describe('1. Entidad Usuario y Verificación de Clave', () => {
    it('verifica clave correcta e incorrecta contra el hash guardado', async () => {
      const hash = await generarHashClave('ClaveSecreta123!');
      const usuario = new Usuario(
        'u1',
        '12345678',
        'Juan',
        'Perez',
        'TECNICO_OPERADOR',
        '958123456',
        'J.PEREZ',
        hash,
        'ACTIVO',
      );

      expect(await usuario.verificarPassword('ClaveSecreta123!')).toBe(true);
      expect(await usuario.verificarPassword('ClaveErrada!')).toBe(false);
      expect(await usuario.verificarPassword('')).toBe(false);
    });

    it('un usuario sin clave guardada nunca verifica, ni con la clave vacía ni con el valor del hash', async () => {
      const sinClave = new Usuario('u1', '12345678', 'A', 'B', 'SUPERVISOR', '1', 'sin', null);
      expect(await sinClave.verificarPassword('cualquiera')).toBe(false);
      expect(await sinClave.verificarPassword('')).toBe(false);

      const hashPlano = new Usuario('u2', '12345679', 'A', 'B', 'SUPERVISOR', '1', 'plano', 'texto-plano');
      expect(await hashPlano.verificarPassword('texto-plano')).toBe(false);
    });

    it('restringe acceso a la web exclusivamente a Administrador y Supervisor', () => {
      const admin = new Usuario('u1', '12345678', 'A', 'B', 'ADMINISTRADOR', '1', 'admin', 'h');
      const superv = new Usuario('u2', '12345679', 'C', 'D', 'SUPERVISOR', '2', 'superv', 'h');
      const tecnico = new Usuario('u3', '12345670', 'E', 'F', 'TECNICO_OPERADOR', '3', 'tec', 'h');

      expect(admin.puedeAccederAWeb()).toBe(true);
      expect(superv.puedeAccederAWeb()).toBe(true);
      expect(tecnico.puedeAccederAWeb()).toBe(false);
    });
  });

  describe('2. Servicio de Tokens JWT (TokenService)', () => {
    it('genera y valida un token firmado correctamente', () => {
      const usuario = new Usuario(
        'u1',
        '10000001',
        'Roberto',
        'Salas',
        'ADMINISTRADOR',
        '958000001',
        'R.SALAS',
        'h',
      );

      const token = tokenService.generarToken(usuario);
      expect(typeof token).toBe('string');

      const payload = tokenService.verificarToken(token);
      expect(payload.usuario).toBe('R.SALAS');
      expect(payload.cargo).toBe('ADMINISTRADOR');
      expect(payload.nombreCompleto).toBe('Roberto Salas');
      expect(payload.exp).toBeGreaterThan(Date.now() / 1000);
    });

    it('rechaza tokens con firma adulterada o formato inválido', () => {
      expect(() => tokenService.verificarToken('')).toThrow(UnauthorizedException);
      expect(() => tokenService.verificarToken('token.invalido')).toThrow(UnauthorizedException);

      const tokenValido = tokenService.generarToken(
        new Usuario('u1', '1', 'A', 'B', 'SUPERVISOR', '1', 'user', 'h'),
      );
      const tokenModificado = tokenValido.slice(0, -5) + 'xxxxx';
      expect(() => tokenService.verificarToken(tokenModificado)).toThrow(UnauthorizedException);
    });
  });

  describe('2b. Secreto JWT obligatorio y expiración', () => {
    const secretoOriginal = process.env.JWT_SECRET;

    afterEach(() => {
      process.env.JWT_SECRET = secretoOriginal;
    });

    it('no arranca sin JWT_SECRET, con un mensaje que dice qué falta', () => {
      delete process.env.JWT_SECRET;
      expect(() => new TokenService()).toThrow(/JWT_SECRET/);
    });

    it('no arranca con un JWT_SECRET demasiado corto', () => {
      process.env.JWT_SECRET = 'corto';
      expect(() => new TokenService()).toThrow(/32/);
    });

    it('no arranca con el marcador de env.example aunque tenga 32 caracteres o más', () => {
      process.env.JWT_SECRET = 'CAMBIAR_por_el_resultado_de_openssl_rand_hex_32';
      expect(() => new TokenService()).toThrow(/marcador/);
      process.env.JWT_SECRET = 'CAMBIAR_cualquier_otro_texto_de_al_menos_32_caracteres';
      expect(() => new TokenService()).toThrow(/CAMBIAR_/);
    });

    it('rechaza un token vencido y uno firmado con otro secreto', () => {
      const usuario = new Usuario('u1', '1', 'A', 'B', 'SUPERVISOR', '1', 'user', null);
      const token = tokenService.generarToken(usuario);

      const ahora = Date.now();
      const spy = jest.spyOn(Date, 'now').mockReturnValue(ahora + 9 * 3600 * 1000);
      try {
        expect(() => tokenService.verificarToken(token)).toThrow(UnauthorizedException);
      } finally {
        spy.mockRestore();
      }

      process.env.JWT_SECRET = 'otro-secreto-distinto-para-pruebas-0123456789';
      expect(() => new TokenService().verificarToken(token)).toThrow(UnauthorizedException);
    });
  });

  describe('Bloqueo de inicio de sesión', () => {
    // Cada caso deriva varias claves (scrypt): con el equipo cargado supera los 5 s por defecto.
    jest.setTimeout(20_000);
    const momento = new Date('2026-01-01T00:00:00Z').getTime();
    const mensaje429 = 'Demasiados intentos fallidos. Vuelva a intentar en 15 minutos.';
    const login = (usuario = 'r.admin', clave = 'clave incorrecta', cliente: 'web' | 'mobile' = 'web') =>
      loginUseCase.ejecutar({ usuario, clave, cliente });

    async function cuatroFallos(usuario: string) {
      for (let i = 0; i < 4; i += 1) {
        await expect(login(usuario)).rejects.toMatchObject({ status: 401, message: 'Credenciales inválidas' });
      }
    }

    beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(momento));
    afterEach(() => jest.restoreAllMocks());

    it('bloquea al quinto fallo e impide entrar con la clave correcta desde ambos clientes', async () => {
      await cuatroFallos('r.admin');
      await expect(login(' R.ADMIN ', 'incorrecta', 'mobile')).rejects.toMatchObject({ status: 429, message: mensaje429 });
      await expect(login('r.admin', CLAVE_ADMIN)).rejects.toMatchObject({ status: 429, message: mensaje429 });
      await expect(login('R.ADMIN', CLAVE_ADMIN, 'mobile')).rejects.toMatchObject({ status: 429, message: mensaje429 });
      expect(auditoria.registrarEvento).toHaveBeenCalledTimes(1);
      expect(auditoria.registrarEvento).toHaveBeenCalledWith(expect.objectContaining({
        accion: 'BLOQUEAR_LOGIN',
        actorUsuario: 'ANÓNIMO',
        entidadId: 'u-admin',
      }));
    });

    it('muestra el minuto restante y permite entrar al vencer el plazo original', async () => {
      await cuatroFallos('r.admin');
      await expect(login()).rejects.toMatchObject({ status: 429 });

      jest.mocked(Date.now).mockReturnValue(momento + 15 * 60_000 - 1);
      await expect(login()).rejects.toMatchObject({ status: 429, message: /en 1 minuto\.$/ });

      jest.mocked(Date.now).mockReturnValue(momento + 15 * 60_000);
      await expect(login('r.admin', CLAVE_ADMIN)).resolves.toHaveProperty('token');
    });

    it('un ingreso correcto reinicia la cuenta de fallos consecutivos', async () => {
      await cuatroFallos('r.admin');
      await expect(login('r.admin', CLAVE_ADMIN)).resolves.toHaveProperty('token');
      await cuatroFallos('r.admin');
      await expect(login()).rejects.toMatchObject({ status: 429, message: mensaje429 });
    });

    it.each([
      { usuario: 'i.inactiva', clave: CLAVE_SUPERVISOR, mensaje: 'El usuario se encuentra inactivo' },
      { usuario: 't.tecnico', clave: CLAVE_TECNICO, mensaje: /solo tiene acceso a la aplicación móvil/ },
    ])('conserva los fallos si la clave de $usuario es correcta pero el acceso se deniega', async ({
      usuario,
      clave,
      mensaje,
    }) => {
      await cuatroFallos(usuario);
      await expect(login(usuario, clave)).rejects.toMatchObject({
        status: 403,
        message: typeof mensaje === 'string' ? mensaje : expect.stringMatching(mensaje),
      });
      await expect(login(usuario)).rejects.toMatchObject({ status: 429, message: mensaje429 });
    });

    it('conserva los fallos si no se pudo emitir el token', async () => {
      await cuatroFallos('r.admin');
      jest.spyOn(tokenService, 'generarToken').mockImplementationOnce(() => {
        throw new Error('Falló la emisión');
      });
      await expect(login('r.admin', CLAVE_ADMIN)).rejects.toThrow('Falló la emisión');
      await expect(login()).rejects.toMatchObject({ status: 429, message: mensaje429 });
    });

    it('da el mismo mensaje a un nombre de usuario inexistente', async () => {
      await cuatroFallos('desconocido');
      await expect(login(' DESCONOCIDO ')).rejects.toMatchObject({ status: 429, message: mensaje429 });
      await expect(login('desconocido', CLAVE_ADMIN)).rejects.toMatchObject({ status: 429, message: mensaje429 });
    });
  });

  describe('3. Caso de Uso de Login (LoginUseCase)', () => {
    it('autentica exitosamente al Administrador en la Web', async () => {
      const resp = await loginUseCase.ejecutar({ usuario: 'r.admin', clave: CLAVE_ADMIN, cliente: 'web' });

      expect(resp.token).toBeDefined();
      expect(resp.usuario.usuario).toBe('R.ADMIN');
      expect(resp.usuario.cargo).toBe('ADMINISTRADOR');
    });

    it('autentica exitosamente al Supervisor en la Web', async () => {
      const resp = await loginUseCase.ejecutar({ usuario: 's.super', clave: CLAVE_SUPERVISOR, cliente: 'web' });

      expect(resp.token).toBeDefined();
      expect(resp.usuario.cargo).toBe('SUPERVISOR');
    });

    it('autentica exitosamente al Técnico Operador en la App Móvil', async () => {
      const resp = await loginUseCase.ejecutar({ usuario: 't.tecnico', clave: CLAVE_TECNICO, cliente: 'mobile' });

      expect(resp.token).toBeDefined();
      expect(resp.usuario.cargo).toBe('TECNICO_OPERADOR');
    });

    it('RECHAZA al Técnico Operador si intenta ingresar desde la Web (Spec §12 / C10 / §16)', async () => {
      await expect(
        loginUseCase.ejecutar({ usuario: 't.tecnico', clave: CLAVE_TECNICO, cliente: 'web' }),
      ).rejects.toThrow(
        new ForbiddenException(
          'El rol TECNICO_OPERADOR solo tiene acceso a la aplicación móvil (decisión C10, §16)',
        ),
      );
    });

    it('rechaza usuario inexistente, clave equivocada y fila sin clave con el mismo 401 genérico', async () => {
      const intentos = [
        { usuario: 'usuario_fantasma', clave: 'cualquiera' },
        { usuario: 'r.admin', clave: 'ClaveEquivocada' },
        { usuario: 'sin.clave', clave: 'cualquiera' },
        { usuario: 'sin.clave', clave: '' },
      ];
      for (const intento of intentos) {
        await expect(loginUseCase.ejecutar({ ...intento, cliente: 'web' })).rejects.toThrow(
          new UnauthorizedException('Credenciales inválidas'),
        );
      }
    });

    it('rechaza con 403 a un usuario inactivo solo cuando la clave es correcta', async () => {
      await expect(
        loginUseCase.ejecutar({ usuario: 'i.inactiva', clave: CLAVE_SUPERVISOR, cliente: 'web' }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        loginUseCase.ejecutar({ usuario: 'i.inactiva', clave: 'incorrecta', cliente: 'web' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('4. Guards de Autenticación y Autorización (RBAC)', () => {
    let authGuard: AuthGuard;
    let rolesGuard: RolesGuard;
    let reflector: Reflector;

    const contexto = (request: object): any => ({
      getHandler: () => {},
      getClass: () => {},
      switchToHttp: () => ({ getRequest: () => request }),
    });

    /** Simula los metadatos de la ruta: si es pública y qué roles declara. */
    const rutaConMetadatos = (meta: { publica?: boolean; roles?: string[] }) =>
      jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((clave: unknown) => {
        if (clave === IS_PUBLIC_KEY) return meta.publica;
        if (clave === ROLES_KEY) return meta.roles;
        return undefined;
      });

    beforeEach(() => {
      reflector = new Reflector();
      authGuard = new AuthGuard(tokenService, reflector);
      rolesGuard = new RolesGuard(reflector);
    });

    it('AuthGuard valida encabezado Bearer y asigna req.user', async () => {
      rutaConMetadatos({ roles: ['ADMINISTRADOR'] });
      const usuario = new Usuario('u1', '1', 'A', 'B', 'ADMINISTRADOR', '1', 'user', null);
      const token = tokenService.generarToken(usuario);

      const request: any = { headers: { authorization: `Bearer ${token}` } };

      await expect(authGuard.canActivate(contexto(request))).resolves.toBe(true);
      expect(request.user.cargo).toBe('ADMINISTRADOR');
    });

    it('AuthGuard rechaza con 401 si falta encabezado, prefijo Bearer o el token es inválido', async () => {
      rutaConMetadatos({ roles: ['ADMINISTRADOR'] });

      await expect(authGuard.canActivate(contexto({ headers: {} }))).rejects.toThrow(UnauthorizedException);
      await expect(authGuard.canActivate(contexto({ headers: { authorization: 'Basic 12345' } }))).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(authGuard.canActivate(contexto({ headers: { authorization: 'Bearer basura.basura.basura' } }))).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('AuthGuard deja pasar sin token solo las rutas marcadas como públicas', async () => {
      rutaConMetadatos({ publica: true });
      const request: any = { headers: {} };

      await expect(authGuard.canActivate(contexto(request))).resolves.toBe(true);
      expect(request.user).toBeUndefined();
    });

    it('RolesGuard permite acceso cuando el rol coincide', () => {
      rutaConMetadatos({ roles: ['ADMINISTRADOR'] });

      expect(rolesGuard.canActivate(contexto({ user: { cargo: 'ADMINISTRADOR' } }))).toBe(true);
    });

    it('RolesGuard deniega acceso (403) cuando el rol no coincide', () => {
      rutaConMetadatos({ roles: ['ADMINISTRADOR'] });

      expect(() => rolesGuard.canActivate(contexto({ user: { cargo: 'SUPERVISOR' } }))).toThrow(ForbiddenException);
    });

    it('RolesGuard falla cerrado: una ruta no pública sin @Roles responde 403 aunque haya sesión', () => {
      rutaConMetadatos({});
      expect(() => rolesGuard.canActivate(contexto({ user: { cargo: 'ADMINISTRADOR' } }))).toThrow(ForbiddenException);

      rutaConMetadatos({ roles: [] });
      expect(() => rolesGuard.canActivate(contexto({ user: { cargo: 'ADMINISTRADOR' } }))).toThrow(ForbiddenException);
    });

    it('RolesGuard deniega una ruta con roles si no hay sesión', () => {
      rutaConMetadatos({ roles: ['ADMINISTRADOR'] });

      expect(() => rolesGuard.canActivate(contexto({}))).toThrow(ForbiddenException);
    });

    it('RolesGuard no exige roles en una ruta pública', () => {
      rutaConMetadatos({ publica: true });

      expect(rolesGuard.canActivate(contexto({}))).toBe(true);
    });
  });
});
