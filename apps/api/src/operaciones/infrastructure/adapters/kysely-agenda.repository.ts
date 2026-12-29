import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { VisitaAgenda } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import { cargarCatalogoServicios, cargarUltimaVisitaServicios, contactoSedeDesdeFila, superficiesContrato } from './catalogo-servicio';
import { ESTADO_CAMPO_DERIVADO } from './estado-campo-visita';
import { AgendaRepository, FiltroAgenda } from '../../domain/ports/agenda.repository';

@Injectable()
export class KyselyAgendaRepository implements AgendaRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async listarVisitas({ fecha, tecnicoId }: FiltroAgenda): Promise<VisitaAgenda[]> {
    let consulta = this.db
      .selectFrom('visitas')
      .innerJoin('clientes', 'clientes.id', 'visitas.cliente_id')
      .innerJoin('proyectos', 'proyectos.id', 'visitas.proyecto_id')
      .innerJoin('servicios_contratados', 'servicios_contratados.id', 'visitas.servicio_id')
      .leftJoin('personal', 'personal.id', 'visitas.tecnico_titular_id')
      .select([
        'visitas.id',
        sql<string>`to_char(visitas.fecha, 'YYYY-MM-DD')`.as('fecha'),
        sql<string>`to_char(visitas.hora, 'HH24:MI')`.as('hora'),
        'visitas.cliente_id',
        'visitas.proyecto_id',
        'visitas.servicio_id',
        'visitas.tecnico_titular_id',
        'visitas.observaciones',
        ESTADO_CAMPO_DERIVADO.as('estado_campo'),
        'clientes.razon_social',
        'clientes.contacto_nombre as cliente_contacto_nombre',
        'clientes.contacto_cargo as cliente_contacto_cargo',
        'proyectos.nombre as sede_nombre',
        'proyectos.direccion_sede',
        'proyectos.contacto_nombre as sede_contacto_nombre',
        'proyectos.contacto_cargo as sede_contacto_cargo',
        'servicios_contratados.tipo_servicio',
        'servicios_contratados.requiere_certificado',
        'servicios_contratados.insumos_autorizados',
        'servicios_contratados.equipos_autorizados',
        'servicios_contratados.dosis_referencial',
        'servicios_contratados.observaciones as servicio_observaciones',
        'servicios_contratados.area_tratar_m2',
        'servicios_contratados.area_total_m2',
        'personal.nombres as titular_nombres',
        'personal.apellidos as titular_apellidos',
      ])
      .where(sql<boolean>`visitas.fecha = ${fecha}::date`)
      // Una atención en sede sin programar (GAF-114) ya se ejecutó: no es trabajo pendiente de la agenda.
      .where('visitas.origen', '=', 'PROGRAMADA');

    if (tecnicoId) {
      consulta = consulta.where((eb) =>
        eb.or([eb('visitas.tecnico_titular_id', '=', tecnicoId), eb('visitas.tecnico_titular_id', 'is', null)]),
      );
    }
    const filas = await consulta.orderBy('visitas.hora').orderBy('visitas.id').execute();
    if (filas.length === 0) return [];

    const catalogoDe = await cargarCatalogoServicios(this.db, filas);
    const ultimaVisitaPorServicio = await cargarUltimaVisitaServicios(
      this.db,
      filas.map((f) => f.servicio_id),
      new Map(filas.map((f) => [f.servicio_id, new Set(f.equipos_autorizados)])),
    );

    return filas.map((f) => ({
      id: f.id,
      fecha: f.fecha,
      hora: f.hora,
      clienteId: f.cliente_id,
      proyectoId: f.proyecto_id,
      servicioId: f.servicio_id,
      tecnicoTitularId: f.tecnico_titular_id,
      observaciones: f.observaciones,
      estadoCampo: f.estado_campo,
      clienteRazonSocial: f.razon_social,
      sedeNombre: f.sede_nombre,
      sedeDireccion: f.direccion_sede,
      servicioTipo: f.tipo_servicio,
      tipoServicio: f.tipo_servicio,
      requiereCertificado: f.requiere_certificado,
      ...catalogoDe(f),
      dosisReferencial: f.dosis_referencial,
      tecnicoTitularNombre: f.titular_nombres ? `${f.titular_nombres} ${f.titular_apellidos}` : null,
      servicioObservaciones: f.servicio_observaciones,
      contactoSede: contactoSedeDesdeFila(f),
      ultimaVisita: ultimaVisitaPorServicio.get(f.servicio_id) ?? null,
      ...superficiesContrato(f),
    }));
  }
}
