import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { LoginRequest, LoginResponse } from '@gafer/contracts';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { verificarContraHashFicticio } from '../domain/clave-hash';
import { Usuario } from '../domain/usuario';
import {
  hashUsuarioLogin,
  INTENTOS_LOGIN_REPOSITORY,
  IntentosLoginRepository,
  minutosDeBloqueo,
} from '../domain/intentos-login';
import {
  UsuarioRepository,
  USUARIO_REPOSITORY,
} from '../domain/ports/usuario.repository';
import {
  TokenServicePort,
  TOKEN_SERVICE,
} from '../domain/ports/token.service.port';

@Injectable()
export class LoginUseCase {
  constructor(
    @Inject(USUARIO_REPOSITORY)
    private readonly usuarioRepo: UsuarioRepository,
    @Inject(TOKEN_SERVICE)
    private readonly tokenService: TokenServicePort,
    @Inject(INTENTOS_LOGIN_REPOSITORY)
    private readonly intentosLogin: IntentosLoginRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  async ejecutar(dto: LoginRequest): Promise<LoginResponse> {
    const minutos = minutosDeBloqueo(await this.intentosLogin.buscarBloqueo(dto.usuario));
    if (minutos > 0) throw this.errorDeBloqueo(minutos);

    // La sesión se fecha antes de leer a la persona: si su contraseña cambia mientras se comprueba, no sobrevive al cambio.
    const emitidoEn = Date.now();
    const usuario = await this.usuarioRepo.buscarPorUsuario(dto.usuario);

    // Siempre se calcula un hash (aunque el usuario no exista o no tenga clave) para que el tiempo
    // de respuesta y el mensaje de error no revelen si el usuario existe.
    const claveValida = usuario?.tieneClave()
      ? await usuario.verificarPassword(dto.clave)
      : await verificarContraHashFicticio(dto.clave);

    const accesoDenegado = usuario && claveValida ? this.verificarAcceso(usuario, dto.cliente || 'web') : null;
    const token = usuario && claveValida && !accesoDenegado ? this.tokenService.generarToken(usuario, emitidoEn) : null;

    // Una clave válida con acceso denegado respeta el bloqueo sin reiniciar el contador.
    const { bloqueadoHasta, bloqueoNuevo } = accesoDenegado
      ? { bloqueadoHasta: await this.intentosLogin.buscarBloqueo(dto.usuario), bloqueoNuevo: false }
      : await this.intentosLogin.registrarIntento(dto.usuario, token !== null);
    const minutosRestantes = minutosDeBloqueo(bloqueadoHasta);
    if (bloqueoNuevo) {
      await this.auditoria.registrarEvento({
        actorUsuario: 'ANÓNIMO',
        actorRol: 'ANONIMO',
        modulo: 'AUTH',
        accion: 'BLOQUEAR_LOGIN',
        entidad: 'auth_intentos_login',
        entidadId: usuario?.id ?? hashUsuarioLogin(dto.usuario),
        payloadNuevo: { bloqueadoHasta },
      });
    }
    if (minutosRestantes > 0) throw this.errorDeBloqueo(minutosRestantes);

    if (accesoDenegado) throw accesoDenegado;
    if (!usuario || token === null) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    return {
      token,
      usuario: {
        id: usuario.id,
        dni: usuario.dni,
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        cargo: usuario.cargo,
        usuario: usuario.usuario,
      },
    };
  }

  private verificarAcceso(usuario: Usuario, cliente: LoginRequest['cliente']): ForbiddenException | null {
    if (usuario.estado !== 'ACTIVO') return new ForbiddenException('El usuario se encuentra inactivo');

    // Regla de Negocio C10 / Spec §12 y §16.
    if (cliente === 'web' && !usuario.puedeAccederAWeb()) {
      return new ForbiddenException(
        'El Técnico Operador solo tiene acceso a la aplicación móvil. Ingrese desde la app.',
      );
    }
    return null;
  }

  private errorDeBloqueo(minutos: number): HttpException {
    const unidad = minutos === 1 ? 'minuto' : 'minutos';
    return new HttpException(
      `Demasiados intentos fallidos. Vuelva a intentar en ${minutos} ${unidad}.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
