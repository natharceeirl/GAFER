import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  TOKEN_SERVICE,
  TokenServicePort,
} from '../../domain/ports/token.service.port';
import {
  USUARIO_REPOSITORY,
  UsuarioRepository,
} from '../../domain/ports/usuario.repository';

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
        throw new UnauthorizedException('La sesión ha sido revocada: el usuario está inactivo');
      }
      if (usuario.cargo !== payload.cargo) {
        throw new UnauthorizedException('La sesión ha expirado por cambio de rol o permisos');
      }
      if (usuario.sesionValidaDesde) {
        const validoDesdeSeg = Math.floor(usuario.sesionValidaDesde.getTime() / 1000);
        // Margen de 1 s para evitar falsos rechazos si el token se emite en el mismo segundo que la actualización.
        if (payload.iat === undefined || payload.iat < validoDesdeSeg - 1) {
          throw new UnauthorizedException('La sesión ha sido revocada por cambio de credenciales');
        }
      }
    }

    request.user = payload;
    return true;
  }
}
