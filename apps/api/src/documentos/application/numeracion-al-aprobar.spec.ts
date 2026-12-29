import { ConflictException, ForbiddenException } from '@nestjs/common';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { NumeracionDocumento } from './numeracion-documento';
import { ReabrirDocumentoUseCase } from './reabrir-documento.usecase';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';
import { VerificarEvidenciasUseCase } from './verificar-evidencias.usecase';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { EvidenciasInspeccionMemory } from '../infrastructure/evidencias-inspeccion.memory';
import { InspeccionOrigenMemory } from '../infrastructure/inspeccion-origen.memory';
import { AlmacenPdfMemory } from '../infrastructure/pdf.memory';

const SUPERVISOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
const ADMIN = { id: '22222222-2222-4222-8222-222222222222', usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' };
const INSP = 'insp-cerrada';

function montar() {
  const repo = new DocumentoRepositoryMemory();
  const tx = new TransaccionMemory();
  const numerador = new NumeradorCorrelativoMemory();
  const clientes = new ClienteCodigoMemory({ 'cli-1': 'KAPPA', 'cli-2': 'SIGMA' });
  const inspecciones = new InspeccionOrigenMemory();
  inspecciones.agregar({ id: INSP, codigo: 'GAFER-2026-KAPPA-001', clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'CERRADO' });
  const evidencias = new EvidenciasInspeccionMemory();
  const verificar = new VerificarEvidenciasUseCase(evidencias, new AlmacenPdfMemory());
  const crear = new CrearDocumentoUseCase(repo, numerador, clientes, tx, inspecciones);
  const transicionar = new TransicionarDocumentoUseCase(repo, tx, new NumeracionDocumento(numerador, clientes), undefined, inspecciones, verificar);
  const reabrir = new ReabrirDocumentoUseCase(repo, tx, inspecciones);

  /** Documento listo para revisar (como lo deja el cierre de la inspección o el reporte de roedores). */
  async function enRevision(clienteId: string, tipo: 'INFORME' | 'REPORTE' = 'INFORME', inspeccionId: string | null = null) {
    const doc = await crear.ejecutar(clienteId, tipo, SUPERVISOR, inspeccionId ? 'proy-1' : null, inspeccionId);
    await transicionar.ejecutar(doc.id, 'CERRADO', SUPERVISOR);
    await transicionar.ejecutar(doc.id, 'ENVIADO_A_REVISION', SUPERVISOR);
    return doc.id;
  }

  return { repo, numerador, evidencias, inspecciones, crear, transicionar, reabrir, enRevision };
}

const ANIO = /\d{4}$/;

describe('Numeración al aprobar (spec §2: «asignada automáticamente al momento de aprobación»)', () => {
  it('crear un informe o un reporte no le asigna número ni código', async () => {
    const { crear } = montar();
    const informe = await crear.ejecutar('cli-1', 'INFORME', SUPERVISOR);
    const reporte = await crear.ejecutar('cli-1', 'REPORTE', SUPERVISOR);
    expect([informe.numeroCorrelativo, informe.codigo]).toEqual([null, null]);
    expect([reporte.numeroCorrelativo, reporte.codigo]).toEqual([null, null]);
  });

  it('enviar a revisión u observar no asigna número', async () => {
    const { transicionar, enRevision, repo } = montar();
    const id = await enRevision('cli-1');
    await transicionar.ejecutar(id, 'OBSERVADO', SUPERVISOR, 'Falta la firma del cliente');
    expect((await repo.buscarPorId(id))?.numeroCorrelativo).toBeNull();
  });

  it('al aprobar asigna el siguiente correlativo del cliente y tipo y arma el código', async () => {
    const { transicionar, enRevision, repo } = montar();
    const id = await enRevision('cli-1');

    const aprobado = await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);

    expect(aprobado.numeroCorrelativo).toBe(1);
    expect(aprobado.codigo).toMatch(/^INFORME-KAPPA-001-\d{4}$/);
    const guardado = await repo.buscarPorId(id);
    expect([guardado?.numeroCorrelativo, guardado?.codigo]).toEqual([1, aprobado.codigo]);
  });

  it('numera en el orden de aprobación, no en el de creación; cada cliente y tipo tiene su propia serie', async () => {
    const { transicionar, enRevision } = montar();
    const primeroCreado = await enRevision('cli-1');
    const segundoCreado = await enRevision('cli-1');
    const reporte = await enRevision('cli-1', 'REPORTE');
    const otroCliente = await enRevision('cli-2');

    const a = await transicionar.ejecutar(segundoCreado, 'APROBADO', SUPERVISOR);
    const b = await transicionar.ejecutar(primeroCreado, 'APROBADO', SUPERVISOR);
    const r = await transicionar.ejecutar(reporte, 'APROBADO', SUPERVISOR);
    const o = await transicionar.ejecutar(otroCliente, 'APROBADO', SUPERVISOR);

    expect([a.codigo, b.codigo, r.codigo, o.codigo].map((c) => c?.replace(ANIO, 'AAAA'))).toEqual([
      'INFORME-KAPPA-001-AAAA',
      'INFORME-KAPPA-002-AAAA',
      'REPORTE-KAPPA-001-AAAA',
      'INFORME-SIGMA-001-AAAA',
    ]);
  });

  it('reabrir un aprobado y volver a aprobarlo conserva su número y no consume otro', async () => {
    const { transicionar, reabrir, enRevision } = montar();
    const id = await enRevision('cli-1');
    const original = await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);

    await reabrir.ejecutar(id, ADMIN, 'El cliente reporta un error en el lote del cebo');
    await transicionar.ejecutar(id, 'ENVIADO_A_REVISION', SUPERVISOR);
    const reaprobado = await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);

    expect([reaprobado.numeroCorrelativo, reaprobado.codigo]).toEqual([1, original.codigo]);
    const siguiente = await transicionar.ejecutar(await enRevision('cli-1'), 'APROBADO', SUPERVISOR);
    expect(siguiente.numeroCorrelativo).toBe(2);
  });

  it('reaprobar desde la web cierra la inspección observada y registra quién la cerró', async () => {
    const { transicionar, reabrir, enRevision, inspecciones } = montar();
    const id = await enRevision('cli-1', 'INFORME', INSP);
    await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);
    await reabrir.ejecutar(id, ADMIN, 'El cliente reporta un error en el lote del cebo');
    expect((await inspecciones.buscar(INSP))?.estado).toBe('OBSERVADO');

    await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);

    expect((await inspecciones.buscar(INSP))?.estado).toBe('CERRADO');
    expect(inspecciones.cierresWeb).toEqual([{ inspeccionId: INSP, actorId: SUPERVISOR.id, documentoId: id }]);
  });

  it('un informe observado antes de su primera aprobación se aprueba desde la web: recibe número y cierra la inspección', async () => {
    const { transicionar, enRevision, inspecciones } = montar();
    const id = await enRevision('cli-1', 'INFORME', INSP);
    await transicionar.ejecutar(id, 'OBSERVADO', SUPERVISOR, 'Falta la firma del cliente');

    const aprobado = await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);

    expect(aprobado.numeroCorrelativo).toBe(1);
    expect(aprobado.codigo).toMatch(/^INFORME-KAPPA-001-\d{4}$/);
    expect((await inspecciones.buscar(INSP))?.estado).toBe('CERRADO');
    expect(inspecciones.cierresWeb).toEqual([{ inspeccionId: INSP, actorId: SUPERVISOR.id, documentoId: id }]);
  });

  it('OBSERVADO → ENVIADO_A_REVISION → APROBADO también cierra la inspección, y después se puede reabrir', async () => {
    const { transicionar, reabrir, enRevision, inspecciones } = montar();
    const id = await enRevision('cli-1', 'INFORME', INSP);
    await transicionar.ejecutar(id, 'OBSERVADO', SUPERVISOR, 'Falta la firma del cliente');
    await transicionar.ejecutar(id, 'ENVIADO_A_REVISION', SUPERVISOR);
    await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);
    expect((await inspecciones.buscar(INSP))?.estado).toBe('CERRADO');
    await expect(reabrir.ejecutar(id, ADMIN, 'El cliente reporta un error en el lote del cebo')).resolves.toBeDefined();
  });

  it('solo el Administrador o el Supervisor aprueba un observado sin número, y el rechazo no consume correlativo', async () => {
    const { transicionar, enRevision, repo } = montar();
    const id = await enRevision('cli-1');
    await transicionar.ejecutar(id, 'OBSERVADO', SUPERVISOR, 'Falta la firma del cliente');
    const tecnico = { id: '33333333-3333-4333-8333-333333333333', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
    await expect(transicionar.ejecutar(id, 'APROBADO', tecnico)).rejects.toThrow(ForbiddenException);
    expect((await repo.buscarPorId(id))?.numeroCorrelativo).toBeNull();
    const otro = await transicionar.ejecutar(await enRevision('cli-1'), 'APROBADO', SUPERVISOR);
    expect(otro.numeroCorrelativo).toBe(1);
  });

  it('un reporte observado no se aprueba directamente', async () => {
    const { transicionar, enRevision } = montar();
    const id = await enRevision('cli-1', 'REPORTE');
    await transicionar.ejecutar(id, 'OBSERVADO', SUPERVISOR, 'Faltan estaciones por registrar');
    await expect(transicionar.ejecutar(id, 'APROBADO', SUPERVISOR)).rejects.toThrow('No se puede pasar de «Observado» a «Aprobado»');
  });

  it('una aprobación rechazada por evidencia pendiente (409) no consume número', async () => {
    const { transicionar, enRevision, evidencias, repo } = montar();
    const conFotoPendiente = await enRevision('cli-1', 'INFORME', INSP);
    evidencias.agregar(INSP, { id: 'foto-1', tipo: 'PHOTO', storageKey: 'inspections/x/photos/1.jpg', capturadaEn: '2026-11-30T14:05:00.000Z' });

    await expect(transicionar.ejecutar(conFotoPendiente, 'APROBADO', SUPERVISOR)).rejects.toThrow(ConflictException);
    expect((await repo.buscarPorId(conFotoPendiente))?.numeroCorrelativo).toBeNull();

    const otro = await transicionar.ejecutar(await enRevision('cli-1'), 'APROBADO', SUPERVISOR);
    expect(otro.numeroCorrelativo).toBe(1);
  });

  it('una transición no permitida hacia APROBADO no consume número', async () => {
    const { crear, transicionar, enRevision } = montar();
    const borrador = await crear.ejecutar('cli-1', 'INFORME', SUPERVISOR);

    await expect(transicionar.ejecutar(borrador.id, 'APROBADO', SUPERVISOR)).rejects.toThrow('No se puede pasar de «Borrador» a «Aprobado»');

    const otro = await transicionar.ejecutar(await enRevision('cli-1'), 'APROBADO', SUPERVISOR);
    expect(otro.numeroCorrelativo).toBe(1);
  });

  it('el certificado conserva su numeración al emitirse (secuencia global, sale de un informe ya aprobado)', async () => {
    const { crear } = montar();
    const certificado = await crear.ejecutar('cli-1', 'CERTIFICADO', SUPERVISOR);
    expect(certificado.numeroCorrelativo).toBe(1);
    expect(certificado.codigo).toMatch(/^CERTIFICADO-001-\d{4}$/);
  });
});
