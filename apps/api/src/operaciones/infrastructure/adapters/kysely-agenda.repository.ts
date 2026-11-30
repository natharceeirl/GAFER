import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { VisitaAgenda } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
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
        'visitas.estado_campo',
        'clientes.razon_social',
        'proyectos.nombre as sede_nombre',
        'proyectos.direccion_sede',
        'servicios_contratados.tipo_servicio',
        'servicios_contratados.requiere_certificado',
        'servicios_contratados.insumos_autorizados',
        'servicios_contratados.equipos_autorizados',
        'servicios_contratados.dosis_referencial',
        'personal.nombres as titular_nombres',
        'personal.apellidos as titular_apellidos',
      ])
      .where(sql<boolean>`visitas.fecha = ${fecha}::date`);

    if (tecnicoId) {
      consulta = consulta.where((eb) =>
        eb.or([eb('visitas.tecnico_titular_id', '=', tecnicoId), eb('visitas.tecnico_titular_id', 'is', null)]),
      );
    }
    const filas = await consulta.orderBy('visitas.hora').orderBy('visitas.id').execute();
    if (filas.length === 0) return [];

    const idsInsumo = [...new Set(filas.flatMap((f) => f.insumos_autorizados))];
    const idsEquipo = [...new Set(filas.flatMap((f) => f.equipos_autorizados))];
    const insumos = idsInsumo.length
      ? await this.db.selectFrom('insumos').select(['id', 'nombre_comercial', 'principio_activo', 'dosis_estandar', 'unidad_medida']).where('id', 'in', idsInsumo).execute()
      : [];
    const equipos = idsEquipo.length
      ? await this.db.selectFrom('equipos').select(['id', 'nombre', 'codigo_interno', 'tipo']).where('id', 'in', idsEquipo).execute()
      : [];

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
      insumosAutorizados: f.insumos_autorizados.flatMap((id) => {
        const i = insumos.find((x) => x.id === id);
        return i
          ? [{ insumoId: i.id, nombreComercial: i.nombre_comercial, principioActivo: i.principio_activo, dosisReferencial: f.dosis_referencial[id] ?? i.dosis_estandar, unidadMedida: i.unidad_medida }]
          : [];
      }),
      dosisReferencial: f.dosis_referencial,
      equiposAutorizados: f.equipos_autorizados.flatMap((id) => {
        const e = equipos.find((x) => x.id === id);
        return e ? [{ id: e.id, nombre: e.nombre, codigoInterno: e.codigo_interno, tipo: e.tipo }] : [];
      }),
      tecnicoTitularNombre: f.titular_nombres ? `${f.titular_nombres} ${f.titular_apellidos}` : null,
    }));
  }
}
