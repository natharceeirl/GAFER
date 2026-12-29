import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { LoginIpRateLimitGuard } from './login-ip-rate-limit.guard';

function contextoDe(ip: string, forwarded?: string): { ctx: ExecutionContext; setHeader: jest.Mock } {
  const setHeader = jest.fn();
  const ctx = {
    switchToHttp: () => ({
      getRequest: () => ({
        ip,
        headers: forwarded ? { 'x-forwarded-for': forwarded } : {},
      }),
      getResponse: () => ({ setHeader }),
    }),
  } as unknown as ExecutionContext;
  return { ctx, setHeader };
}

describe('LoginIpRateLimitGuard (SEC-03)', () => {
  const origMax = process.env.AUTH_LOGIN_IP_MAX_INTENTOS;
  const origWin = process.env.AUTH_LOGIN_IP_VENTANA_MS;

  afterEach(() => {
    if (origMax === undefined) delete process.env.AUTH_LOGIN_IP_MAX_INTENTOS;
    else process.env.AUTH_LOGIN_IP_MAX_INTENTOS = origMax;
    if (origWin === undefined) delete process.env.AUTH_LOGIN_IP_VENTANA_MS;
    else process.env.AUTH_LOGIN_IP_VENTANA_MS = origWin;
  });

  it('bloquea con 429 y Retry-After al superar el máximo de intentos por IP', () => {
    process.env.AUTH_LOGIN_IP_MAX_INTENTOS = '3';
    process.env.AUTH_LOGIN_IP_VENTANA_MS = '60000';
    const guard = new LoginIpRateLimitGuard();

    expect(guard.canActivate(contextoDe('10.0.0.1').ctx)).toBe(true);
    expect(guard.canActivate(contextoDe('10.0.0.1').ctx)).toBe(true);
    expect(guard.canActivate(contextoDe('10.0.0.1').ctx)).toBe(true);

    const { ctx, setHeader } = contextoDe('10.0.0.1');
    try {
      guard.canActivate(ctx);
      fail('Debió lanzar 429');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect(setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
    }

    // Otra IP no queda bloqueada.
    expect(guard.canActivate(contextoDe('10.0.0.2').ctx)).toBe(true);
  });

  it('ignora X-Forwarded-For falsificado y usa req.ip resuelto por el proxy confiable', () => {
    process.env.AUTH_LOGIN_IP_MAX_INTENTOS = '2';
    process.env.AUTH_LOGIN_IP_VENTANA_MS = '60000';
    const guard = new LoginIpRateLimitGuard();

    expect(guard.canActivate(contextoDe('203.0.113.10', '1.1.1.1').ctx)).toBe(true);
    expect(guard.canActivate(contextoDe('203.0.113.10', '2.2.2.2').ctx)).toBe(true);
    expect(() => guard.canActivate(contextoDe('203.0.113.10', '3.3.3.3').ctx)).toThrow(HttpException);
  });

  it('se desactiva cuando AUTH_LOGIN_IP_MAX_INTENTOS=0', () => {
    process.env.AUTH_LOGIN_IP_MAX_INTENTOS = '0';
    const guard = new LoginIpRateLimitGuard();
    for (let i = 0; i < 10; i++) {
      expect(guard.canActivate(contextoDe('10.0.0.9').ctx)).toBe(true);
    }
  });
});
