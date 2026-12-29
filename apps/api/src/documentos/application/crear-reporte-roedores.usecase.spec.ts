import { ConflictException, NotFoundException } from '@nestjs/common';
import type { ReporteRoedores } from '@gafer/contracts';
import { ReporteRoedoresOrigenPort } from '../domain/ports/reporte-roedores.port';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { ReporteRoedoresRepositoryMemory } from '../infrastructure/reporte-roedores.repository.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { CrearReporteRoedoresUseCase } from './crear-reporte-roedores.usecase';
import { NumeracionDocumento } from './numeracion-documento';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';
import { ObtenerDocumentoUseCase } from './obtener-documento.usecase';

const ACTOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };

function reporte(visitaId = 'v4'): ReporteRoedores {
  return {
    version: 1,
    proyectoId: 'proy-1',
    visitaId,
    fechaVisita: '2026-02-04',
    periodo: { desde: '2026-02-01', hasta: '2026-02-04' },
    planos: [
      {
        planoId: 'plano-1',
        nombre: 'Planta baja',
        puntos: [],
        cerrado: true,
        estaciones: [],
        resumen: { estaciones: 0, circulos: 0, cuadrados: 0, icono: {}, aura: {}, desde: '2026-02-01', hasta: '2026-02-04' },
        irradiacion: [],
      },
    ],
    planosSinRegistro: [],
  };
}

class OrigenFalso implements ReporteRoedoresOrigenPort {
  llamadas: Array<[string, string | undefined]> = [];
  constructor(private readonly respuesta: () => Promise<{ clienteId: string; reporte: ReporteRoedores }>) {}
  async armar(proyectoId: string, visitaId?: string) {
    this.llamadas.push([proyectoId, visitaId]);
    return this.respuesta();
  }
  async informeDeLaVisita() {
    return null;
  }
}

function montar(origen: ReporteRoedoresOrigenPort) {
  const repo = new DocumentoRepositoryMemory();
  const reportes = new ReporteRoedoresRepositoryMemory(repo);
  const tx = new TransaccionMemory();
  const crear = new CrearDocumentoUseCase(repo, new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA' }), tx);
  return { repo, reportes, uc: new CrearReporteRoedoresUseCase(crear, origen, reportes, tx), obtener: new ObtenerDocumentoUseCase(repo) };
}

describe('CrearReporteRoedoresUseCase (GAF-63)', () => {
  it('crea un REPORTE del cliente y proyecto, lo deja en revisión y congela los datos del mapa', async () => {
    const origen = new OrigenFalso(async () => ({ clienteId: 'cli-1', reporte: reporte() }));
    const { uc, reportes, obtener } = montar(origen);

    const { documento, reporte: congelado } = await uc.ejecutar('proy-1', 'v4', ACTOR);

    expect(origen.llamadas).toEqual([['proy-1', 'v4']]);
    expect(documento.tipo).toBe('REPORTE');
    // Spec §2: el reporte queda en revisión sin número; lo recibe al aprobarse.
    expect([documento.codigo, documento.numeroCorrelativo]).toEqual([null, null]);
    expect(documento.proyectoId).toBe('proy-1');
    expect(documento.inspeccionId).toBeNull();
    expect(documento.getEstado()).toBe('ENVIADO_A_REVISION');
    // GAF-102: se congela también cómo se dibujan las estaciones; por defecto, con el aura.
    const conPresentacion = { ...reporte(), presentacion: { marcador: 'TIPO_Y_ESTADO', aura: true } };
    expect(congelado).toEqual(conPresentacion);
    expect(await reportes.buscar(documento.id)).toEqual(conPresentacion);

    const detalle = await obtener.ejecutar(documento.id);
    expect(detalle.transiciones.map((t) => t.estadoNuevo)).toEqual(['BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION']);
    expect(detalle.transiciones[2]).toMatchObject({ actorUsuario: 'SUP.UNO', motivo: 'Reporte de roedores de la visita del 2026-02-04 enviado a revisión' });
  });

  it('GAF-102: sin aura, el reporte congela que no se dibuje (el tipo y el estado se dibujan siempre)', async () => {
    const { uc, reportes } = montar(new OrigenFalso(async () => ({ clienteId: 'cli-1', reporte: reporte() })));
    const { documento } = await uc.ejecutar('proy-1', undefined, ACTOR, { incluirAura: false });
    expect((await reportes.buscar(documento.id))?.presentacion).toEqual({ marcador: 'TIPO_Y_ESTADO', aura: false });
  });

  it('al aprobarlo, el reporte toma el siguiente número de su serie REPORTE (spec §2)', async () => {
    const visitas = ['v3', 'v4'];
    const { uc, repo } = montar(new OrigenFalso(async () => ({ clienteId: 'cli-1', reporte: reporte(visitas.pop()) })));
    const numeracion = new NumeracionDocumento(new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA' }));
    const transicionar = new TransicionarDocumentoUseCase(repo, new TransaccionMemory(), numeracion);
    const a = await uc.ejecutar('proy-1', undefined, ACTOR);
    const b = await uc.ejecutar('proy-1', undefined, ACTOR);

    const aprobadoB = await transicionar.ejecutar(b.documento.id, 'APROBADO', ACTOR);
    const aprobadoA = await transicionar.ejecutar(a.documento.id, 'APROBADO', ACTOR);

    expect([aprobadoB.numeroCorrelativo, aprobadoA.numeroCorrelativo]).toEqual([1, 2]);
    expect(aprobadoB.codigo).toMatch(/^REPORTE-KAPPA-001-\d{4}$/);
  });

  it('H-008: con un reporte vigente de la visita responde 409 con ese documento; anulado, permite reemplazarlo', async () => {
    const { uc, repo } = montar(new OrigenFalso(async () => ({ clienteId: 'cli-1', reporte: reporte() })));
    const { documento } = await uc.ejecutar('proy-1', 'v4', ACTOR);

    const repetido = await uc.ejecutar('proy-1', 'v4', ACTOR).catch((error: ConflictException) => error);
    expect(repetido).toBeInstanceOf(ConflictException);
    expect((repetido as ConflictException).getResponse()).toMatchObject({ codigo: 'REPORTE_YA_EXISTE', documentoId: documento.id });

    const numeracion = new NumeracionDocumento(new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA' }));
    const transicionar = new TransicionarDocumentoUseCase(repo, new TransaccionMemory(), numeracion);
    await transicionar.ejecutar(documento.id, 'OBSERVADO', ACTOR, 'Corregir');
    await transicionar.ejecutar(documento.id, 'ANULADO', ACTOR, 'Se reemplaza');
    expect((await uc.ejecutar('proy-1', 'v4', ACTOR)).documento.id).not.toBe(documento.id);
  });

  it('los datos congelados no cambian aunque el mapa cambie después', async () => {
    let visita = 'v4';
    const { uc, reportes } = montar(new OrigenFalso(async () => ({ clienteId: 'cli-1', reporte: reporte(visita) })));
    const { documento } = await uc.ejecutar('proy-1', undefined, ACTOR);
    visita = 'v5';
    expect((await reportes.buscar(documento.id))?.visitaId).toBe('v4');
  });

  it('si el mapa no tiene datos (404/409) no crea documento ni consume número', async () => {
    const sinDatos = new OrigenFalso(async () => {
      throw new ConflictException('sin estaciones');
    });
    const { uc, repo } = montar(sinDatos);
    await expect(uc.ejecutar('proy-1', 'v4', ACTOR)).rejects.toBeInstanceOf(ConflictException);
    expect(await repo.listar({})).toEqual([]);

    const ajeno = new OrigenFalso(async () => {
      throw new NotFoundException('no existe');
    });
    await expect(montar(ajeno).uc.ejecutar('proy-x', undefined, ACTOR)).rejects.toBeInstanceOf(NotFoundException);
  });
});
