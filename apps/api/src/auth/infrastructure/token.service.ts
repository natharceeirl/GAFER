import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import { TokenPayload, TokenServicePort } from '../domain/ports/token.service.port';
import { Usuario } from '../domain/usuario';

const SECRETO_LARGO_MINIMO = 32;
/** Prefijo de los valores de ejemplo de infra/prod/env.example: nunca es un secreto real. */
const PREFIJO_MARCADOR = 'CAMBIAR_';

@Injectable()
export class TokenService implements TokenServicePort {
  private readonly secretKey: string;

  constructor() {
    this.secretKey = TokenService.leerSecreto();
  }

  private static leerSecreto(): string {
    const secreto = process.env.JWT_SECRET;
    if (!secreto) {
      throw new Error(
        'Falta la variable de entorno JWT_SECRET: la API no arranca sin un secreto para firmar los tokens. ' +
          'Define una cadena aleatoria de al menos 32 caracteres (ver la sección "Variables obligatorias de la API" del README).',
      );
    }
    if (secreto.length < SECRETO_LARGO_MINIMO) {
      throw new Error(
        `JWT_SECRET es demasiado corto: debe tener al menos ${SECRETO_LARGO_MINIMO} caracteres.`,
      );
    }
    if (secreto.startsWith(PREFIJO_MARCADOR)) {
      throw new Error(
        `JWT_SECRET conserva un marcador de env.example (empieza con "${PREFIJO_MARCADOR}"): ` +
          'reemplácelo por un secreto aleatorio, por ejemplo el resultado de `openssl rand -hex 32`.',
      );
    }
    return secreto;
  }

  generarToken(usuario: Usuario, emitidoEn: number = Date.now()): string {
    const header = { alg: 'HS256', typ: 'JWT' };
    const exp = Math.floor(emitidoEn / 1000) + 8 * 3600; // 8 horas de validez

    const payload: TokenPayload = {
      id: usuario.id,
      dni: usuario.dni,
      usuario: usuario.usuario,
      cargo: usuario.cargo,
      nombreCompleto: usuario.nombreCompleto,
      iat: emitidoEn / 1000,
      exp,
    };

    const headerB64 = Buffer.from(JSON.stringify(header)).toString('base64url');
    const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto
      .createHmac('sha256', this.secretKey)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    return `${headerB64}.${payloadB64}.${signature}`;
  }

  verificarToken(token: string): TokenPayload {
    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException('Token de autenticación ausente o inválido');
    }

    const partes = token.split('.');
    if (partes.length !== 3) {
      throw new UnauthorizedException('Estructura de token inválida');
    }

    const [headerB64, payloadB64, signature] = partes;

    const signatureEsperada = crypto
      .createHmac('sha256', this.secretKey)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    const firmaRecibida = Buffer.from(signature);
    const firmaEsperada = Buffer.from(signatureEsperada);
    // timingSafeEqual lanza si las longitudes difieren; una firma de otro largo es simplemente inválida (401, no 500).
    if (firmaRecibida.length !== firmaEsperada.length || !crypto.timingSafeEqual(firmaRecibida, firmaEsperada)) {
      throw new UnauthorizedException('Firma de token inválida');
    }

    try {
      const payloadJson = Buffer.from(payloadB64, 'base64url').toString('utf-8');
      const payload: TokenPayload = JSON.parse(payloadJson);

      const ahora = Math.floor(Date.now() / 1000);
      if (payload.exp && payload.exp < ahora) {
        throw new UnauthorizedException('La sesión ha expirado');
      }

      return payload;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Error al decodificar la sesión');
    }
  }
}
