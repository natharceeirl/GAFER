import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { NumeracionDocumento } from './numeracion-documento';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { Documento, type EstadoDocumento } from '../domain/documento';
import type { TipoDocumento } from '../domain/ports/numerador-correlativo.port';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';

const SUPERVISOR = { id: 'sup-1', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };

async function montar(tipo: TipoDocumento, estado: EstadoDocumento) {
  const repo = new DocumentoRepositoryMemory();
  await repo.guardar(new Documento('doc-1', 'cli-1', 1, { tipo, estado }));
  return { repo, transicionar: new TransicionarDocumentoUseCase(repo, new TransaccionMemory(), new NumeracionDocumento(new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA', 'cli-2': 'SIGMA' }))) };
}

describe('Anulación de documentos', () => {
  it.each(['REPORTE', 'CERTIFICADO'] as const)('anula un %s observado y conserva actor y motivo en el historial', async (tipo) => {
    const { repo, transicionar } = await montar(tipo, 'OBSERVADO');
    const resultado = await transicionar.ejecutarConAnterior('doc-1', 'ANULADO', SUPERVISOR, '  Datos incorrectos  ');

    expect(resultado.estadoAnterior).toBe('OBSERVADO');
    expect(resultado.documento.getEstado()).toBe('ANULADO');
    expect(await repo.listar({ estado: 'ANULADO' })).toHaveLength(1);
    expect((await repo.obtenerDetalle('doc-1'))?.transiciones.at(-1)).toMatchObject({
      estadoAnterior: 'OBSERVADO', estadoNuevo: 'ANULADO', actorUsuario: 'SUP.UNO', motivo: 'Datos incorrectos',
    });
    await expect(transicionar.ejecutar('doc-1', 'ENVIADO_A_REVISION', SUPERVISOR)).rejects.toThrow();
  });

  it.each([
    ['INFORME', 'OBSERVADO'],
    ['REPORTE', 'APROBADO'],
    ['CERTIFICADO', 'ENVIADO'],
  ] as const)('rechaza anular %s en estado %s', async (tipo, estado) => {
    const { repo, transicionar } = await montar(tipo, estado);
    await expect(transicionar.ejecutar('doc-1', 'ANULADO', SUPERVISOR, 'Datos incorrectos')).rejects.toBeInstanceOf(ConflictException);
    expect((await repo.buscarPorId('doc-1'))?.getEstado()).toBe(estado);
  });

  it('exige motivo y permiso de gestión', async () => {
    const { repo, transicionar } = await montar('REPORTE', 'OBSERVADO');
    await expect(transicionar.ejecutar('doc-1', 'ANULADO', SUPERVISOR, '   ')).rejects.toBeInstanceOf(BadRequestException);
    const tecnico = { id: 'tec-1', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
    await expect(transicionar.ejecutar('doc-1', 'ANULADO', tecnico, 'Datos incorrectos')).rejects.toBeInstanceOf(ForbiddenException);
    expect((await repo.buscarPorId('doc-1'))?.getEstado()).toBe('OBSERVADO');
  });
});
