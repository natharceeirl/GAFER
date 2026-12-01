import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { EmitirInformeInspeccionUseCase } from './emitir-informe-inspeccion.usecase';
import { ObtenerDocumentoUseCase } from './obtener-documento.usecase';
import { ListarDocumentosUseCase } from './listar-documentos.usecase';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { InspeccionOrigenMemory } from '../infrastructure/inspeccion-origen.memory';

const TECNICO = { id: '22222222-2222-4222-8222-222222222222', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
const SUPERVISOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };

function montar() {
  const repo = new DocumentoRepositoryMemory();
  const numerador = new NumeradorCorrelativoMemory();
  const clientes = new ClienteCodigoMemory({ 'cli-1': 'KALLPA', 'cli-2': 'SAMAY' });
  const inspecciones = new InspeccionOrigenMemory();
  inspecciones.agregar({ id: 'insp-cerrada', codigo: 'GAFER-2026-KALLPA-001', clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'CERRADO' });
  inspecciones.agregar({ id: 'insp-abierta', codigo: 'GAFER-2026-KALLPA-002', clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'BORRADOR' });
  const tx = new TransaccionMemory();
  const crear = new CrearDocumentoUseCase(repo, numerador, clientes, tx, inspecciones);
  return {
    repo,
    numerador,
    crear,
    emitir: new EmitirInformeInspeccionUseCase(repo, crear, inspecciones, tx),
    obtener: new ObtenerDocumentoUseCase(repo),
    listar: new ListarDocumentosUseCase(repo),
  };
}

describe('EmitirInformeInspeccionUseCase (cierre de la inspección)', () => {
  it('crea el INFORME vinculado a la inspección y lo deja en la cola de revisión con su historial', async () => {
    const { emitir, obtener, listar } = montar();

    const emitido = await emitir.ejecutar('insp-cerrada', TECNICO);

    expect(emitido).toMatchObject({ tipo: 'INFORME', clienteId: 'cli-1', proyectoId: 'proy-1', inspeccionId: 'insp-cerrada' });
    expect(emitido.getEstado()).toBe('ENVIADO_A_REVISION');
    expect(emitido.codigo).toMatch(/^INFORME-KALLPA-001-\d{4}$/);
    const cola = await listar.ejecutar({ estado: 'ENVIADO_A_REVISION' });
    expect(cola.map((d) => d.id)).toEqual([emitido.id]);
    const detalle = await obtener.ejecutar(emitido.id);
    expect(detalle.inspeccionId).toBe('insp-cerrada');
    expect(detalle.transiciones.map((t) => [t.estadoAnterior, t.estadoNuevo, t.actorUsuario])).toEqual([
      [null, 'BORRADOR', 'TEC.UNO'],
      ['BORRADOR', 'CERRADO', 'TEC.UNO'],
      ['CERRADO', 'ENVIADO_A_REVISION', 'TEC.UNO'],
    ]);
    expect(detalle.transiciones[1].motivo).toContain('GAFER-2026-KALLPA-001');
  });

  it('es idempotente: repetir devuelve el mismo documento y no consume otro número', async () => {
    const { emitir, listar, crear } = montar();

    const primero = await emitir.ejecutar('insp-cerrada', TECNICO);
    const segundo = await emitir.ejecutar('insp-cerrada', TECNICO);

    expect(segundo.id).toBe(primero.id);
    expect(await listar.ejecutar({})).toHaveLength(1);
    const siguiente = await crear.ejecutar('cli-1', 'INFORME', SUPERVISOR);
    expect(siguiente.numeroCorrelativo).toBe(2);
  });

  it('no emite el informe de una inspección abierta ni de una inexistente', async () => {
    const { emitir, listar } = montar();
    await expect(emitir.ejecutar('insp-abierta', TECNICO)).rejects.toThrow(ConflictException);
    await expect(emitir.ejecutar('no-existe', TECNICO)).rejects.toThrow(NotFoundException);
    expect(await listar.ejecutar({})).toHaveLength(0);
  });
});

describe('CrearDocumentoUseCase con inspeccionId (vínculo explícito desde la web)', () => {
  it('vincula el documento a la inspección cerrada del mismo cliente y toma su proyecto', async () => {
    const { crear, obtener } = montar();
    const doc = await crear.ejecutar('cli-1', 'INFORME', SUPERVISOR, null, 'insp-cerrada');
    expect(doc.inspeccionId).toBe('insp-cerrada');
    expect(doc.proyectoId).toBe('proy-1');
    expect(doc.getEstado()).toBe('BORRADOR');
    expect((await obtener.ejecutar(doc.id)).inspeccionId).toBe('insp-cerrada');
  });

  it('rechaza una inspección ya vinculada (409) sin consumir número', async () => {
    const { crear, emitir } = montar();
    await emitir.ejecutar('insp-cerrada', TECNICO);
    await expect(crear.ejecutar('cli-1', 'INFORME', SUPERVISOR, null, 'insp-cerrada')).rejects.toThrow(ConflictException);
    expect((await crear.ejecutar('cli-1', 'INFORME', SUPERVISOR)).numeroCorrelativo).toBe(2);
  });

  it('rechaza una inspección de otro cliente o de otro proyecto (400)', async () => {
    const { crear } = montar();
    await expect(crear.ejecutar('cli-2', 'INFORME', SUPERVISOR, null, 'insp-cerrada')).rejects.toThrow(BadRequestException);
    await expect(crear.ejecutar('cli-1', 'INFORME', SUPERVISOR, 'proy-otro', 'insp-cerrada')).rejects.toThrow(BadRequestException);
  });

  it('rechaza una inspección abierta (409) o inexistente (404)', async () => {
    const { crear } = montar();
    await expect(crear.ejecutar('cli-1', 'INFORME', SUPERVISOR, null, 'insp-abierta')).rejects.toThrow(ConflictException);
    await expect(crear.ejecutar('cli-1', 'INFORME', SUPERVISOR, null, 'no-existe')).rejects.toThrow(NotFoundException);
    expect((await crear.ejecutar('cli-1', 'INFORME', SUPERVISOR)).numeroCorrelativo).toBe(1);
  });
});
