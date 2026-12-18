import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { ConfigServicioCorreccion } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import { DatosCorreccionRepository, OperacionEnviada } from '../../domain/ports/datos-correccion.repository';
import { cargarCatalogoServicios } from './catalogo-servicio';

const ACCIONES_ENVIADAS = ['REGISTRO_SERVICIO_CAMPO', 'REGISTRO_SERVICIO_DRT', 'REGISTRO_ESTACION', 'ACTUALIZACION_ESTACION'];

@Injectable()
export class KyselyDatosCorreccionRepository implements DatosCorreccionRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async operacionesEnviadas(inspeccionId: string): Promise<OperacionEnviada[]> {
    const filas = await this.db
      .selectFrom('inspecciones_auditoria')
      .select(['accion', 'actor_id', 'payload_nuevo'])
      .where('inspeccion_id', '=', inspeccionId)
      .where('accion', 'in', ACCIONES_ENVIADAS)
      .orderBy('server_received_at', 'asc')
      .orderBy('id', 'asc')
      .execute();
    return filas.map((f) => ({
      accion: f.accion,
      actorId: f.actor_id,
      payload: (typeof f.payload_nuevo === 'string' ? JSON.parse(f.payload_nuevo) : (f.payload_nuevo ?? {})) as Record<string, unknown>,
    }));
  }

  async configServicio(servicioId: string): Promise<ConfigServicioCorreccion | null> {
    const fila = await this.db
      .selectFrom('servicios_contratados')
      .innerJoin('proyectos', 'proyectos.id', 'servicios_contratados.proyecto_id')
      .select([
        'servicios_contratados.proyecto_id',
        'proyectos.direccion_sede',
        'servicios_contratados.tipo_servicio',
        'servicios_contratados.requiere_certificado',
        'servicios_contratados.insumos_autorizados',
        'servicios_contratados.equipos_autorizados',
        'servicios_contratados.dosis_referencial',
      ])
      .where('servicios_contratados.id', '=', servicioId)
      .executeTakeFirst();
    if (!fila) return null;
    const catalogoDe = await cargarCatalogoServicios(this.db, [fila]);
    return {
      proyectoId: fila.proyecto_id,
      sedeDireccion: fila.direccion_sede,
      tipoServicio: fila.tipo_servicio,
      requiereCertificado: fila.requiere_certificado,
      ...catalogoDe(fila),
      dosisReferencial: fila.dosis_referencial,
    };
  }
}
