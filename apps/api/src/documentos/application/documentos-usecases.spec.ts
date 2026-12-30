import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfiguracionSistema } from '../../mantenimiento/domain/configuracion-sistema';
import type { ConfiguracionRepository } from '../../mantenimiento/domain/ports/configuracion.repository';
import { NumeracionDocumento } from './numeracion-documento';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';
import { ListarDocumentosUseCase } from './listar-documentos.usecase';
import { ObtenerDocumentoUseCase } from './obtener-documento.usecase';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';

const ACTOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };

function montar(configuracion?: ConfiguracionRepository) {
  const repo = new DocumentoRepositoryMemory();
  const numerador = new NumeradorCorrelativoMemory();
  const clientes = new ClienteCodigoMemory({ 'cli-1': 'KAPPA', 'cli-2': 'SIGMA' });
  const tx = new TransaccionMemory();
  return {
    repo,
    crear: new CrearDocumentoUseCase(repo, numerador, clientes, tx),
    transicionar: new TransicionarDocumentoUseCase(
      repo, tx, new NumeracionDocumento(numerador, clientes), undefined, undefined, undefined, undefined, configuracion,
    ),
    listar: new ListarDocumentosUseCase(repo),
    obtener: new ObtenerDocumentoUseCase(repo),
  };
}

describe('CrearDocumentoUseCase', () => {
  it('crea informes y reportes sin número (se asigna al aprobar) y deja la creación en el historial', async () => {
    const { crear, obtener } = montar();
    const a = await crear.ejecutar('cli-1', 'INFORME', ACTOR);
    const c = await crear.ejecutar('cli-1', 'REPORTE', ACTOR);

    expect([a.numeroCorrelativo, a.codigo, c.numeroCorrelativo, c.codigo]).toEqual([null, null, null, null]);

    const detalle = await obtener.ejecutar(a.id);
    expect(detalle.transiciones).toHaveLength(1);
    expect(detalle.transiciones[0]).toMatchObject({ estadoAnterior: null, estadoNuevo: 'BORRADOR', actorUsuario: 'SUP.UNO' });
  });

  it('el certificado usa una secuencia global aunque cambie el cliente', async () => {
    const { crear } = montar();
    const a = await crear.ejecutar('cli-1', 'CERTIFICADO', ACTOR);
    const b = await crear.ejecutar('cli-2', 'CERTIFICADO', ACTOR);
    const c = await crear.ejecutar('cli-1', 'CERTIFICADO', ACTOR);
    expect([a.numeroCorrelativo, b.numeroCorrelativo, c.numeroCorrelativo]).toEqual([1, 2, 3]);
  });

  it('rechaza un cliente inexistente sin consumir número', async () => {
    const { crear } = montar();
    await expect(crear.ejecutar('no-existe', 'CERTIFICADO', ACTOR)).rejects.toThrow(NotFoundException);
    await expect(crear.ejecutar('no-existe', 'INFORME', ACTOR)).rejects.toThrow(NotFoundException);
    const ok = await crear.ejecutar('cli-1', 'CERTIFICADO', ACTOR);
    expect(ok.numeroCorrelativo).toBe(1);
  });
});

describe('TransicionarDocumentoUseCase', () => {
  it.each(['produccion', 'demo', undefined])('valida la configuración al aprobar en modo %s', async (modo) => {
    const env = jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'production' });
    try {
      if (modo === undefined) delete process.env.GAFER_MODO_OPERACION;
      else process.env.GAFER_MODO_OPERACION = modo;
      const obtenerConfig = jest.fn().mockResolvedValue(
        new ConfiguracionSistema('global', 'Ing. Carlos Medina Ruiz', '84512', null, '0023-2024-DESA/MINSA', { empresa: { razonSocial: 'Saneamiento Andino S.A.C.', ruc: '20123456786' } }),
      );
      const { crear, transicionar, obtener } = montar({ obtener: obtenerConfig, guardar: jest.fn() });
      const doc = await crear.ejecutar('cli-1', 'INFORME', ACTOR);
      await transicionar.ejecutar(doc.id, 'CERRADO', ACTOR);
      await transicionar.ejecutar(doc.id, 'ENVIADO_A_REVISION', ACTOR);
      expect(obtenerConfig).not.toHaveBeenCalled();

      if (modo === 'produccion') {
        await expect(transicionar.ejecutar(doc.id, 'APROBADO', ACTOR)).rejects.toThrow(
          new ConflictException(
            'Actualice la configuración del sistema antes de aprobar documentos oficiales. ' +
            'Debe reemplazar el nombre del Director Técnico, que aún tiene el valor de demostración. ' +
            'Debe reemplazar el CIP del Director Técnico, que aún tiene el valor de demostración. ' +
            'Debe reemplazar la resolución sanitaria, que aún tiene el valor de demostración. ' +
            'Un Administrador puede hacerlo en «Mantenimiento → Empresa y firma».',
          ),
        );
        expect(await obtener.ejecutar(doc.id)).toMatchObject({ estado: 'ENVIADO_A_REVISION', numeroCorrelativo: null });
        obtenerConfig.mockResolvedValue(new ConfiguracionSistema('global', 'Ing. Ana Torres Vega', '72431', null, '0045-2026-DESA/MINSA', { empresa: { razonSocial: 'Saneamiento Andino S.A.C.', ruc: '20123456786' } }));
      }

      const aprobado = await transicionar.ejecutar(doc.id, 'APROBADO', ACTOR);
      expect(aprobado.getEstado()).toBe('APROBADO');
      expect(aprobado.numeroCorrelativo).toBe(1);
      expect(obtenerConfig).toHaveBeenCalledTimes(modo === 'produccion' ? 2 : 0);
    } finally {
      env.restore();
    }
  });

  it('guarda cada transición en el historial con actor y motivo', async () => {
    const { crear, transicionar, obtener } = montar();
    const doc = await crear.ejecutar('cli-1', 'INFORME', ACTOR);
    await transicionar.ejecutar(doc.id, 'CERRADO', ACTOR);
    await transicionar.ejecutar(doc.id, 'ENVIADO_A_REVISION', ACTOR, 'Listo');

    const detalle = await obtener.ejecutar(doc.id);
    expect(detalle.estado).toBe('ENVIADO_A_REVISION');
    expect(detalle.transiciones.map((t) => [t.estadoAnterior, t.estadoNuevo, t.motivo])).toEqual([
      [null, 'BORRADOR', null],
      ['BORRADOR', 'CERRADO', null],
      ['CERRADO', 'ENVIADO_A_REVISION', 'Listo'],
    ]);
  });

  it('una transición inválida no cambia el estado ni el historial', async () => {
    const { crear, transicionar, obtener } = montar();
    const doc = await crear.ejecutar('cli-1', 'INFORME', ACTOR);
    await expect(transicionar.ejecutar(doc.id, 'APROBADO', ACTOR)).rejects.toThrow('No se puede pasar de «Borrador» a «Aprobado»');
    const detalle = await obtener.ejecutar(doc.id);
    expect(detalle.estado).toBe('BORRADOR');
    expect(detalle.transiciones).toHaveLength(1);
  });

  it('un informe observado antes de la primera aprobación puede volver a revisión y aprobarse', async () => {
    const { crear, transicionar, obtener } = montar();
    const doc = await crear.ejecutar('cli-1', 'INFORME', ACTOR);
    await transicionar.ejecutar(doc.id, 'CERRADO', ACTOR);
    await transicionar.ejecutar(doc.id, 'ENVIADO_A_REVISION', ACTOR);
    await transicionar.ejecutar(doc.id, 'OBSERVADO', ACTOR, 'Corregir las observaciones');

    expect(await obtener.ejecutar(doc.id)).toMatchObject({ estado: 'OBSERVADO', numeroCorrelativo: null, codigo: null });

    await transicionar.ejecutar(doc.id, 'ENVIADO_A_REVISION', ACTOR);
    expect((await transicionar.ejecutar(doc.id, 'APROBADO', ACTOR)).numeroCorrelativo).toBe(1);
  });

  it('responde NotFound si el documento no existe', async () => {
    const { transicionar } = montar();
    await expect(transicionar.ejecutar('x', 'CERRADO', ACTOR)).rejects.toThrow(NotFoundException);
  });

  it('informa el estado anterior para dejarlo en la auditoría (GAF-75)', async () => {
    const { crear, transicionar } = montar();
    const doc = await crear.ejecutar('cli-1', 'INFORME', ACTOR);

    const { documento, estadoAnterior } = await transicionar.ejecutarConAnterior(doc.id, 'CERRADO', ACTOR);

    expect(estadoAnterior).toBe('BORRADOR');
    expect(documento.getEstado()).toBe('CERRADO');
  });
});

describe('ListarDocumentosUseCase / ObtenerDocumentoUseCase', () => {
  it('lista la cola de revisión filtrando por estado', async () => {
    const { crear, transicionar, listar } = montar();
    const a = await crear.ejecutar('cli-1', 'INFORME', ACTOR);
    const b = await crear.ejecutar('cli-1', 'REPORTE', ACTOR);
    await crear.ejecutar('cli-2', 'INFORME', ACTOR);
    for (const doc of [a, b]) {
      await transicionar.ejecutar(doc.id, 'CERRADO', ACTOR);
      await transicionar.ejecutar(doc.id, 'ENVIADO_A_REVISION', ACTOR);
    }

    const cola = await listar.ejecutar({ estado: 'ENVIADO_A_REVISION' });
    expect(cola.map((d) => d.id).sort()).toEqual([a.id, b.id].sort());
    expect(await listar.ejecutar({})).toHaveLength(3);
    expect(await listar.ejecutar({ tipo: 'REPORTE' })).toHaveLength(1);
  });

  it('cada fila trae el estado de su PDF (nulo si nadie lo ha pedido)', async () => {
    const { crear, listar } = montar();
    await crear.ejecutar('cli-1', 'INFORME', ACTOR);
    const [fila] = await listar.ejecutar({});
    expect(fila).toHaveProperty('pdfEstado', null);
  });

  it('obtener lanza NotFound si no existe', async () => {
    const { obtener } = montar();
    await expect(obtener.ejecutar('nada')).rejects.toThrow(NotFoundException);
  });
});
