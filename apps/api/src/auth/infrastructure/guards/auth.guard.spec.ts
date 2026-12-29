import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { Usuario } from '../../domain/usuario';
import { TokenPayload } from '../../domain/ports/token.service.port';

function crearContexto(authHeader?: string): { ctx: ExecutionContext; req: Record<string, any> } {
  const req: Record<string, any> = {
    headers: authHeader ? { authorization: authHeader } : {},
  };
  const ctx = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { ctx, req };
}

describe('AuthGuard (SEC-01)', () => {
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as Reflector;
  const ahoraSeg = Math.floor(Date.now() / 1000);
  const payloadBase: TokenPayload = {
    id: 'u-1',
    dni: '12345678',
    usuario: 'TECNICO1',
    cargo: 'TECNICO_OPERADOR',
    nombreCompleto: 'Juan Pérez',
    iat: ahoraSeg,
    exp: ahoraSeg + 3600,
  };
  const tokenService = {
    generarToken: jest.fn(),
    verificarToken: jest.fn(() => payloadBase),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    tokenService.verificarToken.mockReturnValue(payloadBase);
  });

  it('permite pasar a un usuario activo cuyo rol y sesión siguen vigentes', async () => {
    const repo = {
      buscarPorUsuario: jest.fn(),
      buscarPorId: jest.fn().mockResolvedValue(
        new Usuario('u-1', '12345678', 'Juan', 'Pérez', 'TECNICO_OPERADOR', '999', 'TECNICO1', 'hash', 'ACTIVO', new Date((ahoraSeg - 60) * 1000)),
      ),
    };
    const guard = new AuthGuard(tokenService, reflector, repo);
    const { ctx, req } = crearContexto('Bearer tok');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user).toEqual(payloadBase);
  });

  it('rechaza con 401 si el usuario fue desactivado', async () => {
    const repo = {
      buscarPorUsuario: jest.fn(),
      buscarPorId: jest.fn().mockResolvedValue(
        new Usuario('u-1', '12345678', 'Juan', 'Pérez', 'TECNICO_OPERADOR', '999', 'TECNICO1', 'hash', 'INACTIVO', null),
      ),
    };
    const guard = new AuthGuard(tokenService, reflector, repo);
    const { ctx } = crearContexto('Bearer tok');
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rechaza con 401 si el rol cambió desde que se emitió el token', async () => {
    const repo = {
      buscarPorUsuario: jest.fn(),
      buscarPorId: jest.fn().mockResolvedValue(
        new Usuario('u-1', '12345678', 'Juan', 'Pérez', 'SUPERVISOR', '999', 'TECNICO1', 'hash', 'ACTIVO', null),
      ),
    };
    const guard = new AuthGuard(tokenService, reflector, repo);
    const { ctx } = crearContexto('Bearer tok');
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rechaza con 401 si se cambió la clave después de emitir el token', async () => {
    const repo = {
      buscarPorUsuario: jest.fn(),
      buscarPorId: jest.fn().mockResolvedValue(
        new Usuario('u-1', '12345678', 'Juan', 'Pérez', 'TECNICO_OPERADOR', '999', 'TECNICO1', 'hash', 'ACTIVO', new Date((ahoraSeg + 120) * 1000)),
      ),
    };
    const guard = new AuthGuard(tokenService, reflector, repo);
    const { ctx } = crearContexto('Bearer tok');
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it.each([
    { caso: 'emitido 1 ms antes del cambio', iat: 1_800_000_000.499, vale: false },
    { caso: 'emitido en el mismo instante del cambio', iat: 1_800_000_000.5, vale: true },
    { caso: 'emitido después, en el mismo segundo', iat: 1_800_000_000.501, vale: true },
    { caso: 'sin fecha de emisión (anterior a este control)', iat: undefined, vale: false },
  ])('tras un cambio de acceso, un token $caso: vale = $vale', async ({ iat, vale }) => {
    tokenService.verificarToken.mockReturnValue({ ...payloadBase, iat });
    const usuario = new Usuario('u-1', '12345678', 'Juan', 'Pérez', 'TECNICO_OPERADOR', '999', 'TECNICO1', 'hash', 'ACTIVO', new Date(1_800_000_000_500));
    const guard = new AuthGuard(tokenService, reflector, { buscarPorUsuario: jest.fn(), buscarPorId: jest.fn().mockResolvedValue(usuario) });
    const resultado = guard.canActivate(crearContexto('Bearer tok').ctx);
    if (vale) await expect(resultado).resolves.toBe(true);
    else await expect(resultado).rejects.toMatchObject({ response: { codigo: 'ACCESO_ACTUALIZADO', statusCode: 401 } });
  });

  it('rechaza con 401 si el usuario ya no existe', async () => {
    const repo = {
      buscarPorUsuario: jest.fn(),
      buscarPorId: jest.fn().mockResolvedValue(null),
    };
    const guard = new AuthGuard(tokenService, reflector, repo);
    const { ctx } = crearContexto('Bearer tok');
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });
});
