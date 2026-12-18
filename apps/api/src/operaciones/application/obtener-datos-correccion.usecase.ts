import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { DatosCorreccion } from '@gafer/contracts';
import { INSPECCION_REPOSITORY, InspeccionRepository } from '../domain/ports/inspeccion.repository';
import {
  DATOS_CORRECCION_REPOSITORY,
  DatosCorreccionRepository,
  OperacionEnviada,
} from '../domain/ports/datos-correccion.repository';
import {
  conLoDelUltimoCierre,
  restaurarCamposDeMapa,
  sinDni,
  sinMetadatosDeSync,
  ultimaOperacion,
} from '../domain/datos-correccion';

/** Quien pide los datos: un técnico solo ve el DNI del personal en lo que él mismo envió. */
export interface SolicitanteCorreccion {
  id: string;
  esTecnico: boolean;
}

/**
 * Datos para corregir una inspección que el Supervisor devolvió (OBSERVADO): lo último que el técnico envió (formulario
 * de campo y acta DRT, con los datos del mapa de cada estación) y la configuración del servicio. El teléfono borra su
 * borrador al finalizar, así que esta es la copia con la que se reabre la corrección.
 */
@Injectable()
export class ObtenerDatosCorreccionUseCase {
  constructor(
    @Inject(INSPECCION_REPOSITORY) private readonly inspecciones: InspeccionRepository,
    @Inject(DATOS_CORRECCION_REPOSITORY) private readonly datos: DatosCorreccionRepository,
  ) {}

  async ejecutar(inspeccionId: string, solicitante: SolicitanteCorreccion): Promise<DatosCorreccion> {
    const inspeccion = await this.inspecciones.buscarPorId(inspeccionId);
    if (!inspeccion) throw new NotFoundException(`Inspección ${inspeccionId} no encontrada`);
    if (solicitante.esTecnico && !inspeccion.participa(solicitante.id)) {
      throw new ForbiddenException('No tiene permisos para consultar servicios de otros técnicos');
    }
    if (inspeccion.getEstado() !== 'OBSERVADO') {
      throw new ConflictException('Solo se pueden traer los datos de corrección de una inspección devuelta (OBSERVADO)');
    }

    const config = await this.datos.configServicio(inspeccion.servicioId);
    if (!config) throw new NotFoundException(`El servicio ${inspeccion.servicioId} de la inspección ya no existe`);
    const operaciones = await this.datos.operacionesEnviadas(inspeccionId);

    const campo = ultimaOperacion(operaciones, 'REGISTRO_SERVICIO_CAMPO');
    const acta = ultimaOperacion(operaciones, 'REGISTRO_SERVICIO_DRT');
    return {
      inspeccionId: inspeccion.id,
      servicioId: inspeccion.servicioId,
      campo: campo ? this.paraSolicitante(sinMetadatosDeSync(campo.payload), campo, solicitante) : null,
      acta: acta
        ? this.paraSolicitante(restaurarCamposDeMapa(sinMetadatosDeSync(acta.payload), operaciones), acta, solicitante)
        : null,
      configServicio: conLoDelUltimoCierre(config, inspeccion.getSnapshot()),
    };
  }

  /** El DNI solo vuelve al técnico que envió esa operación; a cualquier otro técnico se le devuelve vacío. */
  private paraSolicitante(payload: Record<string, unknown>, operacion: OperacionEnviada, solicitante: SolicitanteCorreccion) {
    return solicitante.esTecnico && operacion.actorId !== solicitante.id ? sinDni(payload) : payload;
  }
}
