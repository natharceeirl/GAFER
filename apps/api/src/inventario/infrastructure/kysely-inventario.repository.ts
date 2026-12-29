import { Inject, Injectable } from '@nestjs/common';
import { Kysely, sql, Transaction } from 'kysely';
import { limpiarNombreProveedor } from '@gafer/contracts';
import type { LoteStockInsumo, MovimientoInventario, MovimientosFiltro, Proveedor, StockInsumo, UnidadMedidaInsumo } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../database/database.module';
import { GaferDatabase } from '../../database/types';
import {
  AlertaConsumoSinConversion,
  InsumoInventario,
  InventarioRepository,
  NuevoMovimiento,
} from '../domain/ports/inventario.repository';
import { claveConsumo, ConsumoPendiente } from '../domain/consumo-inspeccion';
import { estaBajoUmbral, faltanteDeStock } from '../domain/stock-insumo';

const aNumero = (valor: string | number | null): number | null => (valor === null ? null : Number(valor));

@Injectable()
export class KyselyInventarioRepository implements InventarioRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  private ejecutor(contexto?: unknown): Kysely<GaferDatabase> {
    return (contexto as Transaction<GaferDatabase> | undefined) ?? this.db;
  }

  async buscarInsumo(insumoId: string): Promise<InsumoInventario | null> {
    const fila = await this.db
      .selectFrom('insumos as i')
      .leftJoin('inventario_umbrales as u', 'u.insumo_id', 'i.id')
      .select(['i.id', 'i.nombre_comercial', 'i.unidad_medida', 'u.umbral_minimo'])
      .where('i.id', '=', insumoId)
      .executeTakeFirst();
    if (!fila) return null;
    return { id: fila.id, nombreComercial: fila.nombre_comercial, unidadMedida: fila.unidad_medida, umbralMinimo: aNumero(fila.umbral_minimo) };
  }

  async buscarProveedor(razonSocial: string): Promise<Pick<Proveedor, 'razonSocial' | 'estado'> | null> {
    const fila = await this.db
      .selectFrom('proveedores')
      .select(['razon_social', 'estado'])
      .where(sql<boolean>`lower(razon_social) = lower(${limpiarNombreProveedor(razonSocial)})`)
      .executeTakeFirst();
    return fila ? { razonSocial: fila.razon_social, estado: fila.estado } : null;
  }

  async unidadesDeInsumos(insumoIds: string[], contexto?: unknown): Promise<Map<string, UnidadMedidaInsumo>> {
    if (insumoIds.length === 0) return new Map();
    const filas = await this.ejecutor(contexto)
      .selectFrom('insumos')
      .select(['id', 'unidad_medida'])
      .where('id', 'in', insumoIds)
      .execute();
    return new Map(filas.map((f) => [f.id, f.unidad_medida]));
  }

  async consumoNetoDeInspeccion(inspeccionId: string, contexto?: unknown): Promise<Map<string, number>> {
    const filas = await this.ejecutor(contexto)
      .selectFrom('inventario_movimientos')
      .select(['insumo_id', 'lote', sql<string>`sum(cantidad)`.as('neto')])
      .where('inspeccion_id', '=', inspeccionId)
      .where('tipo', 'in', ['CONSUMO', 'AJUSTE_CONSUMO'])
      .groupBy(['insumo_id', 'lote'])
      .execute();
    return new Map(filas.map((f) => [claveConsumo(f.insumo_id, f.lote ?? ''), Number(f.neto)]));
  }

  async agregarMovimientos(movimientos: NuevoMovimiento[], contexto?: unknown): Promise<void> {
    if (movimientos.length === 0) return;
    await this.ejecutor(contexto)
      .insertInto('inventario_movimientos')
      .values(
        movimientos.map((m) => ({
          insumo_id: m.insumoId,
          tipo: m.tipo,
          cantidad: m.cantidad,
          unidad: m.unidad,
          cantidad_registrada: m.cantidadRegistrada ?? null,
          unidad_registrada: m.unidadRegistrada ?? null,
          lote: m.lote ?? null,
          proveedor: m.proveedor ?? null,
          fecha: m.fecha,
          fecha_vencimiento: m.fechaVencimiento ?? null,
          inspeccion_id: m.inspeccionId ?? null,
          actor_id: m.actor?.id ?? null,
          actor_usuario: m.actor?.usuario.toUpperCase() ?? null,
          actor_rol: m.actor?.rol ?? null,
        })),
      )
      .execute();
  }

  async reemplazarPendientes(inspeccionId: string, pendientes: ConsumoPendiente[], contexto?: unknown): Promise<void> {
    const ejecutor = this.ejecutor(contexto);
    await ejecutor.deleteFrom('inventario_consumos_pendientes').where('inspeccion_id', '=', inspeccionId).execute();
    if (pendientes.length === 0) return;
    await ejecutor
      .insertInto('inventario_consumos_pendientes')
      .values(
        pendientes.map((p) => ({
          inspeccion_id: inspeccionId,
          insumo_id: p.insumoId,
          lote: p.lote,
          cantidad_registrada: p.cantidadRegistrada,
          unidad_registrada: p.unidadRegistrada,
          motivo: p.motivo,
        })),
      )
      .execute();
  }

  async fijarUmbral(insumoId: string, umbralMinimo: number | null): Promise<void> {
    if (umbralMinimo === null) {
      await this.db.deleteFrom('inventario_umbrales').where('insumo_id', '=', insumoId).execute();
      return;
    }
    await this.db
      .insertInto('inventario_umbrales')
      .values({ insumo_id: insumoId, umbral_minimo: umbralMinimo })
      .onConflict((oc) => oc.column('insumo_id').doUpdateSet({ umbral_minimo: umbralMinimo, updated_at: new Date() }))
      .execute();
  }

  async listarStock(insumoId?: string): Promise<StockInsumo[]> {
    const saldos = this.db
      .selectFrom('inventario_movimientos')
      .select(['insumo_id', sql<string>`sum(cantidad)`.as('saldo'), sql<Date>`max(created_at)`.as('ultimo')])
      .groupBy('insumo_id')
      .as('m');

    let consulta = this.db
      .selectFrom('insumos as i')
      .leftJoin(saldos, 'm.insumo_id', 'i.id')
      .leftJoin('inventario_umbrales as u', 'u.insumo_id', 'i.id')
      .select(['i.id', 'i.nombre_comercial', 'i.unidad_medida', 'm.saldo', 'm.ultimo', 'u.umbral_minimo'])
      .orderBy('i.nombre_comercial')
      .orderBy('i.id');
    consulta = insumoId
      ? consulta.where('i.id', '=', insumoId)
      : consulta.where((eb) => eb.or([eb('i.estado', '=', 'ACTIVO'), eb('m.saldo', 'is not', null)]));

    const filasStock = await consulta.execute();
    if (filasStock.length === 0) return [];

    let lotesConsulta = this.db
      .selectFrom('inventario_movimientos')
      .select([
        'insumo_id',
        sql<string>`btrim(lote)`.as('lote'),
        sql<string>`sum(cantidad)`.as('saldo'),
        sql<string | null>`to_char(max(fecha_vencimiento), 'YYYY-MM-DD')`.as('fecha_vencimiento'),
      ])
      .where(sql<boolean>`lote is not null and btrim(lote) <> ''`)
      .groupBy(['insumo_id', sql`btrim(lote)`])
      .having(sql<boolean>`sum(cantidad) > 0`)
      .orderBy(sql`max(created_at) desc`);
    if (insumoId) lotesConsulta = lotesConsulta.where('insumo_id', '=', insumoId);

    const lotesFilas = await lotesConsulta.execute();
    const lotesPorInsumo = new Map<string, LoteStockInsumo[]>();
    for (const fila of lotesFilas) {
      const lote = {
        lote: fila.lote,
        cantidadDisponible: Number(fila.saldo),
        fechaVencimiento: fila.fecha_vencimiento ?? null,
      };
      const lotes = lotesPorInsumo.get(fila.insumo_id);
      if (lotes) lotes.push(lote);
      else lotesPorInsumo.set(fila.insumo_id, [lote]);
    }

    return filasStock.map((f) => {
      const cantidadDisponible = Number(f.saldo ?? 0);
      const umbralMinimo = aNumero(f.umbral_minimo);
      return {
        insumoId: f.id,
        nombreComercial: f.nombre_comercial,
        unidadMedida: f.unidad_medida,
        cantidadDisponible,
        umbralMinimo,
        bajoUmbral: estaBajoUmbral(cantidadDisponible, umbralMinimo),
        stockInsuficiente: faltanteDeStock(cantidadDisponible) > 0,
        ultimoMovimiento: f.ultimo ? new Date(f.ultimo).toISOString() : null,
        lotes: lotesPorInsumo.get(f.id) ?? [],
      };
    });
  }

  async listarMovimientos(filtro: MovimientosFiltro): Promise<MovimientoInventario[]> {
    let consulta = this.db.selectFrom('inventario_movimientos').selectAll();
    if (filtro.insumoId) consulta = consulta.where('insumo_id', '=', filtro.insumoId);
    if (filtro.tipo) consulta = consulta.where('tipo', '=', filtro.tipo);
    const filas = await consulta.orderBy('created_at', 'desc').orderBy('id', 'desc').limit(filtro.limit).execute();
    return filas.map((f) => ({
      id: f.id,
      insumoId: f.insumo_id,
      tipo: f.tipo,
      cantidad: Number(f.cantidad),
      unidad: f.unidad,
      cantidadRegistrada: aNumero(f.cantidad_registrada),
      unidadRegistrada: f.unidad_registrada,
      lote: f.lote,
      proveedor: f.proveedor,
      fecha: f.fecha,
      fechaVencimiento: f.fecha_vencimiento ?? null,
      inspeccionId: f.inspeccion_id,
      actorUsuario: f.actor_usuario,
      createdAt: f.created_at.toISOString(),
    }));
  }

  async listarPendientes(): Promise<AlertaConsumoSinConversion[]> {
    const filas = await this.db
      .selectFrom('inventario_consumos_pendientes as p')
      .innerJoin('insumos as i', 'i.id', 'p.insumo_id')
      .select(['p.inspeccion_id', 'p.insumo_id', 'p.lote', 'p.cantidad_registrada', 'p.unidad_registrada', 'p.motivo', 'p.created_at', 'i.nombre_comercial', 'i.unidad_medida'])
      .orderBy('p.created_at', 'desc')
      .execute();
    return filas.map((f) => ({
      tipo: 'CONSUMO_SIN_CONVERSION',
      insumoId: f.insumo_id,
      nombreComercial: f.nombre_comercial,
      unidadMedida: f.unidad_medida,
      inspeccionId: f.inspeccion_id,
      lote: f.lote,
      cantidadRegistrada: Number(f.cantidad_registrada),
      unidadRegistrada: f.unidad_registrada,
      motivo: f.motivo,
      registradoEn: f.created_at.toISOString(),
    }));
  }
}
