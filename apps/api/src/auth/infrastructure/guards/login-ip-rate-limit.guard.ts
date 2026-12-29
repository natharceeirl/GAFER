import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

const DEFAULT_MAX_INTENTOS = 20;
const DEFAULT_VENTANA_MS = 15 * 60 * 1000;
const MAX_ENTRADAS_IP = 5_000;

function leerEnteroPositivo(valor: string | undefined, porDefecto: number): number {
  if (valor === undefined || valor.trim() === '') return porDefecto;
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : porDefecto;
}

function extraerIp(req: any): string {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return String(req?.ip || req?.socket?.remoteAddress || 'desconocida');
}

/**
 * Limitador de intentos de login por IP (SEC-03) complementario al bloqueo por usuario (migraciones 024/025).
 * Usa una ventana deslizante acotada en RAM sin dependencias externas.
 * Configurar `AUTH_LOGIN_IP_MAX_INTENTOS=0` lo desactiva (p. ej. si el proxy aplica su propio límite).
 */
@Injectable()
export class LoginIpRateLimitGuard implements CanActivate {
  private readonly intentosPorIp = new Map<string, number[]>();

  canActivate(context: ExecutionContext): boolean {
    const maxIntentos = leerEnteroPositivo(process.env.AUTH_LOGIN_IP_MAX_INTENTOS, DEFAULT_MAX_INTENTOS);
    if (maxIntentos === 0) return true;

    const ventanaMs = leerEnteroPositivo(process.env.AUTH_LOGIN_IP_VENTANA_MS, DEFAULT_VENTANA_MS) || DEFAULT_VENTANA_MS;
    const ahora = Date.now();
    const limite = ahora - ventanaMs;
    const req = context.switchToHttp().getRequest();
    const ip = extraerIp(req);

    this.limpiarSiExcede(limite);

    const marcas = (this.intentosPorIp.get(ip) ?? []).filter((ts) => ts > limite);
    if (marcas.length >= maxIntentos) {
      const esperaMs = Math.max(1_000, marcas[0] + ventanaMs - ahora);
      const minutos = Math.ceil(esperaMs / 60_000);
      const res = context.switchToHttp().getResponse();
      if (res?.setHeader) {
        res.setHeader('Retry-After', String(Math.ceil(esperaMs / 1000)));
      }
      throw new HttpException(
        `Demasiados intentos de inicio de sesión desde esta conexión. Intente nuevamente en ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    marcas.push(ahora);
    this.intentosPorIp.set(ip, marcas);
    return true;
  }

  private limpiarSiExcede(limite: number): void {
    if (this.intentosPorIp.size < MAX_ENTRADAS_IP) return;
    for (const [ip, marcas] of this.intentosPorIp.entries()) {
      const vigentes = marcas.filter((ts) => ts > limite);
      if (vigentes.length === 0) {
        this.intentosPorIp.delete(ip);
      } else {
        this.intentosPorIp.set(ip, vigentes);
      }
    }
    while (this.intentosPorIp.size >= MAX_ENTRADAS_IP) {
      const primera = this.intentosPorIp.keys().next().value;
      if (primera === undefined) break;
      this.intentosPorIp.delete(primera);
    }
  }
}
