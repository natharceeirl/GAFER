import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { AgendaCacheRepository } from './agenda-cache.repository';
import { crearVisitasDePrueba } from './agenda.fixtures';

const TECNICO = '33333333-3333-4000-8000-000000000001';
const agenda = (fecha: string) => ({ fecha, visitas: crearVisitasDePrueba(fecha, TECNICO) as never });

describe('AgendaCacheRepository (GAF-112)', () => {
  let repo: AgendaCacheRepository;
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    repo = new AgendaCacheRepository();
  });
  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  it('guarda y devuelve la agenda por técnico y fecha; reemplaza la anterior', async () => {
    await repo.guardar(TECNICO, agenda('2026-11-30'));
    await repo.guardar(TECNICO, { fecha: '2026-11-30', visitas: [] });
    expect((await repo.obtener(TECNICO, '2026-11-30'))?.visitas).toEqual([]);
    expect(await repo.obtener(TECNICO, '2026-12-01')).toBeNull();
    expect(await repo.obtener('otro-tecnico', '2026-11-30')).toBeNull();
  });

  it('un registro dañado o que ya no cumple el contrato se trata como ausente', async () => {
    const db = obtenerBaseDeDatos();
    await db.runAsync('INSERT INTO agenda_cache VALUES (?, ?, ?, ?)', [TECNICO, '2026-11-30', '{no es json', 'x']);
    expect(await repo.obtener(TECNICO, '2026-11-30')).toBeNull();
    await db.runAsync('UPDATE agenda_cache SET payload_json = ?', [JSON.stringify({ fecha: '2026-11-30', visitas: [{ id: 1 }] })]);
    expect(await repo.obtener(TECNICO, '2026-11-30')).toBeNull();
  });
});
