import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { SedeAtencion, UltimaVisitaServicio } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import { SedesAtencionRepository } from '../../domain/ports/sedes-atencion.repository';
import { cargarCatalogoServicios, cargarUltimaVisitaServicios, contactoSedeDesdeFila, superficiesContrato } from './catalogo-servicio';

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
        'servicios_contratados.area_tratar_m2',
        'servicios_contratados.area_total_m2',
        'proyectos.id as proyecto_id',
        'proyectos.nombre as sede_nombre',
        'proyectos.direccion_sede',
        'proyectos.distrito',
        'proyectos.contacto_nombre as sede_contacto_nombre',
        'proyectos.contacto_cargo as sede_contacto_cargo',
        'clientes.id as cliente_id',
        'clientes.razon_social',
        'clientes.contacto_nombre as cliente_contacto_nombre',
        'clientes.contacto_cargo as cliente_contacto_cargo',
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

    // La última visita no viaja con todas las sedes: se pide solo para el servicio que se abre (ultima-visita).
    const catalogoDe = await cargarCatalogoServicios(this.db, filas);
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
          contactoSede: contactoSedeDesdeFila(f),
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
        ...superficiesContrato(f),
      });
    }
    return [...sedes.values()];
  }

  async obtenerUltimaVisita(servicioId: string): Promise<UltimaVisitaServicio | null> {
    const servicio = await this.db
      .selectFrom('servicios_contratados')
      .select(['id', 'equipos_autorizados'])
      .where('id', '=', servicioId)
      .executeTakeFirst();
    if (!servicio) return null;
    const ultimas = await cargarUltimaVisitaServicios(this.db, [servicio.id], new Map([[servicio.id, new Set(servicio.equipos_autorizados)]]));
    return ultimas.get(servicio.id) ?? null;
  }
}
