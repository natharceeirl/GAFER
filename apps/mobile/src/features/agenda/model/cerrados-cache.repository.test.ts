import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { CerradosCacheRepository } from './cerrados-cache.repository';

const TECNICO = '33333333-3333-4000-8000-000000000001';
const servicio = {
  id: 'c1111111-2222-4000-8000-000000000011',
  servicioId: 'd1111111-1111-4000-8000-000000000011',
  codigoInspeccion: 'GAFER-2026-KALLPA-099',
  estado: 'CERRADO' as const,
  versionSync: 2,
  fechaEjecucion: '2026-11-03',
  horaInicio: '09:00',
  horaFin: '11:30',
  tecnicosParticipantes: [{ id: TECNICO, nombre: 'Juan Perez' }],
  puedeSolicitarCorreccion: true,
  clienteRazonSocial: 'KALLPA GENERACIÓN S.A.',
  sedeNombre: 'CENTRAL_CHILCA',
  servicioTipo: 'DSF' as const,
};

describe('CerradosCacheRepository', () => {
  let repo: CerradosCacheRepository;
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    repo = new CerradosCacheRepository();
  });
  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  it('guarda y devuelve la última lista por técnico, con la hora de descarga', async () => {
    await repo.guardar(TECNICO, [servicio] as never);
    const guardado = await repo.obtener(TECNICO);
    expect(guardado?.servicios).toHaveLength(1);
    expect(guardado?.servicios[0].codigoInspeccion).toBe('GAFER-2026-KALLPA-099');
    expect(Number.isNaN(Date.parse(guardado?.actualizadoEn ?? ''))).toBe(false);
    expect(await repo.obtener('otro-tecnico')).toBeNull();
  });

  it('un registro dañado se trata como ausente', async () => {
    await obtenerBaseDeDatos().runAsync('INSERT INTO sedes_cache VALUES (?, ?, ?)', [
      `servicios-cerrados:${TECNICO}`,
      '{no es json',
      'x',
    ]);
    expect(await repo.obtener(TECNICO)).toBeNull();
  });
});
