import {
  BadRequestException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { CODIGOS_RECHAZO_OPERACION, congelarEtiquetas, type CerrarInspeccion, type ConsumoInsumo } from '@gafer/contracts';
import { rechazoOperacion } from './rechazos-operacion';
import { Inspeccion } from '../domain/inspeccion';
import {
  INSPECCION_REPOSITORY,
  InspeccionRepository,
} from '../domain/ports/inspeccion.repository';
import {
  INSUMO_REPOSITORY,
  InsumoRepository,
} from '../../mantenimiento/domain/ports/insumo.repository';
import {
  EQUIPO_REPOSITORY,
  EquipoRepository,
} from '../../mantenimiento/domain/ports/equipo.repository';
import {
  PERSONAL_REPOSITORY,
  PersonalRepository,
} from '../../mantenimiento/domain/ports/personal.repository';
import {
  ActorCierre,
  INFORME_INSPECCION,
  InformeInspeccionPort,
  TRANSACCION_CIERRE,
  TransaccionCierrePort,
} from '../domain/ports/informe-inspeccion.port';
import { DESCUENTO_INVENTARIO, DescuentoInventarioPort } from '../domain/ports/descuento-inventario.port';
import {
  CATALOGO_ETIQUETAS_REPOSITORY,
  CatalogoEtiquetasRepository,
} from '../../mantenimiento/domain/ports/catalogo-etiquetas.repository';

export type ConsumoInsumoCommand = ConsumoInsumo;

export type CerrarInspeccionCommand = CerrarInspeccion & { inspeccionId: string; actor?: ActorCierre };

@Injectable()
export class CerrarInspeccionUseCase {
  constructor(
    @Inject(INSPECCION_REPOSITORY)
    private readonly inspeccionRepo: InspeccionRepository,
    @Inject(INSUMO_REPOSITORY)
    private readonly insumoRepo: InsumoRepository,
    @Optional()
    @Inject(EQUIPO_REPOSITORY)
    private readonly equipoRepo?: EquipoRepository,
    @Optional()
    @Inject(PERSONAL_REPOSITORY)
    private readonly personalRepo?: PersonalRepository,
    @Optional()
    @Inject(INFORME_INSPECCION)
    private readonly informe?: InformeInspeccionPort,
    @Optional()
    @Inject(TRANSACCION_CIERRE)
    private readonly transaccion?: TransaccionCierrePort,
    @Optional()
    @Inject(DESCUENTO_INVENTARIO)
    private readonly inventario?: DescuentoInventarioPort,
    @Optional()
    @Inject(CATALOGO_ETIQUETAS_REPOSITORY)
    private readonly etiquetas?: CatalogoEtiquetasRepository,
  ) {}

  async execute(command: CerrarInspeccionCommand): Promise<Inspeccion> {
    const inspeccion = await this.inspeccionRepo.buscarPorId(command.inspeccionId);
    if (!inspeccion) {
      throw rechazoOperacion(404, CODIGOS_RECHAZO_OPERACION.INSPECCION_INEXISTENTE, `Inspección ${command.inspeccionId} no encontrada`);
    }

    if (inspeccion.getEstado() === 'CERRADO') {
      throw rechazoOperacion(409, CODIGOS_RECHAZO_OPERACION.INSPECCION_CERRADA, 'La inspección ya está cerrada y bloqueada contra ediciones');
    }

    // Construir snapshot inmutable de los insumos según Sección 13
    const snapshotInsumos = [];
    if (command.consumos && command.consumos.length > 0) {
      for (const consumo of command.consumos) {
        const insumoCatalogo = await this.insumoRepo.buscarPorId(consumo.insumoId);
        if (!insumoCatalogo) {
          throw new BadRequestException(
            `El insumo con ID ${consumo.insumoId} no existe en el catálogo`,
          );
        }

        snapshotInsumos.push({
          insumoId: insumoCatalogo.id,
          nombreHistorico: insumoCatalogo.nombreComercial,
          principioActivo: insumoCatalogo.principioActivo,
          presentacion: insumoCatalogo.presentacion,
          unidadMedida: insumoCatalogo.unidadMedida,
          registroDigesa: insumoCatalogo.registroDigesa,
          concentracion: insumoCatalogo.concentracion,
          // Ficha de seguridad vigente al cierre: el PDF la toma de aquí, no del catálogo actual (GAF-107).
          categoriaToxicologica: insumoCatalogo.categoriaToxicologica ?? null,
          antidoto: insumoCatalogo.antidoto ?? null,
          periodoReingreso: insumoCatalogo.periodoReingreso ?? null,
          // Claves de los anexos vigentes al cierre (GAF-50): reemplazar el archivo en el catálogo después no cambia
          // los anexos que lleva el PDF de esta inspección.
          fichaTecnicaKey: insumoCatalogo.fichaTecnicaKey ?? null,
          hojaMsdsKey: insumoCatalogo.hojaMsdsKey ?? null,
          resolucionKey: insumoCatalogo.resolucionKey ?? null,
          // Lo registrado en campo (GAF-108); lo que no se registró queda nulo.
          dosisAplicada: consumo.dosisAplicada,
          lote: consumo.lote,
          vencimiento: consumo.vencimiento ?? null,
          cantidadUtilizada: consumo.cantidadUtilizada,
          unidad: consumo.unidad ?? null,
          zonas: consumo.zonas ?? null,
          congeladoEn: new Date().toISOString(),
        });
      }
    }

    // Construir snapshot inmutable de los equipos según Sección 13 / GAP-04
    const snapshotEquipos = [];
    if (command.equiposIds && command.equiposIds.length > 0) {
      if (!this.equipoRepo) {
        throw new Error('EquipoRepository no disponible para congelar equipos');
      }
      for (const equipoId of command.equiposIds) {
        const equipoCatalogo = await this.equipoRepo.buscarPorId(equipoId);
        if (!equipoCatalogo) {
          throw new BadRequestException(
            `El equipo con ID ${equipoId} no existe en el catálogo`,
          );
        }

        snapshotEquipos.push({
          equipoId: equipoCatalogo.id,
          codigoInterno: equipoCatalogo.codigoInterno,
          nombre: equipoCatalogo.nombre,
          tipo: equipoCatalogo.tipo,
          marcaModelo: equipoCatalogo.marcaModelo,
          estadoOperativo: equipoCatalogo.getEstadoOperativo(),
          congeladoEn: new Date().toISOString(),
        });
      }
    }

    // Construir snapshot inmutable del personal técnico según Sección 13 / GAP-04
    const snapshotPersonal = [];
    const tecnicosParticipantes: Array<{ id: string; nombre: string }> = [];
    if (command.personalIds && command.personalIds.length > 0) {
      if (!this.personalRepo) {
        throw new Error('PersonalRepository no disponible para congelar personal');
      }
      for (const personalId of command.personalIds) {
        const personalCatalogo = await this.personalRepo.buscarPorId(personalId);
        if (!personalCatalogo) {
          throw new BadRequestException(
            `El personal con ID ${personalId} no existe en el catálogo`,
          );
        }

        snapshotPersonal.push({
          personalId: personalCatalogo.id,
          dni: personalCatalogo.dni,
          nombres: personalCatalogo.nombres,
          apellidos: personalCatalogo.apellidos,
          nombreCompleto: personalCatalogo.nombreCompleto,
          cargo: personalCatalogo.cargo,
          congeladoEn: new Date().toISOString(),
        });

        tecnicosParticipantes.push({
          id: personalCatalogo.id,
          nombre: personalCatalogo.nombreCompleto,
        });
      }
    }

    // Sin personal del catálogo, se congela el registrado en campo (nombre, cargo, DNI y rol). El controlador oculta el
    // DNI al técnico como con el resto del snapshot.
    if (snapshotPersonal.length === 0 && command.personalDetalle?.length) {
      const congeladoEn = new Date().toISOString();
      for (const integrante of command.personalDetalle) {
        snapshotPersonal.push({
          nombreCompleto: integrante.nombre,
          cargo: integrante.cargo,
          dni: integrante.dni ?? null,
          rol: integrante.rol,
          origen: 'CAMPO',
          congeladoEn,
        });
      }
    }

    const snapshotFinal = {
      insumos: snapshotInsumos,
      equipos: snapshotEquipos,
      personal: snapshotPersonal,
      // D2b: solo consta si el técnico lo declaró. Un cierre sin insumos y sin esta marca no significa «no se aplicó».
      ...(command.sinAplicacion ? { sinAplicacion: true } : {}),
      // §13: texto vigente de los códigos fijos (tipo de cebo, tipo de equipo, presentación). Los documentos de esta
      // inspección lo usan aunque después se edite la etiqueta en Mantenimiento.
      ...(this.etiquetas ? { etiquetas: congelarEtiquetas(await this.etiquetas.listar()) } : {}),
      fechaCierre: new Date().toISOString(),
    };

    inspeccion.cerrar(snapshotFinal, tecnicosParticipantes);

    // Cierre e informe para revisión van en la misma transacción: si el informe no se puede emitir, la inspección
    // sigue abierta y el cierre se puede reintentar; nunca queda una inspección cerrada sin su documento. Un segundo
    // cierre choca con la actualización condicional del repositorio (409) antes de pedir número.
    const cerrarYEmitir = async (contexto?: unknown) => {
      await this.inspeccionRepo.guardar(inspeccion, contexto);
      if (this.informe) await this.informe.emitirParaInspeccionCerrada(inspeccion.id, command.actor, contexto);
      // GAF-78: el stock se descuenta en la misma transacción, con lo congelado en el snapshot (y solo la diferencia
      // si la inspección observada se vuelve a cerrar).
      if (this.inventario) {
        const consumos = (command.consumos ?? []).map((c) => ({ insumoId: c.insumoId, lote: c.lote, cantidad: c.cantidadUtilizada, unidad: c.unidad ?? null }));
        await this.inventario.descontarConsumosDeInspeccion(inspeccion.id, consumos, command.actor, contexto);
      }
    };
    if (this.transaccion) await this.transaccion.ejecutar(cerrarYEmitir);
    else await cerrarYEmitir();
    return inspeccion;
  }

  // Compatibilidad hacia atrás
  async ejecutar(id: string): Promise<Inspeccion> {
    return this.execute({ inspeccionId: id });
  }
}
