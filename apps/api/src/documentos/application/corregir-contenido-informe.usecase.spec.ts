import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EdicionContenidoInformeSchema } from '@gafer/contracts';
import { RolesGuard } from '../../auth/infrastructure/guards/roles.guard';
import { CorreccionContenidoMemory } from '../infrastructure/correccion-contenido.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { CorreccionContenidoController } from '../infrastructure/correccion-contenido.controller';
import type { BaseContenidoInforme } from '../domain/correccion-contenido';
import type { VerificadorClaveSupervisor } from '../domain/ports/verificador-clave-supervisor.port';
import { LimiteConfirmacionClaveMemory } from '../infrastructure/limite-confirmacion-clave.memory';
import { CorregirContenidoInformeUseCase, LeerEdicionContenidoUseCase } from './corregir-contenido-informe.usecase';

const SUPERVISOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
const ADMIN = { id: '22222222-2222-4222-8222-222222222222', usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' };
const TECNICO = { id: '33333333-3333-4333-8333-333333333333', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
const INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';
const OTRO_INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e60';

function base(): BaseContenidoInforme {
  return {
    snapshot: {
      insumos: [{ insumoId: INSUMO, nombreHistorico: 'Cipermetrina', lote: 'L-1', vencimiento: '2027-01-31', cantidadUtilizada: 1, unidad: 'L', zonas: 'Almacén', concentracion: '25 %', dosisAplicada: '5 ml/L' }],
      equipos: [],
      personal: [{ nombreCompleto: 'María Paredes', cargo: 'Técnica' }],
    },
    registro: {
      origen: 'CAMPO', metodos: ['Aspersión'], condiciones: { temperatura: '22', humedad: null, viento: null },
      diagnostico: { estadoGeneral: 'Bueno', nivelInfestacion: 'Bajo', hallazgos: [], detalle: null }, acciones: [],
      areaTratadaM2: null, controlRoedores: null, conformidad: { nombre: null, cargo: null, responsableNoDisponible: true, motivo: null },
      certificado: { numero: null, vencimiento: null },
    },
    observaciones: { observaciones: [], recomendaciones: [] },
    tecnicos: [],
  };
}

const insumo = { insumoId: INSUMO, lote: 'L-2', vencimiento: '2027-06-30', cantidad: 2, concentracion: '25 %', dosis: '5 ml/L', zonas: 'Almacén' };

function montar(
  estado: 'ENVIADO_A_REVISION' | 'OBSERVADO' | 'APROBADO' | 'ENVIADO' | 'CERRADO' = 'ENVIADO_A_REVISION',
  verificador?: VerificadorClaveSupervisor,
  limite?: LimiteConfirmacionClaveMemory,
) {
  const memoria = new CorreccionContenidoMemory();
  memoria.documentos.set('doc-1', { id: 'doc-1', tipo: 'INFORME', estado, inspeccionId: 'insp-1' });
  memoria.bases.set('insp-1', base());
  memoria.catalogoVigente = {
    insumos: [{ id: OTRO_INSUMO, nombre: 'Deltametrina', unidad: 'kg', concentracion: '5 %', congelado: { insumoId: OTRO_INSUMO, nombreHistorico: 'Deltametrina' } }],
    equipos: [],
    personal: [],
  };
  const lectura = new LeerEdicionContenidoUseCase(memoria, memoria);
  const corregir = new CorregirContenidoInformeUseCase(memoria, memoria, new TransaccionMemory(), lectura, verificador, limite);
  return { memoria, lectura, corregir };
}

describe('Corregir el contenido del informe antes de aprobarlo', () => {
  it.each(['edicion', 'corregir'] as const)('restringe %s a Administrador y Supervisor', (metodo) => {
    const guardia = new RolesGuard(new Reflector());
    const acceso = (cargo: string) => guardia.canActivate({
      getHandler: () => CorreccionContenidoController.prototype[metodo],
      getClass: () => CorreccionContenidoController,
      switchToHttp: () => ({ getRequest: () => ({ user: { cargo } }) }),
    } as unknown as ExecutionContext);
    expect(acceso('ADMINISTRADOR')).toBe(true);
    expect(acceso('SUPERVISOR')).toBe(true);
    expect(() => acceso('TECNICO_OPERADOR')).toThrow(ForbiddenException);
  });

  it('el técnico no corrige aunque llegue al caso de uso (403)', async () => {
    const { corregir } = montar();
    await expect(corregir.ejecutar('doc-1', TECNICO, { version: 0, cambios: { areas: 'Cocina' } })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('exige la contraseña del Supervisor y rechaza una incorrecta sin guardar ni auditar', async () => {
    const verificar = jest.fn().mockResolvedValue(false);
    const { corregir, memoria } = montar('ENVIADO_A_REVISION', { verificar });
    const solicitud = { version: 0, cambios: { areas: 'Cocina' } };
    await expect(corregir.ejecutar('doc-1', SUPERVISOR, solicitud)).rejects.toMatchObject({
      status: 403,
      message: 'Confirme su contraseña de Supervisor para guardar correcciones.',
    });
    expect(verificar).not.toHaveBeenCalled();
    await expect(corregir.ejecutar('doc-1', SUPERVISOR, { ...solicitud, claveConfirmacion: 'prueba-incorrecta' }))
      .rejects.toMatchObject({ status: 403, message: 'La contraseña de Supervisor es incorrecta.' });
    expect(verificar).toHaveBeenCalledWith(SUPERVISOR.id, 'prueba-incorrecta');
    expect(await memoria.correcciones('doc-1')).toMatchObject({ version: 0 });
    expect(memoria.eventos).toHaveLength(0);
  });

  it('verifica al Supervisor por id y guarda solo los cambios del informe', async () => {
    const verificar = jest.fn().mockResolvedValue(true);
    const { corregir, memoria } = montar('ENVIADO_A_REVISION', { verificar });
    const resultado = await corregir.ejecutar('doc-1', SUPERVISOR, {
      version: 0, cambios: { areas: 'Cocina' }, claveConfirmacion: 'prueba-correcta',
    });
    expect(verificar).toHaveBeenCalledWith(SUPERVISOR.id, 'prueba-correcta');
    expect(resultado).toMatchObject({ version: 1, valores: { areas: 'Cocina' } });
    expect(await memoria.correcciones('doc-1')).toEqual({ version: 1, correcciones: { areas: 'Cocina' } });
    expect(memoria.eventos[0].diferencias).toEqual([{ campo: 'areas', anterior: null, nuevo: 'Cocina', original: null }]);
  });

  it('tras 5 confirmaciones incorrectas responde 429 durante 15 minutos, sin verificar ni guardar, y audita cada fallo', async () => {
    const verificar = jest.fn().mockResolvedValue(false);
    let ahora = Date.now();
    const limite = new LimiteConfirmacionClaveMemory(() => ahora);
    const { corregir, memoria } = montar('ENVIADO_A_REVISION', { verificar }, limite);
    const incorrecta = { version: 0, cambios: { areas: 'Cocina' }, claveConfirmacion: 'prueba-incorrecta' };

    for (let intento = 1; intento <= 4; intento++) {
      await expect(corregir.ejecutar('doc-1', SUPERVISOR, incorrecta)).rejects.toMatchObject({ status: 403 });
    }
    await expect(corregir.ejecutar('doc-1', SUPERVISOR, incorrecta)).rejects.toMatchObject({
      status: 429,
      message: 'Demasiadas confirmaciones de contraseña incorrectas. Vuelva a intentar en 15 minutos.',
    });
    expect(limite.fallos).toEqual(Array.from({ length: 5 }, () => ({ actor: SUPERVISOR, documentoId: 'doc-1' })));
    expect(limite.bloqueos).toEqual([{ actor: SUPERVISOR, documentoId: 'doc-1' }]);

    // Bloqueado: ni la contraseña correcta se verifica.
    verificar.mockClear().mockResolvedValue(true);
    await expect(corregir.ejecutar('doc-1', SUPERVISOR, { ...incorrecta, claveConfirmacion: 'prueba-correcta' }))
      .rejects.toMatchObject({ status: 429 });
    expect(verificar).not.toHaveBeenCalled();
    expect(await memoria.correcciones('doc-1')).toMatchObject({ version: 0 });

    // Vencido el bloqueo, la contraseña correcta guarda y reinicia el contador.
    ahora += 15 * 60_000;
    await expect(corregir.ejecutar('doc-1', SUPERVISOR, { ...incorrecta, claveConfirmacion: 'prueba-correcta' }))
      .resolves.toMatchObject({ version: 1 });
    expect(await limite.bloqueadoHasta(SUPERVISOR.id)).toBeNull();
  });

  it('con intentos incorrectos simultáneos verifica a lo sumo 5 contraseñas', async () => {
    const verificar = jest.fn(async () => {
      await new Promise((resolver) => setTimeout(resolver, 5));
      return false;
    });
    const limite = new LimiteConfirmacionClaveMemory();
    const { corregir, memoria } = montar('ENVIADO_A_REVISION', { verificar }, limite);
    const respuestas = await Promise.allSettled(Array.from({ length: 20 }, (_, i) =>
      corregir.ejecutar('doc-1', SUPERVISOR, { version: 0, cambios: { areas: 'Cocina' }, claveConfirmacion: `prueba-${i}` })));

    expect(verificar).toHaveBeenCalledTimes(5);
    const estados = respuestas.map((r) => (r.status === 'rejected' ? r.reason.getStatus() : 200));
    expect(estados.filter((s) => s === 403)).toHaveLength(4);
    expect(estados.filter((s) => s === 429)).toHaveLength(16);
    expect(limite.fallos).toHaveLength(5);
    expect(limite.bloqueos).toHaveLength(1);
    expect(await memoria.correcciones('doc-1')).toMatchObject({ version: 0 });
  });

  it('la contraseña correcta en el quinto intento guarda y no deja bloqueo', async () => {
    const verificar = jest.fn().mockResolvedValue(false);
    const limite = new LimiteConfirmacionClaveMemory();
    const { corregir } = montar('ENVIADO_A_REVISION', { verificar }, limite);
    const solicitud = { version: 0, cambios: { areas: 'Cocina' }, claveConfirmacion: 'x' };
    for (let intento = 1; intento <= 4; intento++) await expect(corregir.ejecutar('doc-1', SUPERVISOR, solicitud)).rejects.toMatchObject({ status: 403 });
    verificar.mockResolvedValue(true);
    await expect(corregir.ejecutar('doc-1', SUPERVISOR, solicitud)).resolves.toMatchObject({ version: 1 });
    expect(await limite.bloqueadoHasta(SUPERVISOR.id)).toBeNull();
    expect(limite.bloqueos).toHaveLength(0);
  });

  it('una confirmación correcta reinicia el contador de fallos', async () => {
    const verificar = jest.fn().mockResolvedValue(false);
    const limite = new LimiteConfirmacionClaveMemory();
    const { corregir } = montar('ENVIADO_A_REVISION', { verificar }, limite);
    const solicitud = (version: number) => ({ version, cambios: { areas: `Cocina ${version}` }, claveConfirmacion: 'x' });

    for (let intento = 1; intento <= 4; intento++) {
      await expect(corregir.ejecutar('doc-1', SUPERVISOR, solicitud(0))).rejects.toMatchObject({ status: 403 });
    }
    verificar.mockResolvedValueOnce(true);
    await expect(corregir.ejecutar('doc-1', SUPERVISOR, solicitud(0))).resolves.toMatchObject({ version: 1 });
    await expect(corregir.ejecutar('doc-1', SUPERVISOR, solicitud(1))).rejects.toMatchObject({ status: 403 });
  });

  it('permite que el Administrador guarde sin confirmar contraseña', async () => {
    const verificar = jest.fn();
    const { corregir } = montar('ENVIADO_A_REVISION', { verificar });
    await expect(corregir.ejecutar('doc-1', ADMIN, { version: 0, cambios: { areas: 'Cocina' } }))
      .resolves.toMatchObject({ version: 1 });
    expect(verificar).not.toHaveBeenCalled();
  });

  it.each(['APROBADO', 'ENVIADO'] as const)('rechaza corregir un informe %s (409): se modifica reabriéndolo', async (estado) => {
    const { corregir, memoria } = montar(estado);
    await expect(corregir.ejecutar('doc-1', ADMIN, { version: 0, cambios: { areas: 'Cocina' } })).rejects.toBeInstanceOf(ConflictException);
    expect(memoria.eventos).toHaveLength(0);
  });

  it('rechaza un reporte (409), un documento inexistente o sin inspección (404)', async () => {
    const { corregir, memoria } = montar();
    memoria.documentos.set('rep-1', { id: 'rep-1', tipo: 'REPORTE', estado: 'ENVIADO_A_REVISION', inspeccionId: 'insp-1' });
    memoria.documentos.set('sin-insp', { id: 'sin-insp', tipo: 'INFORME', estado: 'ENVIADO_A_REVISION', inspeccionId: null });
    const cambios = { version: 0, cambios: { areas: 'Cocina' } };
    await expect(corregir.ejecutar('rep-1', SUPERVISOR, cambios)).rejects.toBeInstanceOf(ConflictException);
    await expect(corregir.ejecutar('nada', SUPERVISOR, cambios)).rejects.toBeInstanceOf(NotFoundException);
    await expect(corregir.ejecutar('sin-insp', SUPERVISOR, cambios)).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each(['ENVIADO_A_REVISION', 'OBSERVADO', 'CERRADO'] as const)('guarda la corrección en %s y audita cada campo con su valor anterior y nuevo', async (estado) => {
    const { corregir, memoria } = montar(estado);
    const edicion = await corregir.ejecutar('doc-1', SUPERVISOR, {
      version: 0,
      cambios: { insumos: [insumo], observaciones: ['Humedad elevada'] },
    });
    expect(EdicionContenidoInformeSchema.parse(edicion)).toMatchObject({ version: 1, editable: true });
    expect(edicion.valores.insumos[0]).toMatchObject({ lote: 'L-2', vencimiento: '2027-06-30', cantidad: 2, nombre: 'Cipermetrina' });
    expect(edicion.valores.observaciones).toEqual(['Humedad elevada']);
    expect(memoria.eventos).toHaveLength(1);
    expect(memoria.eventos[0]).toMatchObject({ actor: SUPERVISOR, version: 1, estadoDocumento: estado, autorizadoPor: null });
    expect(memoria.eventos[0].diferencias).toEqual([
      { campo: 'observaciones', anterior: [], nuevo: ['Humedad elevada'], original: [] },
      { campo: 'insumos[0].lote', anterior: 'L-1', nuevo: 'L-2', original: 'L-1' },
      { campo: 'insumos[0].vencimiento', anterior: '2027-01-31', nuevo: '2027-06-30', original: '2027-01-31' },
      { campo: 'insumos[0].cantidad', anterior: 1, nuevo: 2, original: 1 },
    ]);
    // Lo registrado por el técnico no cambia: la corrección va aparte.
    expect(await memoria.baseContenido('insp-1')).toEqual(base());
  });

  it('rechaza un guardado basado en una versión vieja (409) sin pisar al otro', async () => {
    const { corregir, memoria } = montar();
    await corregir.ejecutar('doc-1', SUPERVISOR, { version: 0, cambios: { areas: 'Cocina' } });
    await expect(corregir.ejecutar('doc-1', ADMIN, { version: 0, cambios: { areas: 'Patio' } })).rejects.toBeInstanceOf(ConflictException);
    expect((await memoria.correcciones('doc-1'))).toEqual({ correcciones: { areas: 'Cocina' }, version: 1 });
    const segunda = await corregir.ejecutar('doc-1', ADMIN, { version: 1, cambios: { areas: 'Patio' } });
    expect(segunda.version).toBe(2);
    expect(memoria.eventos[1].diferencias).toEqual([{ campo: 'areas', anterior: 'Cocina', nuevo: 'Patio', original: null }]);
  });

  it('sin cambios reales no sube la versión ni audita', async () => {
    const { corregir, memoria } = montar();
    const edicion = await corregir.ejecutar('doc-1', SUPERVISOR, { version: 0, cambios: { metodos: ['Aspersión'] } });
    expect(edicion.version).toBe(0);
    expect(memoria.eventos).toHaveLength(0);
  });

  it('rechaza un insumo que no está autorizado para el servicio (400)', async () => {
    const { corregir } = montar();
    const ajeno = { ...insumo, insumoId: '00000000-0000-4000-8000-000000000000' };
    await expect(corregir.ejecutar('doc-1', SUPERVISOR, { version: 0, cambios: { insumos: [ajeno] } })).rejects.toBeInstanceOf(BadRequestException);
    const autorizado = await corregir.ejecutar('doc-1', SUPERVISOR, { version: 0, cambios: { insumos: [insumo, { ...insumo, insumoId: OTRO_INSUMO }] } });
    expect(autorizado.valores.insumos[1]).toMatchObject({ nombre: 'Deltametrina', unidad: 'kg' });
  });

  it('tras la reapertura del Administrador, registra quién autorizó la corrección', async () => {
    const { corregir, memoria } = montar('OBSERVADO');
    const reapertura = { usuario: 'ADM.UNO', rol: 'ADMINISTRADOR', fecha: '2026-12-24T14:00:00.000Z', motivo: 'Error en el lote informado' };
    memoria.reaperturas.set('doc-1', reapertura);
    const edicion = await corregir.ejecutar('doc-1', SUPERVISOR, { version: 0, cambios: { areas: 'Cocina' } });
    expect(memoria.eventos[0].autorizadoPor).toEqual(reapertura);
    expect(edicion.correcciones[0]).toMatchObject({
      campo: 'areas', anterior: null, nuevo: 'Cocina', actorUsuario: 'SUP.UNO', autorizadoPor: { usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' },
    });
  });

  it('la lectura indica si se puede editar y por qué no; las opciones solo si se puede', async () => {
    const editable = await montar('OBSERVADO').lectura.ejecutar('doc-1');
    expect(editable).toMatchObject({ editable: true, motivoNoEditable: null, version: 0 });
    expect(editable.opciones.insumos).toEqual([{ id: OTRO_INSUMO, nombre: 'Deltametrina', unidad: 'kg', concentracion: '5 %' }]);
    const aprobado = await montar('APROBADO').lectura.ejecutar('doc-1');
    expect(aprobado).toMatchObject({ editable: false, motivoNoEditable: expect.stringContaining('reabrirlo') });
    expect(aprobado.opciones).toEqual({ insumos: [], equipos: [], personal: [] });
    await expect(montar().lectura.ejecutar('nada')).rejects.toBeInstanceOf(NotFoundException);
  });
});
