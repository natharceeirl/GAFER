import {
  Body,
  Controller,
  BadRequestException,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RegistrarInspeccionUseCase } from '../application/registrar-inspeccion.usecase';
import { CerrarInspeccionUseCase } from '../application/cerrar-inspeccion.usecase';
import { ObtenerInspeccionUseCase } from '../application/obtener-inspeccion.usecase';
import {
  ApiCrearInspeccionDoc,
  ApiCerrarInspeccionDoc,
  ApiObtenerInspeccionPorIdDoc,
  ApiConsultarInspeccionDoc,
  ApiConsultarAuditoriaDoc,
  ApiSincronizarInspeccionDoc,
  ApiListarMisServiciosDoc,
  ApiSolicitarCorreccionDoc,
  ApiObtenerDatosCorreccionDoc,
} from './operaciones.controller.doc';
import { SincronizarInspeccionUseCase } from '../application/sincronizar-inspeccion.usecase';
import { ObtenerDatosCorreccionUseCase } from '../application/obtener-datos-correccion.usecase';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { Optional } from '@nestjs/common';
import {
  CerrarInspeccionDto,
  CrearInspeccionDto,
  SincronizarLoteDto,
  SolicitudCorreccionDto,
} from './dto/operaciones.dto';
import { CODIGOS_RECHAZO_OPERACION, type ObservacionInspeccion } from '@gafer/contracts';
import { rechazoOperacion } from '../application/rechazos-operacion';
import { Inspeccion } from '../domain/inspeccion';
import { OBSERVACION_INSPECCION, ObservacionInspeccionPort } from '../domain/ports/observacion-inspeccion.port';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';

/**
 * Un técnico solo debe ver lo necesario de sus servicios: el snapshot trae el personal con DNI de todos los
 * participantes, y ese dato no sale hacia el técnico.
 */
function ocultarDniDelSnapshot(snapshot: Record<string, unknown>): Record<string, unknown> {
  const personal = snapshot.personal;
  if (!Array.isArray(personal)) return snapshot;
  return {
    ...snapshot,
    personal: personal.map((p) => {
      if (p && typeof p === 'object') {
        const { dni: _dni, ...resto } = p as Record<string, unknown>;
        return resto;
      }
      return p;
    }),
  };
}

/** El snapshot tal como lo ve quien consulta: sin el DNI del personal si es un técnico. */
function snapshotPara(snapshot: Record<string, unknown>, user: TokenPayload | undefined): Record<string, unknown> {
  return user?.cargo === 'TECNICO_OPERADOR' ? ocultarDniDelSnapshot(snapshot) : snapshot;
}

@ApiTags('Operaciones')
@ApiBearerAuth()
@Controller('operaciones/inspecciones')
export class OperacionesController {
  constructor(
    private readonly registrarInspeccion: RegistrarInspeccionUseCase,
    private readonly cerrarInspeccion: CerrarInspeccionUseCase,
    private readonly obtenerInspeccion: ObtenerInspeccionUseCase,
    @Optional()
    private readonly auditoriaService?: AuditoriaService,
    @Optional()
    private readonly sincronizarInspeccion?: SincronizarInspeccionUseCase,
    @Optional()
    @Inject(OBSERVACION_INSPECCION)
    private readonly observaciones?: ObservacionInspeccionPort,
    @Optional()
    private readonly datosCorreccion?: ObtenerDatosCorreccionUseCase,
  ) {}

  /** GAF-48: motivo de la devolución de las inspecciones OBSERVADO (las demás no figuran en el mapa). */
  private async observacionesDe(inspecciones: Inspeccion[]): Promise<Map<string, ObservacionInspeccion>> {
    const observadas = inspecciones.filter((i) => i.getEstado() === 'OBSERVADO').map((i) => i.id);
    if (!this.observaciones || observadas.length === 0) return new Map();
    return this.observaciones.observacionesDe(observadas);
  }

  /** `null` salvo que la inspección esté OBSERVADO (devuelta al técnico). */
  private async observacionDe(inspeccion: Inspeccion): Promise<ObservacionInspeccion | null> {
    return (await this.observacionesDe([inspeccion])).get(inspeccion.id) ?? null;
  }

  @Post()
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiCrearInspeccionDoc()
  async crear(@Body() dto: CrearInspeccionDto, @UsuarioActual() user?: TokenPayload) {
    // El técnico que abre (o se une a) la inspección queda como participante: así puede consultarla y sincronizar.
    const participante =
      user?.cargo === 'TECNICO_OPERADOR' ? { id: user.id, nombre: user.nombreCompleto || user.usuario } : undefined;
    const inspeccion = await this.registrarInspeccion.ejecutar(dto.servicioId, {
      ...(participante ? { participante } : {}),
      ...(dto.visitaId ? { visitaId: dto.visitaId } : {}),
    });
    return {
      id: inspeccion.id,
      servicioId: inspeccion.servicioId,
      visitaId: inspeccion.visitaId,
      codigoInspeccion: inspeccion.codigoInspeccion,
      estado: inspeccion.getEstado(),
      versionSync: inspeccion.getVersionSync(),
    };
  }

  private verificarPermisoTecnico(
    inspeccion: { tecnicosParticipantes: Array<{ id: string; nombre: string }> },
    user: TokenPayload | undefined,
    mensaje: string,
  ): void {
    if (user && user.cargo === 'TECNICO_OPERADOR') {
      const esParticipante = inspeccion.tecnicosParticipantes.some(
        (t) => t.id === user.id,
      );
      if (!esParticipante) {
        throw rechazoOperacion(403, CODIGOS_RECHAZO_OPERACION.NO_PARTICIPA, mensaje);
      }
    }
  }

  @Get()
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiConsultarInspeccionDoc()
  async consultar(
    @Query('servicioId') servicioId?: string,
    @UsuarioActual() user?: TokenPayload,
    @Query('visitaId', new ParseUUIDPipe({ optional: true })) visitaId?: string,
  ) {
    if (!servicioId) {
      return null;
    }
    const inspeccion = await this.obtenerInspeccion.ejecutarPorServicioId(servicioId, visitaId);
    if (!inspeccion) {
      return null;
    }

    // GAF-104: el técnico operador solo consulta inspecciones donde participa. Sin visita (atención en sede) el
    // borrador abierto del servicio puede ser de otro técnico: no se revela y tampoco bloquea al que consulta (null).
    if (!visitaId && user?.cargo === 'TECNICO_OPERADOR' && !inspeccion.participa(user.id)) {
      return null;
    }
    this.verificarPermisoTecnico(
      inspeccion,
      user,
      'No tiene permisos para consultar servicios de otros técnicos',
    );

    return {
      id: inspeccion.id,
      servicioId: inspeccion.servicioId,
      visitaId: inspeccion.visitaId,
      codigoInspeccion: inspeccion.codigoInspeccion,
      estado: inspeccion.getEstado(),
      versionSync: inspeccion.getVersionSync(),
      fechaEjecucion: inspeccion.fechaEjecucion,
      horaInicio: inspeccion.horaInicio,
      horaFin: inspeccion.horaFin,
      tecnicosParticipantes: inspeccion.tecnicosParticipantes,
      snapshotCatalogos: snapshotPara(inspeccion.getSnapshot(), user),
      observacion: await this.observacionDe(inspeccion),
    };
  }

  @Get('solicitudes-correccion')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  async listarSolicitudesCorreccion() {
    if (!this.auditoriaService) return [];
    return this.auditoriaService.listarSolicitudesCorreccion();
  }

  @Get('mis-servicios')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiListarMisServiciosDoc()
  async listarMisServicios(@UsuarioActual() user?: TokenPayload) {
    const inspecciones =
      user?.cargo === 'TECNICO_OPERADOR'
        ? await this.obtenerInspeccion.ejecutarPorTecnico(user.id)
        : await this.obtenerInspeccion.ejecutarTodas();

    // Cerradas, y las devueltas al técnico para corregir (OBSERVADO, GAF-48) con el motivo de la devolución.
    const visibles = inspecciones.filter((insp) => insp.getEstado() === 'CERRADO' || insp.getEstado() === 'OBSERVADO');
    const observaciones = await this.observacionesDe(visibles);
    return visibles
      .map((insp) => {
        const snapshot = snapshotPara(insp.getSnapshot(), user);
        const clienteRazonSocial =
          (typeof snapshot.clienteRazonSocial === 'string' && snapshot.clienteRazonSocial) ||
          insp.clienteRazonSocial;
        const sedeNombre =
          (typeof snapshot.sedeNombre === 'string' && snapshot.sedeNombre) ||
          insp.sedeNombre;
        const servicioTipo =
          (typeof snapshot.servicioTipo === 'string' && snapshot.servicioTipo) ||
          insp.servicioTipo;

        return {
          id: insp.id,
          servicioId: insp.servicioId,
          codigoInspeccion: insp.codigoInspeccion,
          estado: insp.getEstado(),
          versionSync: insp.getVersionSync(),
          fechaEjecucion: insp.fechaEjecucion,
          horaInicio: insp.horaInicio,
          horaFin: insp.horaFin,
          tecnicosParticipantes: insp.tecnicosParticipantes,
          snapshotCatalogos: snapshot,
          puedeSolicitarCorreccion: insp.getEstado() === 'CERRADO',
          observacion: observaciones.get(insp.id) ?? null,
          ...(clienteRazonSocial ? { clienteRazonSocial } : {}),
          ...(sedeNombre ? { sedeNombre } : {}),
          ...(servicioTipo ? { servicioTipo } : {}),
        };
      });
  }

  @Get(':id')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiObtenerInspeccionPorIdDoc()
  async obtenerPorId(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() user?: TokenPayload,
  ) {
    const inspeccion = await this.obtenerInspeccion.ejecutarPorId(id);

    // GAF-104: El técnico operador solo puede ver inspecciones donde participó
    this.verificarPermisoTecnico(
      inspeccion,
      user,
      'No tiene permisos para consultar servicios de otros técnicos',
    );

    return {
      id: inspeccion.id,
      servicioId: inspeccion.servicioId,
      visitaId: inspeccion.visitaId,
      codigoInspeccion: inspeccion.codigoInspeccion,
      estado: inspeccion.getEstado(),
      versionSync: inspeccion.getVersionSync(),
      fechaEjecucion: inspeccion.fechaEjecucion,
      horaInicio: inspeccion.horaInicio,
      horaFin: inspeccion.horaFin,
      tecnicosParticipantes: inspeccion.tecnicosParticipantes,
      snapshotCatalogos: snapshotPara(inspeccion.getSnapshot(), user),
      observacion: await this.observacionDe(inspeccion),
    };
  }

  @Get(':id/datos-correccion')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiObtenerDatosCorreccionDoc()
  async datosParaCorreccion(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() user?: TokenPayload,
  ) {
    if (!this.datosCorreccion) throw new Error('ObtenerDatosCorreccionUseCase no configurado');
    return this.datosCorreccion.ejecutar(id, {
      id: user?.id ?? '',
      esTecnico: user?.cargo === 'TECNICO_OPERADOR',
    });
  }

  @Post(':id/cerrar')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiCerrarInspeccionDoc()
  async cerrar(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto?: CerrarInspeccionDto,
    @UsuarioActual() user?: TokenPayload,
  ) {
    // El cierre emite el informe a revisión y consume número: el técnico operador solo cierra donde participa.
    if (user?.cargo === 'TECNICO_OPERADOR') {
      const abierta = await this.obtenerInspeccion.ejecutarPorId(id);
      this.verificarPermisoTecnico(abierta, user, 'No tiene permisos para cerrar servicios de otros técnicos');
      // personalIds reemplaza a los participantes: el técnico que cierra no puede quedar fuera (perdería el acceso
      // a su propia inspección y el informe quedaría a nombre de otros).
      if (dto?.personalIds?.length && !dto.personalIds.includes(user.id)) {
        throw new BadRequestException('El personal del cierre debe incluir al técnico que cierra la inspección');
      }
    }
    // Quien cierra queda en el historial del informe que el cierre emite para revisión.
    const actor = user ? { id: user.id, usuario: user.usuario, rol: user.cargo } : undefined;
    const inspeccion = await this.cerrarInspeccion.execute({
      inspeccionId: id,
      consumos: dto?.consumos,
      equiposIds: dto?.equiposIds,
      personalIds: dto?.personalIds,
      personalDetalle: dto?.personalDetalle,
      sinAplicacion: dto?.sinAplicacion,
      ...(actor ? { actor } : {}),
    });
    const snapshot = inspeccion.getSnapshot();
    return {
      id: inspeccion.id,
      estado: inspeccion.getEstado(),
      tecnicosParticipantes: inspeccion.tecnicosParticipantes,
      // Como al leer la inspección: el DNI del personal congelado no vuelve al técnico.
      snapshotCatalogos: snapshotPara(snapshot, user),
      versionSync: inspeccion.getVersionSync(),
    };
  }

  @Post(':id/solicitar-correccion')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiSolicitarCorreccionDoc()
  async solicitarCorreccion(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: SolicitudCorreccionDto,
    @UsuarioActual() user?: TokenPayload,
  ) {
    const inspeccion = await this.obtenerInspeccion.ejecutarPorId(id);

    if (inspeccion.getEstado() !== 'CERRADO') {
      throw new BadRequestException(
        'Solo se pueden solicitar correcciones para servicios cerrados',
      );
    }

    this.verificarPermisoTecnico(
      inspeccion,
      user,
      'No tiene autorización para solicitar corrección de este servicio',
    );

    const solicitadaEn = new Date().toISOString();

    if (this.auditoriaService) {
      const actorId =
        typeof this.auditoriaService.resolverActorId === 'function'
          ? await this.auditoriaService.resolverActorId(user?.id)
          : (user?.id ?? null);

      if (actorId) {
        await this.auditoriaService.persistirInspeccionAuditoria({
          inspeccionId: id,
          actorId,
          accion: 'SOLICITUD_CORRECCION',
          payloadAnterior: { estado: inspeccion.getEstado() },
          payloadNuevo: {
            motivo: dto.motivo,
            solicitadoPor: user?.nombreCompleto || 'Técnico',
            solicitanteId: user?.id,
            fechaSolicitud: solicitadaEn,
          },
        });
      }

      await this.auditoriaService.registrarEvento({
        actorId: actorId ?? undefined,
        actorUsuario: user?.usuario || 'TECNICO',
        actorRol: user?.cargo || 'TECNICO_OPERADOR',
        modulo: 'operaciones',
        accion: 'SOLICITAR_CORRECCION',
        entidad: 'inspeccion',
        entidadId: id,
        detalles: {
          motivo: dto.motivo,
          codigoInspeccion: inspeccion.codigoInspeccion,
        },
      });
    }

    return {
      ok: true,
      mensaje: 'Solicitud de corrección enviada a supervisión exitosamente',
      inspeccionId: id,
      solicitadaEn,
    };
  }

  @Get(':id/auditoria')
  @Roles('ADMINISTRADOR')
  @ApiConsultarAuditoriaDoc()
  async consultarAuditoria(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    if (!this.auditoriaService) return [];
    return this.auditoriaService.listarPorInspeccion(id);
  }

  @Post(':id/sincronizar')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiSincronizarInspeccionDoc()
  async sincronizar(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: SincronizarLoteDto,
    @UsuarioActual() user?: TokenPayload,
  ) {
    if (!this.sincronizarInspeccion) {
      throw new Error('SincronizarInspeccionUseCase no configurado');
    }
    // Administrador y Supervisor sincronizan cualquier inspección; el técnico solo aquellas donde participa.
    const inspeccion = await this.obtenerInspeccion.ejecutarPorId(id);
    this.verificarPermisoTecnico(
      inspeccion,
      user,
      'No participa en esta inspección: no puede sincronizarla',
    );
    // La auditoría y la regla del titular del mapa usan a la persona de la sesión, no el actorId del lote.
    return this.sincronizarInspeccion.ejecutar(id, dto.operaciones, user ? { id: user.id } : undefined);
  }
}
