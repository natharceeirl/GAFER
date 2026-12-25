import { ConflictException } from '@nestjs/common';
import { NumeracionDocumento } from './numeracion-documento';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { EmitirInformeInspeccionUseCase } from './emitir-informe-inspeccion.usecase';
import { ObtenerDocumentoUseCase } from './obtener-documento.usecase';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';
import { VerificarEvidenciasUseCase } from './verificar-evidencias.usecase';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { InspeccionOrigenMemory } from '../infrastructure/inspeccion-origen.memory';
import { EvidenciasInspeccionMemory } from '../infrastructure/evidencias-inspeccion.memory';
import { AlmacenPdfMemory } from '../infrastructure/pdf.memory';
import { mensajeEvidenciasPendientes } from '../domain/ports/evidencias-inspeccion.port';

const TECNICO = { id: '22222222-2222-4222-8222-222222222222', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
const SUPERVISOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
const INSP = 'insp-cerrada';
const CLAVE_FOTO = 'inspections/INS_x/photos/PH_1.jpg';
const CLAVE_FIRMA = 'inspections/INS_x/signatures/SIG_1.png';

function montar() {
  const repo = new DocumentoRepositoryMemory();
  const inspecciones = new InspeccionOrigenMemory();
  inspecciones.agregar({ id: INSP, codigo: 'GAFER-2026-KAPPA-001', clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'CERRADO' });
  const tx = new TransaccionMemory();
  const crear = new CrearDocumentoUseCase(repo, new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA' }), tx, inspecciones);
  const evidencias = new EvidenciasInspeccionMemory();
  evidencias.agregar(INSP, { id: 'foto-1', tipo: 'PHOTO', storageKey: CLAVE_FOTO, capturadaEn: '2026-11-30T14:05:00.000Z' });
  evidencias.agregar(INSP, { id: 'firma-1', tipo: 'SIGNATURE', storageKey: CLAVE_FIRMA, capturadaEn: '2026-11-30T14:10:00.000Z' });
  const almacen = new AlmacenPdfMemory();
  const verificar = new VerificarEvidenciasUseCase(evidencias, almacen);
  return {
    almacen,
    evidencias,
    verificar,
    emitir: new EmitirInformeInspeccionUseCase(repo, crear, inspecciones, tx),
    crear,
    transicionar: new TransicionarDocumentoUseCase(repo, tx, new NumeracionDocumento(new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA', 'cli-2': 'SIGMA' })), undefined, inspecciones, verificar),
    obtener: new ObtenerDocumentoUseCase(repo, verificar),
  };
}

describe('VerificarEvidenciasUseCase: una foto referenciada antes de llegar queda pendiente (GAF-39)', () => {
  it('sin archivo en el almacenamiento la evidencia está PENDIENTE', async () => {
    const { verificar } = montar();
    const lista = await verificar.ejecutar(INSP);
    expect(lista.map((e) => [e.id, e.estado, e.recibidaEn])).toEqual([
      ['foto-1', 'PENDIENTE', null],
      ['firma-1', 'PENDIENTE', null],
    ]);
  });

  it('cuando el archivo llega queda RECIBIDA y asociada a su inspección, con la fecha de comprobación', async () => {
    const { verificar, almacen, evidencias } = montar();
    await almacen.guardar(CLAVE_FOTO, Buffer.from('jpg'));

    const lista = await verificar.ejecutar(INSP);

    expect(lista.find((e) => e.id === 'foto-1')).toMatchObject({ estado: 'RECIBIDA', recibidaEn: evidencias.ahora, storageKey: CLAVE_FOTO });
    expect(lista.find((e) => e.id === 'firma-1')?.estado).toBe('PENDIENTE');
    expect((await evidencias.listar(INSP)).find((e) => e.id === 'foto-1')?.recibidaEn).toBe(evidencias.ahora);
  });

  it('una evidencia ya recibida no se vuelve a consultar en el almacenamiento ni cambia su fecha', async () => {
    const { verificar, almacen, evidencias } = montar();
    evidencias.agregar('otra', { id: 'vieja', tipo: 'PHOTO', storageKey: 'k', capturadaEn: '2026-11-30T10:00:00.000Z', recibidaEn: '2026-11-30T11:00:00.000Z' });
    const existe = jest.spyOn(almacen, 'existe');

    const lista = await verificar.ejecutar('otra');

    expect(lista[0]).toMatchObject({ estado: 'RECIBIDA', recibidaEn: '2026-11-30T11:00:00.000Z' });
    expect(existe).not.toHaveBeenCalled();
  });

  it('si el almacenamiento no responde, la evidencia sigue pendiente (no se da por llegada)', async () => {
    const { verificar, almacen } = montar();
    await almacen.guardar(CLAVE_FOTO, Buffer.from('jpg'));
    almacen.fallarExiste = new Error('MinIO caído');

    const lista = await verificar.ejecutar(INSP);

    expect(lista.every((e) => e.estado === 'PENDIENTE')).toBe(true);
  });
});

describe('Aprobar con evidencias pendientes (GAF-39 + GAF-56: el PDF aprobado es inmutable)', () => {
  it('responde 409 con un mensaje claro y el documento sigue en revisión', async () => {
    const { emitir, transicionar, obtener, almacen } = montar();
    const doc = await emitir.ejecutar(INSP, TECNICO);
    await almacen.guardar(CLAVE_FIRMA, Buffer.from('png'));

    const intento = transicionar.ejecutar(doc.id, 'APROBADO', SUPERVISOR);

    await expect(intento).rejects.toThrow(ConflictException);
    await expect(transicionar.ejecutar(doc.id, 'APROBADO', SUPERVISOR)).rejects.toThrow(
      'No se puede aprobar el documento: 1 foto de la inspección aún no llega al servidor (pendientes)',
    );
    expect((await obtener.ejecutar(doc.id)).estado).toBe('ENVIADO_A_REVISION');
  });

  it('cuando llegan todas, se aprueba', async () => {
    const { emitir, transicionar, almacen } = montar();
    const doc = await emitir.ejecutar(INSP, TECNICO);
    await almacen.guardar(CLAVE_FOTO, Buffer.from('jpg'));
    await almacen.guardar(CLAVE_FIRMA, Buffer.from('png'));

    expect((await transicionar.ejecutar(doc.id, 'APROBADO', SUPERVISOR)).getEstado()).toBe('APROBADO');
  });

  it('observar no exige evidencias: el Supervisor puede devolver el informe aunque falten fotos', async () => {
    const { emitir, transicionar } = montar();
    const doc = await emitir.ejecutar(INSP, TECNICO);
    expect((await transicionar.ejecutar(doc.id, 'OBSERVADO', SUPERVISOR, 'Faltan fotos de la estación 3')).getEstado()).toBe('OBSERVADO');
  });

  it('un documento sin inspección se aprueba sin consultar evidencias', async () => {
    const { crear, transicionar } = montar();
    const doc = await crear.ejecutar('cli-1', 'REPORTE', SUPERVISOR);
    await transicionar.ejecutar(doc.id, 'CERRADO', SUPERVISOR);
    await transicionar.ejecutar(doc.id, 'ENVIADO_A_REVISION', SUPERVISOR);
    expect((await transicionar.ejecutar(doc.id, 'APROBADO', SUPERVISOR)).getEstado()).toBe('APROBADO');
  });
});

describe('Detalle del documento con sus evidencias (GAF-39)', () => {
  it('lista fotos y firmas de la inspección con su estado PENDIENTE o RECIBIDA', async () => {
    const { emitir, obtener, almacen } = montar();
    const doc = await emitir.ejecutar(INSP, TECNICO);
    await almacen.guardar(CLAVE_FOTO, Buffer.from('jpg'));

    const detalle = await obtener.ejecutar(doc.id);

    expect(detalle.evidencias.map((e) => [e.id, e.tipo, e.estado])).toEqual([
      ['foto-1', 'PHOTO', 'RECIBIDA'],
      ['firma-1', 'SIGNATURE', 'PENDIENTE'],
    ]);
  });

  it('un documento sin inspección no tiene evidencias', async () => {
    const { crear, obtener } = montar();
    const doc = await crear.ejecutar('cli-1', 'REPORTE', SUPERVISOR);
    expect((await obtener.ejecutar(doc.id)).evidencias).toEqual([]);
  });
});

describe('mensajeEvidenciasPendientes', () => {
  it('cuenta fotos y firmas por separado', () => {
    expect(mensajeEvidenciasPendientes([{ tipo: 'PHOTO' }, { tipo: 'PHOTO' }, { tipo: 'SIGNATURE' }])).toContain(
      '2 fotos y 1 firma de la inspección aún no llegan al servidor',
    );
  });
});
