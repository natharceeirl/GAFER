import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { NumeracionDocumento } from './numeracion-documento';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { EmitirInformeInspeccionUseCase } from './emitir-informe-inspeccion.usecase';
import { ObtenerDocumentoUseCase } from './obtener-documento.usecase';
import { ListarDocumentosUseCase } from './listar-documentos.usecase';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';
import { ConsultarObservacionesInspeccionUseCase } from './consultar-observaciones-inspeccion.usecase';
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
  const clientes = new ClienteCodigoMemory({ 'cli-1': 'KAPPA', 'cli-2': 'SIGMA' });
  const inspecciones = new InspeccionOrigenMemory();
  inspecciones.agregar({ id: 'insp-cerrada', codigo: 'GAFER-2026-KAPPA-001', clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'CERRADO' });
  inspecciones.agregar({ id: 'insp-abierta', codigo: 'GAFER-2026-KAPPA-002', clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'BORRADOR' });
  const tx = new TransaccionMemory();
  const crear = new CrearDocumentoUseCase(repo, numerador, clientes, tx, inspecciones);
  return {
    repo,
    numerador,
    crear,
    inspecciones,
    emitir: new EmitirInformeInspeccionUseCase(repo, crear, inspecciones, tx),
    transicionar: new TransicionarDocumentoUseCase(repo, tx, new NumeracionDocumento(numerador, clientes), undefined, inspecciones),
    observaciones: new ConsultarObservacionesInspeccionUseCase(repo),
    obtener: new ObtenerDocumentoUseCase(repo),
    listar: new ListarDocumentosUseCase(repo),
  };
}

const MOTIVO = 'Falta la foto de la estación 12';

describe('Observar el informe de una inspección (GAF-48: devolución al técnico)', () => {
  it('observar el informe devuelve la inspección al técnico (OBSERVADO) y deja el motivo en el historial', async () => {
    const { emitir, transicionar, inspecciones, obtener } = montar();
    const doc = await emitir.ejecutar('insp-cerrada', TECNICO);

    await transicionar.ejecutar(doc.id, 'OBSERVADO', SUPERVISOR, MOTIVO);

    expect((await inspecciones.buscar('insp-cerrada'))?.estado).toBe('OBSERVADO');
    const detalle = await obtener.ejecutar(doc.id);
    expect(detalle.estado).toBe('OBSERVADO');
    expect(detalle.transiciones.at(-1)).toMatchObject({ estadoNuevo: 'OBSERVADO', motivo: MOTIVO, actorUsuario: 'SUP.UNO' });
  });

  it('sin motivo responde 400 y no toca el documento ni la inspección', async () => {
    const { emitir, transicionar, inspecciones, obtener } = montar();
    const doc = await emitir.ejecutar('insp-cerrada', TECNICO);

    await expect(transicionar.ejecutar(doc.id, 'OBSERVADO', SUPERVISOR)).rejects.toThrow(BadRequestException);
    await expect(transicionar.ejecutar(doc.id, 'OBSERVADO', SUPERVISOR, '   ')).rejects.toThrow(BadRequestException);

    expect((await obtener.ejecutar(doc.id)).estado).toBe('ENVIADO_A_REVISION');
    expect((await inspecciones.buscar('insp-cerrada'))?.estado).toBe('CERRADO');
  });

  it('si la inspección ya no está cerrada (409), el documento no queda observado', async () => {
    const { emitir, transicionar, inspecciones, obtener } = montar();
    const doc = await emitir.ejecutar('insp-cerrada', TECNICO);
    inspecciones.agregar({ id: 'insp-cerrada', codigo: 'GAFER-2026-KAPPA-001', clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'APROBADO' });

    await expect(transicionar.ejecutar(doc.id, 'OBSERVADO', SUPERVISOR, MOTIVO)).rejects.toThrow(ConflictException);

    expect((await obtener.ejecutar(doc.id)).estado).toBe('ENVIADO_A_REVISION');
  });

  it('un documento sin inspección se observa igual, sin tocar inspecciones', async () => {
    const { crear, transicionar, inspecciones } = montar();
    const doc = await crear.ejecutar('cli-1', 'REPORTE', SUPERVISOR);
    await transicionar.ejecutar(doc.id, 'CERRADO', SUPERVISOR);
    await transicionar.ejecutar(doc.id, 'ENVIADO_A_REVISION', SUPERVISOR);

    const observado = await transicionar.ejecutar(doc.id, 'OBSERVADO', SUPERVISOR, MOTIVO);

    expect(observado.getEstado()).toBe('OBSERVADO');
    expect((await inspecciones.buscar('insp-cerrada'))?.estado).toBe('CERRADO');
  });

  it('al volver a cerrar la inspección, el MISMO documento vuelve a la cola: mismo número, sin otro documento', async () => {
    const { emitir, transicionar, inspecciones, listar, obtener, crear } = montar();
    const original = await emitir.ejecutar('insp-cerrada', TECNICO);
    await transicionar.ejecutar(original.id, 'OBSERVADO', SUPERVISOR, MOTIVO);
    // El técnico corrige y cierra de nuevo (Operaciones deja la inspección en CERRADO y vuelve a emitir).
    inspecciones.agregar({ id: 'insp-cerrada', codigo: 'GAFER-2026-KAPPA-001', clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'CERRADO' });

    const reenviado = await emitir.ejecutar('insp-cerrada', TECNICO);

    expect(reenviado.id).toBe(original.id);
    expect(reenviado.codigo).toBe(original.codigo);
    expect(reenviado.getEstado()).toBe('ENVIADO_A_REVISION');
    expect((await listar.ejecutar({ estado: 'ENVIADO_A_REVISION' })).map((d) => d.id)).toEqual([original.id]);
    expect(await listar.ejecutar({})).toHaveLength(1);
    const historial = (await obtener.ejecutar(original.id)).transiciones;
    expect(historial.slice(-2).map((t) => [t.estadoAnterior, t.estadoNuevo, t.actorUsuario])).toEqual([
      ['ENVIADO_A_REVISION', 'OBSERVADO', 'SUP.UNO'],
      ['OBSERVADO', 'ENVIADO_A_REVISION', 'TEC.UNO'],
    ]);
    expect(historial.at(-1)?.motivo).toContain('GAFER-2026-KAPPA-001');
    // Sigue sin número hasta que se apruebe (spec §2).
    expect(reenviado.numeroCorrelativo).toBeNull();
    expect((await crear.ejecutar('cli-1', 'INFORME', SUPERVISOR)).numeroCorrelativo).toBeNull();
  });
});

describe('ConsultarObservacionesInspeccionUseCase (lo que ve el técnico)', () => {
  it('devuelve la última observación de cada inspección cuyo informe está OBSERVADO', async () => {
    const { emitir, transicionar, observaciones } = montar();
    const doc = await emitir.ejecutar('insp-cerrada', TECNICO);
    await transicionar.ejecutar(doc.id, 'OBSERVADO', SUPERVISOR, MOTIVO);

    const resultado = await observaciones.ejecutar(['insp-cerrada', 'insp-abierta']);

    expect(resultado.get('insp-cerrada')).toEqual({
      motivo: MOTIVO,
      fecha: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      autor: { usuario: 'SUP.UNO', rol: 'SUPERVISOR' },
      documentoId: doc.id,
      documentoCodigo: doc.codigo,
    });
    expect(resultado.has('insp-abierta')).toBe(false);
  });

  it('cuando el informe ya se reenvió a revisión, la inspección no lleva observación', async () => {
    const { emitir, transicionar, inspecciones, observaciones } = montar();
    const doc = await emitir.ejecutar('insp-cerrada', TECNICO);
    await transicionar.ejecutar(doc.id, 'OBSERVADO', SUPERVISOR, MOTIVO);
    inspecciones.agregar({ id: 'insp-cerrada', codigo: 'GAFER-2026-KAPPA-001', clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'CERRADO' });
    await emitir.ejecutar('insp-cerrada', TECNICO);

    expect((await observaciones.ejecutar(['insp-cerrada'])).size).toBe(0);
    expect((await observaciones.ejecutar([])).size).toBe(0);
  });
});

describe('EmitirInformeInspeccionUseCase (cierre de la inspección)', () => {
  it('crea el INFORME vinculado a la inspección y lo deja en la cola de revisión con su historial', async () => {
    const { emitir, obtener, listar } = montar();

    const emitido = await emitir.ejecutar('insp-cerrada', TECNICO);

    expect(emitido).toMatchObject({ tipo: 'INFORME', clienteId: 'cli-1', proyectoId: 'proy-1', inspeccionId: 'insp-cerrada' });
    expect(emitido.getEstado()).toBe('ENVIADO_A_REVISION');
    // Spec §2: el informe entra a revisión sin número; lo recibe al aprobarse.
    expect([emitido.codigo, emitido.numeroCorrelativo]).toEqual([null, null]);
    const cola = await listar.ejecutar({ estado: 'ENVIADO_A_REVISION' });
    expect(cola.map((d) => d.id)).toEqual([emitido.id]);
    const detalle = await obtener.ejecutar(emitido.id);
    expect(detalle.inspeccionId).toBe('insp-cerrada');
    expect(detalle.transiciones.map((t) => [t.estadoAnterior, t.estadoNuevo, t.actorUsuario])).toEqual([
      [null, 'BORRADOR', 'TEC.UNO'],
      ['BORRADOR', 'CERRADO', 'TEC.UNO'],
      ['CERRADO', 'ENVIADO_A_REVISION', 'TEC.UNO'],
    ]);
    expect(detalle.transiciones[1].motivo).toContain('GAFER-2026-KAPPA-001');
  });

  it('es idempotente: repetir devuelve el mismo documento y no crea otro', async () => {
    const { emitir, listar } = montar();

    const primero = await emitir.ejecutar('insp-cerrada', TECNICO);
    const segundo = await emitir.ejecutar('insp-cerrada', TECNICO);

    expect(segundo.id).toBe(primero.id);
    expect(await listar.ejecutar({})).toHaveLength(1);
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

  it('rechaza una inspección ya vinculada (409)', async () => {
    const { crear, emitir } = montar();
    await emitir.ejecutar('insp-cerrada', TECNICO);
    await expect(crear.ejecutar('cli-1', 'INFORME', SUPERVISOR, null, 'insp-cerrada')).rejects.toThrow(
      'La inspección GAFER-2026-KAPPA-001 ya tiene el documento sin número',
    );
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
  });
});
