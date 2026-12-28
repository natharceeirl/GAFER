import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EdicionSeleccionPdfInformeSchema } from '@gafer/contracts';
import { RolesGuard } from '../../auth/infrastructure/guards/roles.guard';
import { anexosConInsumoDesdeSnapshot } from '../domain/contenido-pdf-inspeccion';
import { CorreccionContenidoMemory } from '../infrastructure/correccion-contenido.memory';
import { EvidenciasInspeccionMemory } from '../infrastructure/evidencias-inspeccion.memory';
import { SeleccionPdfMemory } from '../infrastructure/seleccion-pdf.memory';
import { SeleccionPdfController } from '../infrastructure/seleccion-pdf.controller';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { LeerSeleccionPdfUseCase, SeleccionarPdfInformeUseCase } from './seleccionar-pdf-informe.usecase';

const SUPERVISOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
const ADMIN = { id: '22222222-2222-4222-8222-222222222222', usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' };
const TECNICO = { id: '33333333-3333-4333-8333-333333333333', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
const INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';
const foto = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

type Estado = 'CERRADO' | 'ENVIADO_A_REVISION' | 'OBSERVADO' | 'APROBADO' | 'ENVIADO';

function montar(estado: Estado = 'ENVIADO_A_REVISION', cantidadFotos = 3) {
  const documentos = new CorreccionContenidoMemory();
  documentos.documentos.set('doc-1', { id: 'doc-1', tipo: 'INFORME', estado, inspeccionId: 'insp-1' });
  const memoria = new SeleccionPdfMemory();
  memoria.anexos.set('doc-1', anexosConInsumoDesdeSnapshot({
    insumos: [{ insumoId: INSUMO, nombreHistorico: 'Cipermetrina', registroDigesa: 'D-1', fichaTecnicaKey: 'f.pdf', hojaMsdsKey: 'm.pdf', resolucionKey: 'r.pdf' }],
  }));
  const evidencias = new EvidenciasInspeccionMemory();
  for (let i = 1; i <= cantidadFotos; i++) {
    evidencias.agregar('insp-1', { id: foto(i), tipo: 'PHOTO', storageKey: `k/${i}.jpg`, capturadaEn: `2026-12-01T15:0${i % 10}:00.000Z`, recibidaEn: '2026-12-01T16:00:00.000Z' });
  }
  evidencias.agregar('insp-1', { id: 'firma-1', tipo: 'SIGNATURE', storageKey: 'k/f.png', capturadaEn: '2026-12-01T15:30:00.000Z' });
  const lectura = new LeerSeleccionPdfUseCase(documentos, memoria, memoria, evidencias);
  const seleccionar = new SeleccionarPdfInformeUseCase(documentos, memoria, memoria, evidencias, new TransaccionMemory(), lectura);
  return { documentos, memoria, evidencias, lectura, seleccionar };
}

describe('Elegir los anexos y las fotografías del PDF del informe (Spec §4, §6.1, §9)', () => {
  it.each(['leer', 'seleccionar'] as const)('restringe %s a Administrador y Supervisor', (metodo) => {
    const guardia = new RolesGuard(new Reflector());
    const acceso = (cargo: string) => guardia.canActivate({
      getHandler: () => SeleccionPdfController.prototype[metodo],
      getClass: () => SeleccionPdfController,
      switchToHttp: () => ({ getRequest: () => ({ user: { cargo } }) }),
    } as unknown as ExecutionContext);
    expect(acceso('ADMINISTRADOR')).toBe(true);
    expect(acceso('SUPERVISOR')).toBe(true);
    expect(() => acceso('TECNICO_OPERADOR')).toThrow(ForbiddenException);
  });

  it('sin selección guardada muestra todos los anexos y las primeras fotografías por orden de captura', async () => {
    const { lectura } = montar();
    const edicion = EdicionSeleccionPdfInformeSchema.parse(await lectura.ejecutar('doc-1'));
    expect(edicion).toMatchObject({ version: 0, editable: true, motivoNoEditable: null, cambios: [], incluirLicenciaSanitaria: true });
    expect(edicion.anexos).toEqual([{
      insumoId: INSUMO, producto: 'Cipermetrina', registroDigesa: 'D-1',
      disponibles: ['FICHA_TECNICA', 'HOJA_MSDS', 'RESOLUCION'], incluidos: ['FICHA_TECNICA', 'HOJA_MSDS', 'RESOLUCION'],
    }]);
    expect(edicion.fotos).toMatchObject({ maximo: 20, personalizada: false, fotosSeleccionadas: [foto(1), foto(2), foto(3)] });
    expect(edicion.fotos.disponibles.map((f) => f.etiqueta)).toEqual(['Foto 1', 'Foto 2', 'Foto 3']);
  });

  it('guarda y audita la licencia aunque sea el único cambio y conserva la preferencia al cambiar fotos', async () => {
    const { seleccionar, lectura, memoria } = montar();
    const excluida = await seleccionar.ejecutar('doc-1', SUPERVISOR, { version: 0, incluirLicenciaSanitaria: false });
    expect(excluida).toMatchObject({ version: 1, incluirLicenciaSanitaria: false });
    expect(memoria.eventos[0].diferencias).toEqual([
      { campo: 'incluirLicenciaSanitaria', anterior: true, nuevo: false, original: true },
    ]);
    await seleccionar.ejecutar('doc-1', ADMIN, { version: 1, fotosSeleccionadas: [foto(2)] });
    await expect(lectura.ejecutar('doc-1')).resolves.toMatchObject({ version: 2, incluirLicenciaSanitaria: false });
    await expect(seleccionar.ejecutar('doc-1', ADMIN, { version: 2, incluirLicenciaSanitaria: true }))
      .resolves.toMatchObject({ version: 3, incluirLicenciaSanitaria: true });
  });

  it('el Supervisor quita un anexo y elige fotografías en otro orden; queda en la auditoría y sube la versión', async () => {
    const { seleccionar, memoria } = montar();
    const edicion = await seleccionar.ejecutar('doc-1', SUPERVISOR, {
      version: 0,
      anexos: [{ insumoId: INSUMO, incluidos: ['HOJA_MSDS', 'RESOLUCION'] }],
      fotosSeleccionadas: [foto(3), foto(1)],
    });
    expect(edicion.version).toBe(1);
    expect(edicion.anexos[0].incluidos).toEqual(['HOJA_MSDS', 'RESOLUCION']);
    expect(edicion.fotos).toMatchObject({ personalizada: true, fotosSeleccionadas: [foto(3), foto(1)] });
    expect(memoria.guardadas.get('doc-1')).toMatchObject({ version: 1, seleccion: { anexosExcluidos: { [INSUMO]: ['FICHA_TECNICA'] }, fotos: [foto(3), foto(1)] } });
    expect(memoria.eventos).toHaveLength(1);
    expect(memoria.eventos[0]).toMatchObject({ actor: SUPERVISOR, version: 1, estadoDocumento: 'ENVIADO_A_REVISION', autorizadoPor: null });
    expect(memoria.eventos[0].diferencias.map((d) => d.campo)).toEqual(['anexos', 'fotosSeleccionadas']);
    expect(edicion.cambios.map((c) => c.campo)).toEqual(['fotosSeleccionadas', 'anexos']);
  });

  it('volver al orden de captura con null y guardar sin cambios no registra nada nuevo', async () => {
    const { seleccionar, memoria } = montar();
    await seleccionar.ejecutar('doc-1', ADMIN, { version: 0, fotosSeleccionadas: [foto(2)] });
    const devuelta = await seleccionar.ejecutar('doc-1', ADMIN, { version: 1, fotosSeleccionadas: null });
    expect(devuelta.fotos).toMatchObject({ personalizada: false, fotosSeleccionadas: [foto(1), foto(2), foto(3)] });
    const igual = await seleccionar.ejecutar('doc-1', ADMIN, { version: 2, fotosSeleccionadas: null });
    expect(igual.version).toBe(2);
    expect(memoria.eventos).toHaveLength(2);
  });

  it('una versión desactualizada responde 409 y no guarda', async () => {
    const { seleccionar, memoria } = montar();
    await seleccionar.ejecutar('doc-1', ADMIN, { version: 0, fotosSeleccionadas: [foto(2)] });
    await expect(seleccionar.ejecutar('doc-1', SUPERVISOR, { version: 0, fotosSeleccionadas: [foto(1)] })).rejects.toBeInstanceOf(ConflictException);
    expect(memoria.eventos).toHaveLength(1);
  });

  it('el técnico no elige aunque llegue al caso de uso (403)', async () => {
    const { seleccionar } = montar();
    await expect(seleccionar.ejecutar('doc-1', TECNICO, { version: 0, fotosSeleccionadas: [] })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each(['APROBADO', 'ENVIADO'] as const)('un informe %s no se cambia (409) y la lectura dice por qué', async (estado) => {
    const { seleccionar, lectura, memoria } = montar(estado);
    await expect(seleccionar.ejecutar('doc-1', ADMIN, { version: 0, fotosSeleccionadas: [] })).rejects.toBeInstanceOf(ConflictException);
    expect(memoria.eventos).toHaveLength(0);
    const edicion = await lectura.ejecutar('doc-1');
    expect(edicion.editable).toBe(false);
    expect(edicion.motivoNoEditable).toMatch(/reabrirlo/);
  });

  it.each(['CERRADO', 'OBSERVADO'] as const)('admite la selección en %s', async (estado) => {
    const { seleccionar } = montar(estado);
    await expect(seleccionar.ejecutar('doc-1', SUPERVISOR, { version: 0, fotosSeleccionadas: [foto(1)] })).resolves.toMatchObject({ version: 1 });
  });

  it('tras reabrir un informe aprobado, registra al Administrador que lo autorizó', async () => {
    const { seleccionar, documentos, memoria } = montar('OBSERVADO');
    const reapertura = { usuario: 'ADM.UNO', rol: 'ADMINISTRADOR', fecha: '2026-12-02T10:00:00.000Z', motivo: 'Cambiar fotos' };
    documentos.reaperturas.set('doc-1', reapertura);
    await seleccionar.ejecutar('doc-1', SUPERVISOR, { version: 0, fotosSeleccionadas: [foto(2)] });
    expect(memoria.eventos[0].autorizadoPor).toEqual(reapertura);
  });

  it('rechaza una fotografía de otra inspección o una firma, y un anexo que el insumo no tiene (400)', async () => {
    const { seleccionar, memoria } = montar();
    await expect(seleccionar.ejecutar('doc-1', SUPERVISOR, { version: 0, fotosSeleccionadas: ['44444444-4444-4444-8444-444444444444'] }))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(seleccionar.ejecutar('doc-1', SUPERVISOR, { version: 0, fotosSeleccionadas: ['firma-1'] }))
      .rejects.toBeInstanceOf(BadRequestException);
    memoria.anexos.set('doc-1', anexosConInsumoDesdeSnapshot({
      insumos: [{ insumoId: INSUMO, nombreHistorico: 'Cipermetrina', registroDigesa: 'D-1', fichaTecnicaKey: 'f.pdf', hojaMsdsKey: null, resolucionKey: null }],
    }));
    await expect(seleccionar.ejecutar('doc-1', SUPERVISOR, { version: 0, anexos: [{ insumoId: INSUMO, incluidos: ['HOJA_MSDS'] }] }))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('un reporte responde 409; un documento inexistente o sin inspección, 404', async () => {
    const { seleccionar, documentos, lectura } = montar();
    documentos.documentos.set('rep-1', { id: 'rep-1', tipo: 'REPORTE', estado: 'ENVIADO_A_REVISION', inspeccionId: 'insp-1' });
    documentos.documentos.set('sin-insp', { id: 'sin-insp', tipo: 'INFORME', estado: 'ENVIADO_A_REVISION', inspeccionId: null });
    await expect(seleccionar.ejecutar('rep-1', SUPERVISOR, { version: 0 })).rejects.toBeInstanceOf(ConflictException);
    await expect(seleccionar.ejecutar('sin-insp', SUPERVISOR, { version: 0 })).rejects.toBeInstanceOf(NotFoundException);
    await expect(seleccionar.ejecutar('no-existe', SUPERVISOR, { version: 0 })).rejects.toBeInstanceOf(NotFoundException);
    await expect(lectura.ejecutar('no-existe')).rejects.toBeInstanceOf(NotFoundException);
  });
});
