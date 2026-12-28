import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EstacionVisitaEntrada } from '@gafer/contracts';
import { ImagenPlanoRepositoryMemory } from '../infrastructure/imagen-plano.repository.memory';
import { MapaRepositoryMemory } from '../infrastructure/mapa.repository.memory';
import { CrearPlanoUseCase } from './crear-plano.usecase';
import { ObtenerDatosReporteRoedoresUseCase } from './obtener-datos-reporte-roedores.usecase';
import { ObtenerMapaVisitaUseCase } from './obtener-mapa-visita.usecase';
import { RegistrarVisitaMapaUseCase } from './registrar-visita-mapa.usecase';

const PROYECTO = 'p1';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const SUPERVISOR = { id: 'supervisor', cargo: 'SUPERVISOR' } as const;

const inspeccion = (huboConsumo: boolean) => ({ tipoCebo: 'Bloque', cantidadGramos: 20, lote: 'L-1', vencimiento: '2027-01-01', huboConsumo });
const nueva = (estacionId: string, numero: number, extra: Partial<EstacionVisitaEntrada> = {}): EstacionVisitaEntrada => ({
  estacionId,
  numero,
  tipoEstacion: 'CEBO_RATICIDA',
  posicion: { x: 64 * numero, y: 64 },
  instalada: true,
  reubicada: false,
  inspeccion: null,
  ...extra,
});
const insp = (estacionId: string, numero: number, consumo: boolean, extra: Partial<EstacionVisitaEntrada> = {}) =>
  nueva(estacionId, numero, { instalada: false, inspeccion: inspeccion(consumo), ...extra });

async function armar() {
  const repo = new MapaRepositoryMemory();
  repo.sembrarProyecto(PROYECTO);
  repo.sembrarProyecto('otro');
  const visita = (n: number, proyectoId = PROYECTO, fecha = `2026-02-${String(n).padStart(2, '0')}`) => {
    const id = `v${n}`;
    repo.sembrarVisita({ id, proyectoId, fecha, hora: '08:00', estadoCampo: 'EN_CURSO', tecnicoTitularId: null });
    return id;
  };
  const crearPlano = new CrearPlanoUseCase(repo);
  const registrarUc = new RegistrarVisitaMapaUseCase(repo);
  const registrar = (planoId: string, visitaId: string, estaciones: EstacionVisitaEntrada[]) =>
    registrarUc.ejecutar(planoId, visitaId, { estaciones }, SUPERVISOR);
  const terreno = { puntos: [{ x: 0, y: 0 }, { x: 320, y: 0 }, { x: 320, y: 256 }], cerrado: true };
  const planta = await crearPlano.ejecutar(PROYECTO, { nombre: 'Planta baja', ...terreno });
  const almacen = await crearPlano.ejecutar(PROYECTO, { nombre: 'Almacén', ...terreno });
  const imagenes = new ImagenPlanoRepositoryMemory();
  return {
    repo,
    imagenes,
    visita,
    registrar,
    planta,
    almacen,
    uc: new ObtenerDatosReporteRoedoresUseCase(repo, imagenes),
    mapaWeb: new ObtenerMapaVisitaUseCase(repo),
  };
}

describe('ObtenerDatosReporteRoedoresUseCase (GAF-63)', () => {
  it('toma de cada plano el mismo mapa que muestra la web para esa visita: estaciones, aura, irradiación y resumen', async () => {
    const { visita, registrar, planta, uc, mapaWeb } = await armar();
    const [v1, v2, v3, v4] = [visita(1), visita(2), visita(3), visita(4)];
    const trampa = { tipoEstacion: 'TRAMPA_MECANICA' } as const;
    await registrar(planta.id, v1, [nueva(A, 1), nueva(B, 2, trampa)]);
    await registrar(planta.id, v2, [insp(A, 1, true), insp(B, 2, false, trampa)]);
    await registrar(planta.id, v3, [insp(A, 1, true), insp(B, 2, true, trampa)]);
    await registrar(planta.id, v4, [insp(A, 1, true), insp(B, 2, true, trampa)]);

    const reporte = await uc.ejecutar(PROYECTO, v4);
    const web = await mapaWeb.ejecutar(planta.id, v4);

    expect(reporte).toMatchObject({ version: 1, proyectoId: PROYECTO, visitaId: v4, fechaVisita: '2026-02-04' });
    expect(reporte.planos).toHaveLength(1);
    const [plano] = reporte.planos;
    expect(plano).toMatchObject({ planoId: planta.id, nombre: 'Planta baja', puntos: planta.puntos, cerrado: true });
    expect(plano.estaciones.map((e) => e.estacion)).toEqual(web.estaciones.map((e) => e.estacion));
    expect(plano.estaciones.map((e) => e.posicion)).toEqual(web.estaciones.map((e) => e.posicion));
    expect(plano.resumen).toEqual(web.resumen);
    expect(plano.irradiacion).toEqual(web.irradiacion);
    expect(plano.estaciones.map((e) => e.estacion.colorAura)).toEqual(['NARANJA', 'AMARILLO']);
    expect(reporte.periodo).toEqual({ desde: '2026-02-01', hasta: '2026-02-04' });
  });

  it('el historial de consumo de cada estación son sus últimas 4 inspecciones, de la más antigua a la más reciente', async () => {
    const { visita, registrar, planta, uc } = await armar();
    await registrar(planta.id, visita(1), [nueva(A, 1)]);
    const consumos = [true, false, true, true, false];
    for (let i = 0; i < consumos.length; i += 1) await registrar(planta.id, visita(i + 2), [insp(A, 1, consumos[i])]);

    const reporte = await uc.ejecutar(PROYECTO, 'v6');
    const historial = reporte.planos[0].estaciones[0].historial;
    expect(historial.map((h) => h.fecha)).toEqual(['2026-02-03', '2026-02-04', '2026-02-05', '2026-02-06']);
    expect(historial.map((h) => h.huboConsumo)).toEqual([false, true, true, false]);
  });

  it('sin visita indicada usa la última visita del proyecto con estaciones registradas en algún plano', async () => {
    const { visita, registrar, planta, almacen, uc } = await armar();
    await registrar(planta.id, visita(1), [nueva(A, 1)]);
    await registrar(almacen.id, visita(2), [nueva(C, 1)]);
    visita(3); // programada, aún sin registro

    const reporte = await uc.ejecutar(PROYECTO);
    expect(reporte.visitaId).toBe('v2');
    expect(reporte.planos.map((p) => p.nombre)).toEqual(['Almacén']);
    expect(reporte.planosSinRegistro).toEqual(['Planta baja']);
  });

  it('nombra los planos sin registro en la visita y no los dibuja', async () => {
    const { visita, registrar, planta, uc } = await armar();
    const v1 = visita(1);
    await registrar(planta.id, v1, [nueva(A, 1)]);
    const reporte = await uc.ejecutar(PROYECTO, v1);
    expect(reporte.planos.map((p) => p.nombre)).toEqual(['Planta baja']);
    expect(reporte.planosSinRegistro).toEqual(['Almacén']);
  });

  it('rechaza un proyecto inexistente y una visita que no es del proyecto (404)', async () => {
    const { visita, uc } = await armar();
    await expect(uc.ejecutar('nope')).rejects.toBeInstanceOf(NotFoundException);
    await expect(uc.ejecutar(PROYECTO, 'no-existe')).rejects.toBeInstanceOf(NotFoundException);
    const ajena = visita(9, 'otro');
    await expect(uc.ejecutar(PROYECTO, ajena)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sin estaciones registradas en la visita (o en ninguna visita) no hay reporte que armar (409)', async () => {
    const { visita, uc } = await armar();
    const v1 = visita(1);
    const sinRegistro = await uc.ejecutar(PROYECTO, v1).catch((e) => e);
    expect(sinRegistro).toBeInstanceOf(ConflictException);
    expect(sinRegistro.message).toBe('La visita del 2026-02-01 no tiene estaciones registradas en ningún plano del proyecto');
    const sinVisitas = await uc.ejecutar(PROYECTO).catch((e) => e);
    expect(sinVisitas).toBeInstanceOf(ConflictException);
    expect(sinVisitas.message).toBe('El proyecto todavía no tiene visitas con estaciones registradas en su mapa murino');
  });

  describe('plano con imagen de fondo (GAF-101)', () => {
    const subir = (imagenes: ImagenPlanoRepositoryMemory, planoId: string, n: number, vigenteDesde: string) =>
      imagenes.agregarVersion(planoId, {
        storageKey: `planos/${planoId}/0000000${n}-0000-4000-8000-000000000000.png`,
        contentType: 'image/png',
        tamanoBytes: 1024,
        vigenteDesde,
        subidaPor: 'supervisor',
      });

    it('congela la versión de la imagen que aplica a la visita y las posiciones de sus estaciones sobre ella', async () => {
      const { imagenes, visita, registrar, planta, almacen, uc } = await armar();
      const [v1, v2, v3] = [visita(1), visita(2), visita(3)];
      await registrar(planta.id, v1, [nueva(A, 1), nueva(B, 2)]);
      await registrar(planta.id, v2, [insp(A, 1, true), insp(B, 2, false)]);
      await registrar(planta.id, v3, [insp(A, 1, true)]);
      await subir(imagenes, planta.id, 1, '2026-02-02');
      await imagenes.ubicarEnVigente(planta.id, A, { x: 0.1, y: 0.2 });
      await subir(imagenes, planta.id, 2, '2026-02-03');
      await imagenes.ubicarEnVigente(planta.id, A, { x: 0.5, y: 0.5 });
      await imagenes.ubicarEnVigente(planta.id, B, { x: 0.9, y: 0.9 });

      const enV2 = (await uc.ejecutar(PROYECTO, v2)).planos[0];
      expect(enV2.imagen).toEqual({
        version: 1,
        storageKey: `planos/${planta.id}/00000001-0000-4000-8000-000000000000.png`,
        contentType: 'image/png',
        vigenteDesde: '2026-02-02',
        // B no se ubicó en la versión 1: toma su lugar en la versión 2, la posterior más cercana que lo tiene.
        ubicaciones: [
          { estacionId: A, posicion: { x: 0.1, y: 0.2 } },
          { estacionId: B, posicion: { x: 0.9, y: 0.9 } },
        ],
      });
      // La versión 1 no cambia: la herencia se resuelve al congelar el reporte.
      expect(await imagenes.ubicaciones(planta.id, 1)).toEqual([{ estacionId: A, posicion: { x: 0.1, y: 0.2 } }]);

      // B se retiró en la tercera visita: su ubicación sobre la imagen no viaja en el reporte.
      const enV3 = (await uc.ejecutar(PROYECTO, v3)).planos[0];
      expect(enV3.imagen).toMatchObject({ version: 2, vigenteDesde: '2026-02-03', ubicaciones: [{ estacionId: A, posicion: { x: 0.5, y: 0.5 } }] });

      // Una visita anterior a la primera imagen se ve con la primera, con todas sus estaciones ubicadas.
      expect((await uc.ejecutar(PROYECTO, v1)).planos[0].imagen).toMatchObject({
        version: 1,
        ubicaciones: [
          { estacionId: A, posicion: { x: 0.1, y: 0.2 } },
          { estacionId: B, posicion: { x: 0.9, y: 0.9 } },
        ],
      });

      await registrar(almacen.id, v3, [nueva(C, 1)]);
      const sinImagen = (await uc.ejecutar(PROYECTO, v3)).planos.find((p) => p.planoId === almacen.id);
      expect(sinImagen?.imagen).toBeNull();
    });

    it('el plano anterior del mapa comparativo lleva la imagen con que la web muestra esa visita anterior', async () => {
      const { imagenes, visita, registrar, planta, uc } = await armar();
      const [v1, v2, v3] = [visita(1), visita(2), visita(3)];
      await registrar(planta.id, v1, [nueva(A, 1)]);
      await registrar(planta.id, v2, [insp(A, 1, true)]);
      await registrar(planta.id, v3, [insp(A, 1, false)]);
      await subir(imagenes, planta.id, 1, '2026-02-01');
      await imagenes.ubicarEnVigente(planta.id, A, { x: 0.1, y: 0.2 });
      await subir(imagenes, planta.id, 2, '2026-02-03');
      await imagenes.ubicarEnVigente(planta.id, A, { x: 0.6, y: 0.6 });

      const plano = (await uc.ejecutar(PROYECTO, v3)).planos[0];
      expect(plano.imagen).toMatchObject({ version: 2, ubicaciones: [{ estacionId: A, posicion: { x: 0.6, y: 0.6 } }] });
      expect(plano.anterior).toMatchObject({
        visitaId: v2,
        fecha: '2026-02-02',
        imagen: { version: 1, ubicaciones: [{ estacionId: A, posicion: { x: 0.1, y: 0.2 } }] },
      });
      expect(plano.anterior?.estaciones.map((e) => e.estacion.colorAura)).toEqual(['VERDE']);
      expect(plano.estaciones[0].tendencia).toBe('BAJA');
    });

    it('compara con la última visita registrada de un mes anterior, usando la imagen vigente ese día', async () => {
      const { imagenes, visita, registrar, planta, uc } = await armar();
      await registrar(planta.id, visita(1, PROYECTO, '2025-12-10'), [nueva(A, 1)]);
      const comparativa = visita(2, PROYECTO, '2025-12-20');
      await registrar(planta.id, comparativa, [insp(A, 1, false)]);
      visita(3, PROYECTO, '2026-01-15'); // Sin registro de estaciones.
      await registrar(planta.id, visita(4), [insp(A, 1, true)]);
      const actual = visita(5);
      await registrar(planta.id, actual, [insp(A, 1, false)]);
      await subir(imagenes, planta.id, 1, '2025-12-01');
      await imagenes.ubicarEnVigente(planta.id, A, { x: 0.1, y: 0.2 });
      await subir(imagenes, planta.id, 2, '2026-02-01');
      await imagenes.ubicarEnVigente(planta.id, A, { x: 0.6, y: 0.6 });

      const [plano] = (await uc.ejecutar(PROYECTO, actual)).planos;
      expect(plano.imagen?.version).toBe(2);
      expect(plano.anterior).toMatchObject({
        visitaId: comparativa,
        fecha: '2025-12-20',
        imagen: { version: 1, ubicaciones: [{ estacionId: A, posicion: { x: 0.1, y: 0.2 } }] },
      });
      expect(plano.anterior?.estaciones[0].estacion.colorAura).toBe('SIN_COLOR');
      expect(plano.estaciones[0].tendencia).toBe('BAJA');
    });
  });
});
