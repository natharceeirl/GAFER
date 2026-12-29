import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { CodigoSesionTerminada } from '@gafer/contracts';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  TOKEN_SERVICE,
  TokenServicePort,
} from '../../domain/ports/token.service.port';
import {
  USUARIO_REPOSITORY,
  UsuarioRepository,
} from '../../domain/ports/usuario.repository';

/** 401 con el código y el mensaje que la web muestra al volver al ingreso. */
function sesionTerminada(codigo: CodigoSesionTerminada, message: string): UnauthorizedException {
  return new UnauthorizedException({ statusCode: HttpStatus.UNAUTHORIZED, error: 'Unauthorized', message, codigo });
}

/** Un token sin `iat` es anterior a este control: vale hasta que cambie el acceso de la persona. */
function emitidaAntesDe(iat: number | undefined, validaDesde: Date | null): boolean {
  if (!validaDesde) return false;
  return iat === undefined || Math.round(iat * 1000) < validaDesde.getTime();
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(TOKEN_SERVICE)
    private readonly tokenService: TokenServicePort,
    private readonly reflector: Reflector,
    @Optional()
    @Inject(USUARIO_REPOSITORY)
    private readonly usuarioRepository?: UsuarioRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const esPublica = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (esPublica) return true;

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers['authorization'];

    if (!authHeader || typeof authHeader !== 'string') {
      throw new UnauthorizedException('Encabezado de autorización ausente');
    }

    const [tipo, token] = authHeader.split(' ');
    if (tipo !== 'Bearer' || !token) {
      throw new UnauthorizedException('Formato de autorización inválido. Debe ser Bearer <token>');
    }

    const payload = this.tokenService.verificarToken(token);

    if (this.usuarioRepository) {
      const usuario = await this.usuarioRepository.buscarPorId(payload.id);
      if (!usuario) {
        throw new UnauthorizedException('La sesión ya no es válida: usuario no encontrado');
      }
      if (usuario.estado !== 'ACTIVO') {
        throw sesionTerminada('USUARIO_DESACTIVADO', 'Su usuario fue desactivado. Comuníquese con el Administrador.');
      }
      if (usuario.cargo !== payload.cargo || emitidaAntesDe(payload.iat, usuario.sesionValidaDesde)) {
        throw sesionTerminada(
          'ACCESO_ACTUALIZADO',
          'Su acceso fue actualizado. Ingrese nuevamente; si le cambiaron la contraseña, use la nueva.',
        );
      }
    }

    request.user = payload;
    return true;
  }
}
