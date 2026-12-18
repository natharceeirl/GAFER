import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigServicioCorreccion } from '@gafer/contracts';
import { Inspeccion } from '../domain/inspeccion';
import { InspeccionRepositoryMemory } from '../infrastructure/inspeccion.repository.memory';
import { DatosCorreccionRepository, OperacionEnviada } from '../domain/ports/datos-correccion.repository';
import { ObtenerDatosCorreccionUseCase } from './obtener-datos-correccion.usecase';

const INSPECCION_ID = '11111111-1111-4111-8111-111111111111';
const SERVICIO_ID = '22222222-2222-4222-8222-222222222222';
const AUTOR = '33333333-3333-4333-8333-333333333333';
const OTRO = '44444444-4444-4444-8444-444444444444';
const PLANO = '55555555-5555-4555-8555-555555555555';
const ESTACION = '66666666-6666-4666-8666-666666666666';
const INSUMO_AUTORIZADO = '77777777-7777-4777-8777-777777777777';
const INSUMO_RETIRADO = '88888888-8888-4888-8888-888888888888';
const EQUIPO_AUTORIZADO = '99999999-9999-4999-8999-999999999999';
const EQUIPO_RETIRADO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const config: ConfigServicioCorreccion = {
  proyectoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  sedeDireccion: 'Av. Lima 123',
  tipoServicio: 'DRT',
  requiereCertificado: true,
  insumosAutorizados: [
    { insumoId: INSUMO_AUTORIZADO, nombreComercial: 'Cebo A', principioActivo: 'Brodifacoum', dosisReferencial: '1 bloque', unidadMedida: 'BLOQUE' },
  ],
  equiposAutorizados: [{ id: EQUIPO_AUTORIZADO, nombre: 'Aspersora', codigoInterno: 'EQ-1', tipo: 'ASPERSION' }],
  dosisReferencial: { [INSUMO_AUTORIZADO]: '1 bloque' },
};

class DatosFalsos implements DatosCorreccionRepository {
  constructor(public operaciones: OperacionEnviada[], public cfg: ConfigServicioCorreccion | null = config) {}
  async operacionesEnviadas() {
    return this.operaciones;
  }
  async configServicio() {
    return this.cfg;
  }
}

async function preparar(opciones: { estado?: 'OBSERVADO' | 'BORRADOR' | 'CERRADO'; operaciones?: OperacionEnviada[]; snapshot?: Record<string, unknown>; cfg?: ConfigServicioCorreccion | null } = {}) {
  const repo = new InspeccionRepositoryMemory();
  await repo.guardar(
    new Inspeccion({
      id: INSPECCION_ID,
      servicioId: SERVICIO_ID,
      codigoInspeccion: 'INSP-001',
      fechaEjecucion: '2026-12-01',
      estado: opciones.estado ?? 'OBSERVADO',
      tecnicosParticipantes: [{ id: AUTOR, nombre: 'Autor' }, { id: OTRO, nombre: 'Otro' }],
      snapshotCatalogos: opciones.snapshot ?? {},
    }),
  );
  const datos = new DatosFalsos(opciones.operaciones ?? [], opciones.cfg === undefined ? config : opciones.cfg);
  return new ObtenerDatosCorreccionUseCase(repo, datos);
}

const op = (accion: string, payload: Record<string, unknown>, actorId = AUTOR): OperacionEnviada => ({ accion, actorId, payload });
const meta = { operationId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', clienteTimestamp: '2026-12-01T10:00:00.000Z', actorIdDeclarado: OTRO };

describe('ObtenerDatosCorreccionUseCase', () => {
  it('404 si la inspección no existe', async () => {
    const uc = await preparar();
    await expect(uc.ejecutar('00000000-0000-4000-8000-000000000000', { id: AUTOR, esTecnico: true })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('403 si un técnico no participa en la inspección', async () => {
    const uc = await preparar();
    await expect(uc.ejecutar(INSPECCION_ID, { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', esTecnico: true })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each(['BORRADOR', 'CERRADO'] as const)('409 si la inspección está %s y no OBSERVADO', async (estado) => {
    const uc = await preparar({ estado });
    await expect(uc.ejecutar(INSPECCION_ID, { id: AUTOR, esTecnico: true })).rejects.toBeInstanceOf(ConflictException);
  });

  it('sin nada enviado devuelve campo y acta nulos con la configuración del servicio', async () => {
    const uc = await preparar();
    const r = await uc.ejecutar(INSPECCION_ID, { id: AUTOR, esTecnico: true });
    expect(r.campo).toBeNull();
    expect(r.acta).toBeNull();
    expect(r.inspeccionId).toBe(INSPECCION_ID);
    expect(r.configServicio.insumosAutorizados.map((i) => i.insumoId)).toEqual([INSUMO_AUTORIZADO]);
    expect(r.configServicio.requiereCertificado).toBe(true);
  });

  it('toma el último formulario y el último acta y quita los metadatos de la sincronización', async () => {
    const uc = await preparar({
      operaciones: [
        op('REGISTRO_SERVICIO_CAMPO', { servicioId: SERVICIO_ID, version: 1, ...meta }),
        op('REGISTRO_SERVICIO_DRT', { servicioId: SERVICIO_ID, planillaEstaciones: [], viejo: true, ...meta }),
        op('REGISTRO_SERVICIO_CAMPO', { servicioId: SERVICIO_ID, version: 2, ...meta }),
        op('REGISTRO_SERVICIO_DRT', { servicioId: SERVICIO_ID, planillaEstaciones: [], viejo: false, ...meta }),
        op('SOLICITUD_CORRECCION', { motivo: 'no es del formulario' }),
      ],
    });
    const r = await uc.ejecutar(INSPECCION_ID, { id: AUTOR, esTecnico: true });
    expect(r.campo).toEqual({ servicioId: SERVICIO_ID, version: 2 });
    expect(r.acta).toEqual({ servicioId: SERVICIO_ID, planillaEstaciones: [], viejo: false });
  });

  it('restaura en las estaciones del acta lo que el esquema del acta descarta, con la misma identidad (plano, número)', async () => {
    const uc = await preparar({
      operaciones: [
        op('REGISTRO_ESTACION', { numeroEstacion: 1, planoId: PLANO, estacionId: 'viejo', posicionEnImagen: { x: 0.1, y: 0.1 }, ...meta }),
        op('REGISTRO_ESTACION', { numeroEstacion: 1, planoId: PLANO, estacionId: ESTACION, posicionEnImagen: { x: 0.25, y: 0.5 }, tipoDispositivo: 'CEBADERO', ...meta }),
        op('ACTUALIZACION_ESTACION', { numeroEstacion: 2, estacionId: 'sin-plano', posicionEnImagen: { x: 0.9, y: 0.9 }, ...meta }),
        op('REGISTRO_SERVICIO_DRT', {
          servicioId: SERVICIO_ID,
          planillaEstaciones: [
            { numero: 1, planoId: PLANO, estado: 'SIN_CONSUMO' },
            { numero: 1, estado: 'SIN_CONSUMO' },
            { numero: 2, estado: 'SIN_CONSUMO', tipoDispositivo: 'TRAMPA' },
          ],
          ...meta,
        }),
      ],
    });
    const r = await uc.ejecutar(INSPECCION_ID, { id: AUTOR, esTecnico: true });
    const est = (r.acta as { planillaEstaciones: Array<Record<string, unknown>> }).planillaEstaciones;
    expect(est[0]).toMatchObject({ numero: 1, planoId: PLANO, estacionId: ESTACION, posicionEnImagen: { x: 0.25, y: 0.5 }, tipoDispositivo: 'CEBADERO' });
    // Sin plano no se confunde con la estación 1 de un plano.
    expect(est[1]).toEqual({ numero: 1, estado: 'SIN_CONSUMO' });
    // Lo que el acta ya traía no se pisa.
    expect(est[2]).toMatchObject({ numero: 2, estacionId: 'sin-plano', tipoDispositivo: 'TRAMPA' });
  });

  describe('DNI del personal', () => {
    const campo = (actorId: string) =>
      op('REGISTRO_SERVICIO_CAMPO', { servicioId: SERVICIO_ID, personalDetalle: [{ nombre: 'Ana', cargo: 'Operador', dni: '12345678' }], datos: { anidado: [{ dniResponsable: '87654321' }] } }, actorId);

    it('lo conserva para el técnico que envió el formulario', async () => {
      const uc = await preparar({ operaciones: [campo(AUTOR)] });
      const r = await uc.ejecutar(INSPECCION_ID, { id: AUTOR, esTecnico: true });
      expect((r.campo as any).personalDetalle[0].dni).toBe('12345678');
    });

    it('lo deja vacío (en todo el payload) para otro técnico participante', async () => {
      const uc = await preparar({ operaciones: [campo(AUTOR)] });
      const r = await uc.ejecutar(INSPECCION_ID, { id: OTRO, esTecnico: true });
      expect((r.campo as any).personalDetalle[0]).toEqual({ nombre: 'Ana', cargo: 'Operador', dni: '' });
      expect((r.campo as any).datos.anidado[0].dniResponsable).toBe('');
    });

    it('lo conserva para un supervisor o administrador', async () => {
      const uc = await preparar({ operaciones: [campo(AUTOR)] });
      const r = await uc.ejecutar(INSPECCION_ID, { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', esTecnico: false });
      expect((r.campo as any).personalDetalle[0].dni).toBe('12345678');
    });
  });

  it('suma a la configuración los insumos y equipos del último cierre que ya no están autorizados', async () => {
    const uc = await preparar({
      snapshot: {
        insumos: [
          { insumoId: INSUMO_AUTORIZADO, nombreHistorico: 'Cebo A', principioActivo: 'Brodifacoum', unidadMedida: 'BLOQUE', dosisAplicada: '1' },
          { insumoId: INSUMO_RETIRADO, nombreHistorico: 'Cebo viejo', principioActivo: 'Bromadiolona', unidadMedida: 'G', registroDigesa: 'RD-1', concentracion: '0.005%', dosisAplicada: '2 g' },
        ],
        equipos: [
          { equipoId: EQUIPO_AUTORIZADO, nombre: 'Aspersora', codigoInterno: 'EQ-1', tipo: 'ASPERSION' },
          { equipoId: EQUIPO_RETIRADO, nombre: 'Nebulizador', codigoInterno: 'EQ-9', tipo: 'NEBULIZACION' },
        ],
      },
    });
    const r = await uc.ejecutar(INSPECCION_ID, { id: AUTOR, esTecnico: true });
    expect(r.configServicio.insumosAutorizados.map((i) => i.insumoId)).toEqual([INSUMO_AUTORIZADO, INSUMO_RETIRADO]);
    expect(r.configServicio.insumosAutorizados[1]).toMatchObject({ nombreComercial: 'Cebo viejo', dosisReferencial: '2 g', registroDigesa: 'RD-1', concentracion: '0.005%' });
    expect(r.configServicio.equiposAutorizados.map((e) => e.id)).toEqual([EQUIPO_AUTORIZADO, EQUIPO_RETIRADO]);
    expect(r.configServicio.equiposAutorizados[1]).toMatchObject({ nombre: 'Nebulizador', codigoInterno: 'EQ-9', tipo: 'NEBULIZACION' });
  });

  it('404 si el servicio de la inspección ya no existe', async () => {
    const uc = await preparar({ cfg: null });
    await expect(uc.ejecutar(INSPECCION_ID, { id: AUTOR, esTecnico: true })).rejects.toBeInstanceOf(NotFoundException);
  });
});
