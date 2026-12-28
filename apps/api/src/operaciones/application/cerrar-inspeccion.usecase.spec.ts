import { ConflictException } from '@nestjs/common';
import { CerrarInspeccionUseCase } from './cerrar-inspeccion.usecase';
import { Inspeccion } from '../domain/inspeccion';
import { InspeccionRepositoryMemory } from '../infrastructure/inspeccion.repository.memory';
import { InformeInspeccionPort, TransaccionCierrePort } from '../domain/ports/informe-inspeccion.port';
import { InsumoRepository } from '../../mantenimiento/domain/ports/insumo.repository';
import { DescuentoInventarioPort } from '../domain/ports/descuento-inventario.port';

const ACTOR = { id: '22222222-2222-4222-8222-222222222222', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
const CONTEXTO = { trx: 'unica' };

const insumos = { buscarPorId: jest.fn(async () => null) } as unknown as InsumoRepository;

function montar(informe: InformeInspeccionPort) {
  const repo = new InspeccionRepositoryMemory();
  const guardar = jest.spyOn(repo, 'guardar');
  const transaccion: TransaccionCierrePort = { ejecutar: jest.fn((trabajo) => trabajo(CONTEXTO)) };
  const usecase = new CerrarInspeccionUseCase(repo, insumos, undefined, undefined, informe, transaccion);
  return { repo, guardar, transaccion, usecase };
}

async function inspeccionAbierta(repo: InspeccionRepositoryMemory): Promise<void> {
  await repo.guardar(new Inspeccion({ id: 'insp-1', servicioId: 'serv-1', codigoInspeccion: 'GAFER-2026-KAPPA-001', fechaEjecucion: '2026-11-30' }));
}

describe('CerrarInspeccionUseCase: el cierre emite el informe para revisión', () => {
  it('cierra la inspección y emite su informe en la misma transacción, a nombre de quien cierra', async () => {
    const informe: InformeInspeccionPort = { emitirParaInspeccionCerrada: jest.fn(async () => ({ id: 'doc-1', codigo: 'INFORME-KAPPA-001-2026' })) };
    const { repo, guardar, usecase } = montar(informe);
    await inspeccionAbierta(repo);
    guardar.mockClear();

    const cerrada = await usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR });

    expect(cerrada.getEstado()).toBe('CERRADO');
    expect(guardar).toHaveBeenCalledWith(cerrada, CONTEXTO);
    expect(informe.emitirParaInspeccionCerrada).toHaveBeenCalledWith('insp-1', ACTOR, CONTEXTO);
  });

  it('si el informe no se puede emitir, el error sube para que la transacción deshaga el cierre', async () => {
    const informe: InformeInspeccionPort = {
      emitirParaInspeccionCerrada: jest.fn(async () => {
        throw new Error('sin código de cliente');
      }),
    };
    const { repo, usecase } = montar(informe);
    await inspeccionAbierta(repo);

    await expect(usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR })).rejects.toThrow('sin código de cliente');
  });

  it('una inspección ya cerrada responde 409 y no vuelve a emitir', async () => {
    const informe: InformeInspeccionPort = { emitirParaInspeccionCerrada: jest.fn(async () => ({ id: 'doc-1', codigo: 'X' })) };
    const { repo, usecase } = montar(informe);
    await inspeccionAbierta(repo);
    await usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR });

    const error = await usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR }).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ codigo: 'INSPECCION_CERRADA' });
    expect(informe.emitirParaInspeccionCerrada).toHaveBeenCalledTimes(1);
  });
});

describe('CerrarInspeccionUseCase: snapshot de los insumos aplicados (GAF-107, GAF-108)', () => {
  it('congela lo registrado en campo (lote, vencimiento, cantidad, unidad, zonas) y la ficha de seguridad del catálogo', async () => {
    const catalogo = {
      buscarPorId: jest.fn(async () => ({
        id: 'ins-1',
        nombreComercial: 'Producto Demo 10 EC',
        principioActivo: 'Activo demo',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: 'RD-DEMO-0001',
        concentracion: '10%',
        categoriaToxicologica: 'III',
        antidoto: 'Tratamiento sintomático (demo)',
        periodoReingreso: '4 horas',
      })),
    } as unknown as InsumoRepository;
    const repo = new InspeccionRepositoryMemory();
    await inspeccionAbierta(repo);
    const usecase = new CerrarInspeccionUseCase(repo, catalogo);

    const cerrada = await usecase.execute({
      inspeccionId: 'insp-1',
      consumos: [
        { insumoId: 'ins-1', dosisAplicada: '10 ml/L', lote: 'L-DEMO-1', cantidadUtilizada: 2.5, vencimiento: '2027-04-30', unidad: 'L', zonas: 'Almacén' },
      ],
    });

    const [insumo] = (cerrada.getSnapshot() as { insumos: Record<string, unknown>[] }).insumos;
    expect(insumo).toMatchObject({
      insumoId: 'ins-1',
      nombreHistorico: 'Producto Demo 10 EC',
      lote: 'L-DEMO-1',
      vencimiento: '2027-04-30',
      cantidadUtilizada: 2.5,
      unidad: 'L',
      zonas: 'Almacén',
      categoriaToxicologica: 'III',
      antidoto: 'Tratamiento sintomático (demo)',
      periodoReingreso: '4 horas',
    });
  });

  it('lo que el técnico no registró queda nulo, no se inventa', async () => {
    const catalogo = {
      buscarPorId: jest.fn(async () => ({ id: 'ins-1', nombreComercial: 'Producto Demo', unidadMedida: 'KG', categoriaToxicologica: null, antidoto: null, periodoReingreso: null })),
    } as unknown as InsumoRepository;
    const repo = new InspeccionRepositoryMemory();
    await inspeccionAbierta(repo);
    const cerrada = await new CerrarInspeccionUseCase(repo, catalogo).execute({
      inspeccionId: 'insp-1',
      consumos: [{ insumoId: 'ins-1', dosisAplicada: '1 g', lote: 'L-2', cantidadUtilizada: 1 }],
    });
    const [insumo] = (cerrada.getSnapshot() as { insumos: Record<string, unknown>[] }).insumos;
    expect(insumo).toMatchObject({ vencimiento: null, unidad: null, zonas: null, categoriaToxicologica: null, antidoto: null, periodoReingreso: null });
  });

  it('congela las claves de los anexos del insumo (ficha técnica, MSDS, resolución) para el PDF (GAF-50)', async () => {
    const catalogo = {
      buscarPorId: jest.fn(async () => ({
        id: 'ins-1',
        nombreComercial: 'Producto Demo',
        unidadMedida: 'L',
        fichaTecnicaKey: 'insumos/ficha-tecnica/a.pdf',
        hojaMsdsKey: 'insumos/hoja-msds/b.pdf',
        resolucionKey: null,
      })),
    } as unknown as InsumoRepository;
    const repo = new InspeccionRepositoryMemory();
    await inspeccionAbierta(repo);
    const cerrada = await new CerrarInspeccionUseCase(repo, catalogo).execute({
      inspeccionId: 'insp-1',
      consumos: [{ insumoId: 'ins-1', dosisAplicada: '1 ml', lote: 'L-1', cantidadUtilizada: 1 }],
    });
    const [insumo] = (cerrada.getSnapshot() as { insumos: Record<string, unknown>[] }).insumos;
    expect(insumo).toMatchObject({ fichaTecnicaKey: 'insumos/ficha-tecnica/a.pdf', hojaMsdsKey: 'insumos/hoja-msds/b.pdf', resolucionKey: null });
  });
});

describe('CerrarInspeccionUseCase: etiquetas congeladas (§13)', () => {
  it('congela en el snapshot las etiquetas vigentes de los códigos fijos', async () => {
    const repo = new InspeccionRepositoryMemory();
    await inspeccionAbierta(repo);
    const etiquetas = {
      listar: jest.fn(async () => [{ id: 'tipos-cebo', titulo: 'Tipos de cebo', opciones: [{ codigo: 'PELLETS', etiqueta: 'Pellet granulado' }] }]),
      guardar: jest.fn(),
    };
    const insumos = { buscarPorId: jest.fn() } as unknown as InsumoRepository;
    const cerrada = await new CerrarInspeccionUseCase(repo, insumos, undefined, undefined, undefined, undefined, undefined, etiquetas as never).execute({
      inspeccionId: 'insp-1',
    });
    expect((cerrada.getSnapshot() as Record<string, unknown>).etiquetas).toEqual({ 'tipos-cebo': { PELLETS: 'Pellet granulado' } });
  });
});

describe('CerrarInspeccionUseCase: descuento de inventario (GAF-78)', () => {
  const catalogo = {
    buscarPorId: jest.fn(async (id: string) => ({ id, nombreComercial: 'Producto Demo', unidadMedida: 'L' })),
  } as unknown as InsumoRepository;

  function montarConInventario(descontar: DescuentoInventarioPort['descontarConsumosDeInspeccion']) {
    const repo = new InspeccionRepositoryMemory();
    const transaccion: TransaccionCierrePort = { ejecutar: jest.fn((trabajo) => trabajo(CONTEXTO)) };
    const informe: InformeInspeccionPort = { emitirParaInspeccionCerrada: jest.fn(async () => ({ id: 'doc-1', codigo: 'X' })) };
    const inventario: DescuentoInventarioPort = { descontarConsumosDeInspeccion: jest.fn(descontar) };
    const usecase = new CerrarInspeccionUseCase(repo, catalogo, undefined, undefined, informe, transaccion, inventario);
    return { repo, usecase, inventario };
  }

  it('descuenta lo consumido según el snapshot, en la misma transacción del cierre y a nombre de quien cierra', async () => {
    const { repo, usecase, inventario } = montarConInventario(async () => undefined);
    await inspeccionAbierta(repo);

    await usecase.execute({
      inspeccionId: 'insp-1',
      actor: ACTOR,
      consumos: [
        { insumoId: 'ins-1', dosisAplicada: '10 ml/L', lote: 'L-1', cantidadUtilizada: 500, unidad: 'ml' },
        { insumoId: 'ins-2', dosisAplicada: '1 g', lote: 'L-2', cantidadUtilizada: 2 },
      ],
    });

    expect(inventario.descontarConsumosDeInspeccion).toHaveBeenCalledWith(
      'insp-1',
      [
        { insumoId: 'ins-1', lote: 'L-1', cantidad: 500, unidad: 'ml' },
        { insumoId: 'ins-2', lote: 'L-2', cantidad: 2, unidad: null },
      ],
      ACTOR,
      CONTEXTO,
    );
  });

  it('cerrar sin consumos también se informa: un recierre sin consumos devuelve lo descontado antes', async () => {
    const { repo, usecase, inventario } = montarConInventario(async () => undefined);
    await inspeccionAbierta(repo);
    await usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR });
    expect(inventario.descontarConsumosDeInspeccion).toHaveBeenCalledWith('insp-1', [], ACTOR, CONTEXTO);
  });

  it('si el descuento falla, el error sube para que la transacción deshaga el cierre', async () => {
    const { repo, usecase } = montarConInventario(async () => {
      throw new Error('base de datos no disponible');
    });
    await inspeccionAbierta(repo);
    await expect(usecase.execute({ inspeccionId: 'insp-1', actor: ACTOR })).rejects.toThrow('base de datos no disponible');
  });
});

describe('CerrarInspeccionUseCase: personal registrado en campo (requisitos 17 y 21)', () => {
  it('sin personalIds congela el personal de campo con nombre, cargo, DNI y rol', async () => {
    const informe: InformeInspeccionPort = { emitirParaInspeccionCerrada: jest.fn(async () => ({ id: 'doc-1', codigo: 'X' })) };
    const { repo, usecase } = montar(informe);
    await inspeccionAbierta(repo);

    const cerrada = await usecase.execute({
      inspeccionId: 'insp-1',
      personalDetalle: [
        { nombre: 'Persona Uno', cargo: 'Técnico', dni: '12345678', rol: 'OPERADOR_TECNICO' },
        { nombre: 'Persona Dos', cargo: 'Supervisor de campo', rol: 'SUPERVISOR_CAMPO' },
      ],
    });

    expect(cerrada.getSnapshot().personal).toEqual([
      expect.objectContaining({ nombreCompleto: 'Persona Uno', cargo: 'Técnico', dni: '12345678', rol: 'OPERADOR_TECNICO', origen: 'CAMPO' }),
      expect.objectContaining({ nombreCompleto: 'Persona Dos', cargo: 'Supervisor de campo', dni: null, rol: 'SUPERVISOR_CAMPO', origen: 'CAMPO' }),
    ]);
  });
});
