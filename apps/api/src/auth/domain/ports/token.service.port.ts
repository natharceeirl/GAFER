import { CargoPersonal } from '@gafer/contracts';
import { Usuario } from '../usuario';

export interface TokenPayload {
  id: string;
  dni: string;
  usuario: string;
  cargo: CargoPersonal;
  nombreCompleto: string;
  /** Emisión, en segundos con decimales (RFC 7519 lo admite): dos sesiones del mismo segundo se distinguen. */
  iat?: number;
  exp: number;
}

export interface TokenServicePort {
  /** `emitidoEn` (ms): momento desde el que vale la sesión; por defecto, ahora. */
  generarToken(usuario: Usuario, emitidoEn?: number): string;
  verificarToken(token: string): TokenPayload;
}

export const TOKEN_SERVICE = Symbol('TOKEN_SERVICE');
