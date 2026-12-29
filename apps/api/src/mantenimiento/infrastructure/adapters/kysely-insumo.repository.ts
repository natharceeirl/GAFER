import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { Insumo, PresentacionInsumo, UnidadMedidaInsumo } from '../../domain/insumo';
import { EstadoGeneral } from '../../domain/cliente';
import { InsumoRepository } from '../../domain/ports/insumo.repository';

/** El driver entrega JSONB ya interpretado; se tolera texto por si llega sin parsear. */
function listaJson<T>(valor: unknown): T[] {
  const dato = typeof valor === 'string' ? JSON.parse(valor) : valor;
  return Array.isArray(dato) ? (dato as T[]) : [];
}

@Injectable()
export class KyselyInsumoRepository implements InsumoRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async guardar(insumo: Insumo): Promise<void> {
    const columnas = {
      nombre_comercial: insumo.nombreComercial,
      principio_activo: insumo.principioActivo,
      presentacion: insumo.presentacion,
      unidad_medida: insumo.unidadMedida,
      registro_digesa: insumo.registroDigesa,
      concentracion: insumo.concentracion,
      dosis_estandar: insumo.dosisEstandar,
      ficha_tecnica_key: insumo.fichaTecnicaKey,
      hoja_msds_key: insumo.hojaMsdsKey,
      resolucion_key: insumo.resolucionKey,
      proveedor: insumo.proveedor,
      resolucion_registro: insumo.resolucionRegistro,
      fecha_vencimiento_registro: insumo.fechaVencimientoRegistro,
      categoria_toxicologica: insumo.categoriaToxicologica,
      antidoto: insumo.antidoto,
      periodo_reingreso: insumo.periodoReingreso,
      ingredientes_activos: JSON.stringify(insumo.ingredientesActivos),
      formulacion: insumo.formulacion,
      grupo_quimico: insumo.grupoQuimico,
      modo_accion: insumo.modoAccion,
      clase_uso: insumo.claseUso,
      titular_registro: insumo.titularRegistro,
      presentaciones_comerciales: JSON.stringify(insumo.presentacionesComerciales),
      estado: insumo.getEstado(),
    };
    await this.db
      .insertInto('insumos')
      .values({ id: insumo.id, ...columnas })
      .onConflict((oc) => oc.column('id').doUpdateSet(columnas))
      .execute();
  }

  async buscarPorId(id: string): Promise<Insumo | null> {
    const row = await this.db
      .selectFrom('insumos')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  async buscarPorDigesa(registroDigesa: string): Promise<Insumo | null> {
    const row = await this.db
      .selectFrom('insumos')
      .selectAll()
      .where('registro_digesa', '=', registroDigesa)
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  async tieneMovimientos(id: string): Promise<boolean> {
    const fila = await this.db.selectFrom('inventario_movimientos').select('id').where('insumo_id', '=', id).limit(1).executeTakeFirst();
    return fila !== undefined;
  }

  async listarActivos(): Promise<Insumo[]> {
    const rows = await this.db
      .selectFrom('insumos')
      .selectAll()
      .where('estado', '=', 'ACTIVO')
      .orderBy('nombre_comercial', 'asc')
      .execute();

    return rows.map((r) => this.mapToDomain(r));
  }

  async listarTodos(): Promise<Insumo[]> {
    const rows = await this.db
      .selectFrom('insumos')
      .selectAll()
      .orderBy('nombre_comercial', 'asc')
      .execute();

    return rows.map((r) => this.mapToDomain(r));
  }

  private mapToDomain(row: any): Insumo {
    return new Insumo({
      id: row.id,
      nombreComercial: row.nombre_comercial,
      principioActivo: row.principio_activo,
      presentacion: row.presentacion as PresentacionInsumo,
      unidadMedida: row.unidad_medida as UnidadMedidaInsumo,
      registroDigesa: row.registro_digesa,
      concentracion: row.concentracion,
      dosisEstandar: row.dosis_estandar,
      fichaTecnicaKey: row.ficha_tecnica_key,
      hojaMsdsKey: row.hoja_msds_key,
      resolucionKey: row.resolucion_key,
      proveedor: row.proveedor,
      resolucionRegistro: row.resolucion_registro,
      fechaVencimientoRegistro: row.fecha_vencimiento_registro ? String(row.fecha_vencimiento_registro) : null,
      categoriaToxicologica: row.categoria_toxicologica,
      antidoto: row.antidoto,
      periodoReingreso: row.periodo_reingreso,
      ingredientesActivos: listaJson(row.ingredientes_activos),
      formulacion: row.formulacion,
      grupoQuimico: row.grupo_quimico,
      modoAccion: row.modo_accion,
      claseUso: row.clase_uso,
      titularRegistro: row.titular_registro,
      presentacionesComerciales: listaJson(row.presentaciones_comerciales),
      estado: row.estado as EstadoGeneral,
      creadoEn: row.created_at ? new Date(row.created_at) : null,
    });
  }
}
