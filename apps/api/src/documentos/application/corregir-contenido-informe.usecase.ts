import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { CorreccionContenidoInforme, EdicionContenidoInforme } from '@gafer/contracts';
import {
  aplicarCorrecciones,
  type CatalogoCorreccion,
  construirCorrecciones,
  contenidoEditable,
  CorreccionNoPermitidaError,
  diferencias,
  exigirCorreccionPermitida,
  motivoNoCorregible,
  ReferenciaCatalogoInvalidaError,
  RolSinCorreccionError,
} from '../domain/correccion-contenido';
import type { ActorDocumento } from '../domain/documento';
import {
  BASE_CONTENIDO_INFORME,
  BaseContenidoInformePort,
  CORRECCION_CONTENIDO_REPOSITORY,
  CorreccionContenidoRepository,
  DocumentoCorregible,
} from '../domain/ports/correccion-contenido.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';
import { VERIFICADOR_CLAVE_SUPERVISOR, type VerificadorClaveSupervisor } from '../domain/ports/verificador-clave-supervisor.port';
import { LIMITE_CONFIRMACION_CLAVE, type LimiteConfirmacionClave } from '../domain/ports/limite-confirmacion-clave.port';
import { minutosDeBloqueo } from '../../auth/domain/intentos-login';

function conInspeccion(documento: DocumentoCorregible | null): DocumentoCorregible & { inspeccionId: string } {
  if (!documento) throw new NotFoundException('Documento no encontrado');
  if (!documento.inspeccionId) throw new NotFoundException('El documento no tiene una inspección vinculada');
  return documento as DocumentoCorregible & { inspeccionId: string };
}

/** Lo que muestra el formulario de corrección: valores vigentes, opciones del catálogo e historial de correcciones. */
@Injectable()
export class LeerEdicionContenidoUseCase {
  constructor(
    @Inject(CORRECCION_CONTENIDO_REPOSITORY) private readonly repo: CorreccionContenidoRepository,
    @Inject(BASE_CONTENIDO_INFORME) private readonly datos: BaseContenidoInformePort,
  ) {}

  async ejecutar(id: string): Promise<EdicionContenidoInforme> {
    const documento = conInspeccion(await this.repo.documento(id));
    const [{ correcciones, version }, base, historial] = await Promise.all([
      this.repo.correcciones(id),
      this.datos.baseContenido(documento.inspeccionId),
      this.repo.historial(id),
    ]);
    const motivo = motivoNoCorregible(documento);
    const catalogo = motivo ? { insumos: [], equipos: [], personal: [] } : await this.repo.catalogo(documento.inspeccionId);
    return {
      version,
      editable: motivo === null,
      motivoNoEditable: motivo,
      valores: contenidoEditable(aplicarCorrecciones(base, correcciones)),
      opciones: {
        insumos: catalogo.insumos.map(({ id, nombre, unidad, concentracion }) => ({ id, nombre, unidad: unidad ?? null, concentracion: concentracion ?? null })),
        equipos: catalogo.equipos.map(({ id, nombre }) => ({ id, nombre })),
        personal: catalogo.personal.map(({ id, nombre, cargo }) => ({ id, nombre, cargo: cargo ?? null })),
        // §13: opciones vigentes de los catálogos de texto editables.
        ...opcionesDeTexto(catalogo.textos),
      },
      correcciones: historial,
    };
  }
}

/**
 * Spec §4: enviado a revisión, el Administrador o el Supervisor complementa o corrige el informe antes de aprobarlo
 * (también si está observado o reabierto). Lo registrado en campo no se toca: las correcciones se guardan aparte y el
 * PDF las imprime. Cada guardado deja un evento de auditoría por campo (quién, cuándo, valor anterior y nuevo, y quién
 * autorizó si el informe aprobado se reabrió). La versión leída evita que dos personas se pisen sin saberlo (409).
 */
@Injectable()
export class CorregirContenidoInformeUseCase {
  constructor(
    @Inject(CORRECCION_CONTENIDO_REPOSITORY) private readonly repo: CorreccionContenidoRepository,
    @Inject(BASE_CONTENIDO_INFORME) private readonly datos: BaseContenidoInformePort,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
    private readonly lectura: LeerEdicionContenidoUseCase,
    @Optional() @Inject(VERIFICADOR_CLAVE_SUPERVISOR) private readonly verificador?: VerificadorClaveSupervisor,
    @Optional() @Inject(LIMITE_CONFIRMACION_CLAVE) private readonly limite?: LimiteConfirmacionClave,
  ) {}

  async ejecutar(id: string, actor: ActorDocumento, solicitud: CorreccionContenidoInforme): Promise<EdicionContenidoInforme> {
    if (actor.rol === 'SUPERVISOR' && this.verificador) await this.confirmarClave(id, actor, solicitud.claveConfirmacion);
    await this.transaccion.ejecutar(async (contexto) => {
      const documento = conInspeccion(await this.repo.documento(id, contexto));
      traducir(() => exigirCorreccionPermitida(documento, actor.rol));
      const { correcciones, version } = await this.repo.correcciones(id, contexto);
      if (solicitud.version !== version) {
        throw new ConflictException(
          'Otra persona guardó cambios en el contenido mientras usted editaba. Recargue el informe y vuelva a aplicar sus correcciones.',
        );
      }
      const { cambios } = solicitud;
      const base = await this.datos.baseContenido(documento.inspeccionId);
      const usaCatalogo = Boolean(cambios.insumos || cambios.equipos || cambios.personal || cambios.metodos || cambios.diagnostico);
      const catalogo = usaCatalogo ? await this.repo.catalogo(documento.inspeccionId) : { insumos: [], equipos: [], personal: [] };
      const nuevas = traducir(() => construirCorrecciones(base, correcciones, cambios, catalogo, new Date()));
      const cambiados = diferencias(
        contenidoEditable(aplicarCorrecciones(base, correcciones)),
        contenidoEditable(aplicarCorrecciones(base, nuevas)),
        contenidoEditable(base),
      );
      if (cambiados.length === 0) return;
      const siguiente = version + 1;
      await this.repo.guardar(id, { correcciones: nuevas, version: siguiente }, actor, contexto);
      await this.repo.registrar(id, {
        actor,
        diferencias: cambiados,
        version: siguiente,
        estadoDocumento: documento.estado,
        autorizadoPor: await this.repo.reaperturaVigente(id, contexto),
      }, contexto);
    });
    return this.lectura.ejecutar(id);
  }

  /**
   * El Supervisor confirma su contraseña para guardar (spec §12). Como en el inicio de sesión, 5 fallos seguidos lo
   * bloquean 15 minutos (429) y cada fallo queda en la auditoría: la confirmación no sirve para adivinar contraseñas.
   */
  private async confirmarClave(documentoId: string, actor: ActorDocumento, clave: string | undefined): Promise<void> {
    if (!clave) throw new ForbiddenException('Confirme su contraseña de Supervisor para guardar correcciones.');
    const usuarioId = actor.id;
    if (!usuarioId) throw new ForbiddenException('La contraseña de Supervisor es incorrecta.');
    // El intento se cuenta antes de verificar: con solicitudes simultáneas no se prueban más contraseñas que el límite.
    const reserva = await this.limite?.reservar(usuarioId);
    const minutos = minutosDeBloqueo(reserva?.bloqueadoHasta ?? null);
    if (reserva && !reserva.permitida) throw errorDeBloqueo(minutos);
    const correcta = await this.verificador!.verificar(usuarioId, clave);
    if (reserva) await this.limite!.resolver({ ...actor, id: usuarioId }, correcta, documentoId, reserva);
    if (correcta) return;
    if (minutos > 0) throw errorDeBloqueo(minutos);
    throw new ForbiddenException('La contraseña de Supervisor es incorrecta.');
  }
}

function errorDeBloqueo(minutos: number): HttpException {
  const unidad = minutos === 1 ? 'minuto' : 'minutos';
  return new HttpException(
    `Demasiadas confirmaciones de contraseña incorrectas. Vuelva a intentar en ${minutos} ${unidad}.`,
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

function opcionesDeTexto(textos: CatalogoCorreccion['textos']): Partial<EdicionContenidoInforme['opciones']> {
  if (!textos) return {};
  const de = (id: keyof NonNullable<CatalogoCorreccion['textos']>) => textos[id] ?? [];
  return {
    metodos: de('metodos-aplicacion'),
    estadosGenerales: de('estados-generales'),
    nivelesInfestacion: de('niveles-infestacion'),
    tiposInfestacion: de('tipos-infestacion'),
    hallazgos: de('hallazgos'),
    accionesCorrectivas: de('acciones-correctivas'),
    observaciones: de('observaciones'),
    recomendaciones: de('recomendaciones'),
  };
}

function traducir<T>(accion: () => T): T {
  try {
    return accion();
  } catch (error) {
    if (error instanceof RolSinCorreccionError) throw new ForbiddenException(error.message);
    if (error instanceof CorreccionNoPermitidaError) throw new ConflictException(error.message);
    if (error instanceof ReferenciaCatalogoInvalidaError) throw new BadRequestException(error.message);
    throw error;
  }
}
