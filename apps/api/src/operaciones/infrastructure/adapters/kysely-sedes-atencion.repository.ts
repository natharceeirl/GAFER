import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { SedeAtencion } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import { SedesAtencionRepository } from '../../domain/ports/sedes-atencion.repository';
import { cargarCatalogoServicios, cargarUltimaVisitaServicios } from './catalogo-servicio';

@Injectable()
export class KyselySedesAtencionRepository implements SedesAtencionRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async listarSedesActivas(): Promise<SedeAtencion[]> {
    const filas = await this.db
      .selectFrom('servicios_contratados')
      .innerJoin('proyectos', 'proyectos.id', 'servicios_contratados.proyecto_id')
      .innerJoin('clientes', 'clientes.id', 'proyectos.cliente_id')
      .select([
        'servicios_contratados.id as servicio_id',
        'servicios_contratados.tipo_servicio',
        'servicios_contratados.requiere_certificado',
        'servicios_contratados.insumos_autorizados',
        'servicios_contratados.equipos_autorizados',
        'servicios_contratados.dosis_referencial',
        'servicios_contratados.observaciones',
        'proyectos.id as proyecto_id',
        'proyectos.nombre as sede_nombre',
        'proyectos.direccion_sede',
        'proyectos.distrito',
        'clientes.id as cliente_id',
        'clientes.razon_social',
      ])
      .where('servicios_contratados.estado', '=', 'ACTIVO')
      .where('servicios_contratados.estado_trabajo', 'not in', ['CONCLUIDO', 'CANCELADO'])
      .where('proyectos.estado', '=', 'ACTIVO')
      .where('clientes.estado', '=', 'ACTIVO')
      .orderBy('clientes.razon_social')
      .orderBy('proyectos.nombre')
      .orderBy('servicios_contratados.tipo_servicio')
      .orderBy('servicios_contratados.id')
      .execute();
    if (filas.length === 0) return [];

    const catalogoDe = await cargarCatalogoServicios(this.db, filas);
    const ultimaVisitaPorServicio = await cargarUltimaVisitaServicios(
      this.db,
      filas.map((f) => f.servicio_id),
      new Map(filas.map((f) => [f.servicio_id, new Set(f.equipos_autorizados)])),
    );
    const sedes = new Map<string, SedeAtencion>();
    for (const f of filas) {
      let sede = sedes.get(f.proyecto_id);
      if (!sede) {
        sede = {
          proyectoId: f.proyecto_id,
          clienteId: f.cliente_id,
          clienteRazonSocial: f.razon_social,
          sedeNombre: f.sede_nombre,
          sedeDireccion: f.direccion_sede,
          distrito: f.distrito,
          servicios: [],
        };
        sedes.set(f.proyecto_id, sede);
      }
      sede.servicios.push({
        servicioId: f.servicio_id,
        tipoServicio: f.tipo_servicio,
        requiereCertificado: f.requiere_certificado,
        dosisReferencial: f.dosis_referencial,
        ...catalogoDe(f),
        observaciones: f.observaciones,
        ultimaVisita: ultimaVisitaPorServicio.get(f.servicio_id) ?? null,
      });
    }
    return [...sedes.values()];
  }
}
