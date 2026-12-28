import { ConflictException, NotFoundException } from '@nestjs/common';
import type { ReporteRoedores } from '@gafer/contracts';
import { InformeDeLaVisita, ReporteRoedoresOrigenPort } from '../domain/ports/reporte-roedores.port';
import { MOTIVO_REGENERACION_REPORTE } from '../domain/documento';
import { revisionDocumento } from '../domain/vista-previa';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { ReporteRoedoresRepositoryMemory } from '../infrastructure/reporte-roedores.repository.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { AlmacenVistaPreviaMemory } from '../infrastructure/vista-previa.memory';
import { claveVistaPrevia } from '../domain/vista-previa';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { CrearReporteRoedoresUseCase } from './crear-reporte-roedores.usecase';
import { NumeracionDocumento } from './numeracion-documento';
import { ObtenerDocumentoUseCase } from './obtener-documento.usecase';
import { RegenerarReporteRoedoresUseCase } from './regenerar-reporte-roedores.usecase';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';

const SUPERVISOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };

function reporte(consumoB: boolean): ReporteRoedores {
  return {
    version: 1,
    proyectoId: 'proy-1',
    visitaId: 'v4',
    fechaVisita: '2026-02-04',
    periodo: { desde: '2026-02-01', hasta: '2026-02-04' },
    inspeccionId: 'insp-1',
    planos: [
      {
        planoId: 'plano-1',
        nombre: consumoB ? 'Planta baja (corregida)' : 'Planta baja',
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

/** El mapa murino "vivo": `corregido` simula que se corrigió la visita después de crear el reporte. */
class OrigenFalso implements ReporteRoedoresOrigenPort {
  corregido = false;
  llamadas: Array<[string, string | undefined]> = [];
  informe: InformeDeLaVisita | null = null;
  async armar(proyectoId: string, visitaId?: string) {
    this.llamadas.push([proyectoId, visitaId]);
    return { clienteId: 'cli-1', reporte: reporte(this.corregido) };
  }
  async informeDeLaVisita() {
    return this.informe;
  }
}

function montar() {
  const repo = new DocumentoRepositoryMemory();
  const reportes = new ReporteRoedoresRepositoryMemory();
  const tx = new TransaccionMemory();
  const origen = new OrigenFalso();
  const vistas = new AlmacenVistaPreviaMemory();
  const numerador = new NumeradorCorrelativoMemory();
  const clientes = new ClienteCodigoMemory({ 'cli-1': 'KAPPA' });
  const crear = new CrearReporteRoedoresUseCase(new CrearDocumentoUseCase(repo, numerador, clientes, tx), origen, reportes, tx);
  const regenerar = new RegenerarReporteRoedoresUseCase(repo, origen, reportes, tx, vistas);
  const transicionar = new TransicionarDocumentoUseCase(repo, tx, new NumeracionDocumento(numerador, clientes));
  const obtener = new ObtenerDocumentoUseCase(repo, undefined, undefined, undefined, reportes, undefined, origen);
  return { repo, reportes, origen, vistas, crear, regenerar, transicionar, obtener };
}

describe('RegenerarReporteRoedoresUseCase (spec §4: corregir el reporte antes de aprobarlo)', () => {
  it('vuelve a congelar los datos del mapa actual en el MISMO documento, sin número y con la misma presentación', async () => {
    const { crear, regenerar, reportes, origen, repo } = montar();
    const { documento } = await crear.ejecutar('proy-1', 'v4', SUPERVISOR, { incluirAura: false });
    origen.corregido = true;

    const resultado = await regenerar.ejecutar(documento.id, SUPERVISOR);

    // Mismo proyecto y visita que el congelado original.
    expect(origen.llamadas.at(-1)).toEqual(['proy-1', 'v4']);
    expect(resultado.version).toBe(2);
    expect(resultado.documento.id).toBe(documento.id);
    const vigente = await reportes.buscar(documento.id);
    expect(vigente?.planos[0].nombre).toBe('Planta baja (corregida)');
    expect(vigente?.presentacion).toEqual({ marcador: 'TIPO_Y_ESTADO', aura: false });
    // Spec §2: el número se asigna al aprobar; regenerar no lo toca.
    const guardado = await repo.buscarPorId(documento.id);
    expect([guardado?.codigo, guardado?.numeroCorrelativo, guardado?.getEstado()]).toEqual([null, null, 'ENVIADO_A_REVISION']);
    expect(await repo.listar({})).toHaveLength(1);
  });

  it('conserva cada congelado anterior: las versiones se agregan, ninguna se reemplaza', async () => {
    const { crear, regenerar, reportes, origen } = montar();
    const { documento } = await crear.ejecutar('proy-1', 'v4', SUPERVISOR);
    origen.corregido = true;
    await regenerar.ejecutar(documento.id, SUPERVISOR);
    const tercera = await regenerar.ejecutar(documento.id, SUPERVISOR);

    expect(tercera.version).toBe(3);
    expect(reportes.versiones(documento.id).map((v) => v.planos[0].nombre)).toEqual([
      'Planta baja',
      'Planta baja (corregida)',
      'Planta baja (corregida)',
    ]);
  });

  it('deja la regeneración en el historial y cambia la revisión del documento (los borradores anteriores ya no valen)', async () => {
    const { crear, regenerar, repo, vistas } = montar();
    const { documento } = await crear.ejecutar('proy-1', 'v4', SUPERVISOR);
    const antes = revisionDocumento((await repo.obtenerDetalle(documento.id))!);
    await vistas.guardar(claveVistaPrevia(documento.id, 'sol-1'), Buffer.from('%PDF borrador'));

    await regenerar.ejecutar(documento.id, SUPERVISOR);

    const detalle = (await repo.obtenerDetalle(documento.id))!;
    expect(detalle.transiciones.at(-1)).toMatchObject({
      estadoAnterior: 'ENVIADO_A_REVISION',
      estadoNuevo: 'ENVIADO_A_REVISION',
      actorUsuario: 'SUP.UNO',
      motivo: MOTIVO_REGENERACION_REPORTE,
    });
    expect(revisionDocumento(detalle)).not.toBe(antes);
    expect(await vistas.obtener(claveVistaPrevia(documento.id, 'sol-1'))).toBeNull();
  });

  it('un reporte observado vuelve a revisión al regenerarlo (la regeneración es su corrección)', async () => {
    const { crear, regenerar, transicionar, repo } = montar();
    const { documento } = await crear.ejecutar('proy-1', 'v4', SUPERVISOR);
    await transicionar.ejecutar(documento.id, 'OBSERVADO', SUPERVISOR, 'La estación 2 tiene mal el consumo');

    const { documento: regenerado } = await regenerar.ejecutar(documento.id, SUPERVISOR);

    expect(regenerado.getEstado()).toBe('ENVIADO_A_REVISION');
    const detalle = (await repo.obtenerDetalle(documento.id))!;
    expect(detalle.transiciones.at(-1)).toMatchObject({ estadoAnterior: 'OBSERVADO', estadoNuevo: 'ENVIADO_A_REVISION', motivo: MOTIVO_REGENERACION_REPORTE });
    // Y se puede aprobar: recibe entonces su número.
    const aprobado = await transicionar.ejecutar(documento.id, 'APROBADO', SUPERVISOR);
    expect(aprobado.codigo).toMatch(/^REPORTE-KAPPA-001-\d{4}$/);
  });

  it('un reporte aprobado no se regenera (409: hay que reabrirlo primero) y sus datos no cambian', async () => {
    const { crear, regenerar, transicionar, reportes, origen } = montar();
    const { documento } = await crear.ejecutar('proy-1', 'v4', SUPERVISOR);
    await transicionar.ejecutar(documento.id, 'APROBADO', SUPERVISOR);
    origen.corregido = true;

    await expect(regenerar.ejecutar(documento.id, SUPERVISOR)).rejects.toThrow(ConflictException);
    await expect(regenerar.ejecutar(documento.id, SUPERVISOR)).rejects.toThrow(/reabrirlo primero/);
    expect((await reportes.buscar(documento.id))?.planos[0].nombre).toBe('Planta baja');
    expect(reportes.versiones(documento.id)).toHaveLength(1);
  });

  it('409 para un documento que no es un reporte de roedores o que no tiene datos del mapa; 404 si no existe', async () => {
    const { regenerar, repo } = montar();
    const crearDoc = new CrearDocumentoUseCase(repo, new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA' }), new TransaccionMemory());
    const informe = await crearDoc.ejecutar('cli-1', 'INFORME', SUPERVISOR);
    informe.transicionarA('CERRADO', SUPERVISOR);
    informe.transicionarA('ENVIADO_A_REVISION', SUPERVISOR);
    await repo.guardar(informe);
    await expect(regenerar.ejecutar(informe.id, SUPERVISOR)).rejects.toThrow(/Solo se puede regenerar un Reporte/);

    const manual = await crearDoc.ejecutar('cli-1', 'REPORTE', SUPERVISOR);
    manual.transicionarA('CERRADO', SUPERVISOR);
    manual.transicionarA('ENVIADO_A_REVISION', SUPERVISOR);
    await repo.guardar(manual);
    await expect(regenerar.ejecutar(manual.id, SUPERVISOR)).rejects.toThrow(ConflictException);

    await expect(regenerar.ejecutar('no-existe', SUPERVISOR)).rejects.toThrow(NotFoundException);
  });
});

describe('Detalle del reporte: cómo corregirlo (spec §4)', () => {
  it('en revisión informa la visita, la sede y el informe de esa visita', async () => {
    const { crear, obtener, origen } = montar();
    origen.informe = { id: 'inf-1', codigo: null, estado: 'ENVIADO_A_REVISION' };
    const { documento } = await crear.ejecutar('proy-1', 'v4', SUPERVISOR);

    const detalle = await obtener.ejecutar(documento.id);

    expect(detalle.correccionReporte).toEqual({
      proyectoId: 'proy-1',
      visitaId: 'v4',
      fechaVisita: '2026-02-04',
      informeVisita: { id: 'inf-1', codigo: null, estado: 'ENVIADO_A_REVISION' },
    });
  });

  it('aprobado ya no ofrece corregirlo', async () => {
    const { crear, obtener, transicionar } = montar();
    const { documento } = await crear.ejecutar('proy-1', 'v4', SUPERVISOR);
    await transicionar.ejecutar(documento.id, 'APROBADO', SUPERVISOR);
    expect((await obtener.ejecutar(documento.id)).correccionReporte).toBeUndefined();
  });
});
