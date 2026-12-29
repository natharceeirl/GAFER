import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cerrarBaseDeDatos, inicializarBaseDeDatos, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { LotesDescargadosRepository } from './lotes-descargados.repository';

const lote = (l: string) => ({ lote: l, cantidadDisponible: 2, unidadMedida: 'L' });
const servicio = (insumoId: string, lotes?: ReturnType<typeof lote>[]) => ({ insumosAutorizados: [{ insumoId, lotesDisponibles: lotes }] });

describe('lotes descargados en el teléfono', () => {
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
  });
  afterEach(() => cerrarBaseDeDatos());

  const agenda = (usuario: string, fecha: string, visitas: unknown, en: string) =>
    obtenerBaseDeDatos().runAsync('INSERT INTO agenda_cache (usuario_id, fecha, payload_json, actualizado_en) VALUES (?, ?, ?, ?)', [usuario, fecha, JSON.stringify({ fecha, visitas }), en]);
  const sedes = (servicios: unknown, en: string) =>
    obtenerBaseDeDatos().runAsync('INSERT INTO sedes_cache (clave, payload_json, actualizado_en) VALUES (?, ?, ?)', ['sedes-activas', JSON.stringify({ sedes: [{ servicios }] }), en]);

  it('usa la descarga más reciente de cada insumo, con su hora', async () => {
    await agenda('t1', '2026-12-27', [servicio('a', [lote('VIEJO')])], '2026-12-27T10:00:00Z');
    await agenda('t1', '2026-12-28', [servicio('a', [lote('A1')]), servicio('c')], '2026-12-28T10:00:00Z');
    await agenda('otro', '2026-12-28', [servicio('a', [lote('AJENO')])], '2026-12-28T23:00:00Z');
    await sedes([servicio('a', [lote('A2')]), servicio('b', [])], '2026-12-28T11:00:00Z');
    const r = await new LotesDescargadosRepository().obtener('t1');
    expect(r.get('a')).toEqual({ lotes: [lote('A2')], actualizadoEn: '2026-12-28T11:00:00Z' });
    expect(r.get('b')?.lotes).toEqual([]);
    expect(r.has('c')).toBe(false);
  });

  it('sin copias, o con una copia dañada, no hay lotes', async () => {
    expect((await new LotesDescargadosRepository().obtener('t1')).size).toBe(0);
    await obtenerBaseDeDatos().runAsync('INSERT INTO agenda_cache (usuario_id, fecha, payload_json, actualizado_en) VALUES (?, ?, ?, ?)', ['t1', 'x', '{roto', 'x']);
    expect((await new LotesDescargadosRepository().obtener('t1')).size).toBe(0);
  });
});
