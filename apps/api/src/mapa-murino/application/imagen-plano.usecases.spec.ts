import { NotFoundException } from '@nestjs/common';
import { LIMITES_IMAGEN_PLANO } from '@gafer/contracts';
import { ConflictoMapaError, PermisoMapaError, ReglaMapaError } from '../domain/registro-visita';
import { AlmacenImagenPlanoMemory } from '../infrastructure/almacen-imagen-plano.memory';
import { ImagenPlanoRepositoryMemory } from '../infrastructure/imagen-plano.repository.memory';
import { MapaRepositoryMemory } from '../infrastructure/mapa.repository.memory';
import { ConfirmarImagenPlanoUseCase } from './confirmar-imagen-plano.usecase';
import { LeerImagenPlanoUseCase } from './leer-imagen-plano.usecase';
import { SolicitarSubidaImagenPlanoUseCase } from './solicitar-subida-imagen-plano.usecase';
import { UbicarEstacionEnImagenUseCase } from './ubicar-estacion-en-imagen.usecase';

const PROYECTO = 'p1';
const ESTACION = '33333333-3333-4333-8333-333333333333';
const ACTOR = '44444444-4444-4444-8444-444444444444';
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);

async function armar() {
  const mapa = new MapaRepositoryMemory();
  mapa.sembrarProyecto(PROYECTO);
  const plano = { id: '11111111-1111-4111-8111-111111111111', proyectoId: PROYECTO, nombre: 'Patio', puntos: [], cerrado: false };
  await mapa.crearPlano(plano);
  const repo = new ImagenPlanoRepositoryMemory();
  repo.sembrarEstacion(plano.id, ESTACION);
  const almacen = new AlmacenImagenPlanoMemory();
  let hoy = '2026-12-01';
  const leer = new LeerImagenPlanoUseCase(repo, almacen);
  return {
    mapa,
    plano,
    repo,
    almacen,
    cambiarHoy: (fecha: string) => {
      hoy = fecha;
    },
    solicitar: new SolicitarSubidaImagenPlanoUseCase(mapa, almacen),
    confirmar: new ConfirmarImagenPlanoUseCase(mapa, repo, almacen, leer, () => hoy),
    ubicar: new UbicarEstacionEnImagenUseCase(mapa, repo, leer),
    leer,
  };
}

/** Sube una imagen como lo haría el navegador: pide la URL y deja el archivo en el almacenamiento. */
async function subir(ctx: Awaited<ReturnType<typeof armar>>, bytes: Uint8Array = PNG, tipo: 'image/png' | 'image/jpeg' = 'image/png') {
  const { key } = await ctx.solicitar.ejecutar(ctx.plano.id, { contentType: tipo, tamanoBytes: bytes.length });
  ctx.almacen.guardar(key, bytes);
  return key;
}

describe('SolicitarSubidaImagenPlanoUseCase', () => {
  it('genera una clave nueva por subida, en la carpeta del plano, y su URL prefirmada', async () => {
    const ctx = await armar();
    const a = await ctx.solicitar.ejecutar(ctx.plano.id, { contentType: 'image/png', tamanoBytes: 100 });
    const b = await ctx.solicitar.ejecutar(ctx.plano.id, { contentType: 'image/jpeg', tamanoBytes: 100 });
    expect(a.key).toMatch(new RegExp(`^planos/${ctx.plano.id}/[0-9a-f-]{36}\\.png$`));
    expect(b.key).toMatch(/\.jpg$/);
    expect(a.key).not.toBe(b.key.replace(/\.jpg$/, '.png'));
    expect(a.uploadUrl).toContain(a.key);
    expect(a.expiresInSeconds).toBeGreaterThan(0);
  });

  it('responde 404 si el plano no existe', async () => {
    const ctx = await armar();
    await expect(ctx.solicitar.ejecutar('nope', { contentType: 'image/png', tamanoBytes: 1 })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ConfirmarImagenPlanoUseCase', () => {
  it('la imagen subida queda como versión 1 vigente desde hoy, sin estaciones ubicadas', async () => {
    const ctx = await armar();
    const key = await subir(ctx);
    const imagen = await ctx.confirmar.ejecutar(ctx.plano.id, key, ACTOR);
    expect(imagen).toEqual({ version: 1, url: `memoria://${key}`, contentType: 'image/png', vigenteDesde: '2026-12-01', ubicaciones: [] });
    expect(await ctx.leer.vigente(ctx.plano.id)).toEqual(imagen);
  });

  it('reemplazar la imagen agrega otra versión y conserva la anterior con su archivo', async () => {
    const ctx = await armar();
    const primera = await subir(ctx);
    await ctx.confirmar.ejecutar(ctx.plano.id, primera, ACTOR);
    ctx.cambiarHoy('2026-12-10');
    const segunda = await subir(ctx, JPEG, 'image/jpeg');
    const imagen = await ctx.confirmar.ejecutar(ctx.plano.id, segunda, ACTOR);
    expect(imagen).toMatchObject({ version: 2, contentType: 'image/jpeg', vigenteDesde: '2026-12-10' });
    expect((await ctx.repo.versiones(ctx.plano.id)).map((v) => v.storageKey)).toEqual([primera, segunda]);
  });

  it('rechaza una clave que no es de una subida de ese plano', async () => {
    const ctx = await armar();
    const error = await ctx.confirmar.ejecutar(ctx.plano.id, 'insumos/fichas/x.pdf', ACTOR).catch((e) => e);
    expect(error).toBeInstanceOf(ReglaMapaError);
  });

  it('rechaza una imagen que no llegó al almacenamiento', async () => {
    const ctx = await armar();
    const { key } = await ctx.solicitar.ejecutar(ctx.plano.id, { contentType: 'image/png', tamanoBytes: 10 });
    const error = await ctx.confirmar.ejecutar(ctx.plano.id, key, ACTOR).catch((e) => e);
    expect(error).toBeInstanceOf(ReglaMapaError);
    expect(error.message).toContain('no se subió');
  });

  it('valida en el servidor el tamaño real (10 MB) y el formato real del archivo', async () => {
    const ctx = await armar();
    const grande = new Uint8Array(LIMITES_IMAGEN_PLANO.maxBytes + 1);
    grande.set(PNG);
    const claveGrande = await subir(ctx, grande);
    const errorGrande = await ctx.confirmar.ejecutar(ctx.plano.id, claveGrande, ACTOR).catch((e) => e);
    expect(errorGrande).toBeInstanceOf(ReglaMapaError);
    expect(errorGrande.message).toContain('10 MB');

    const claveFalsa = await subir(ctx, new TextEncoder().encode('%PDF-1.7 no es imagen'));
    const errorFalsa = await ctx.confirmar.ejecutar(ctx.plano.id, claveFalsa, ACTOR).catch((e) => e);
    expect(errorFalsa).toBeInstanceOf(ReglaMapaError);
    expect(errorFalsa.message).toContain('PNG o JPEG');

    const jpegComoPng = await subir(ctx, JPEG, 'image/png');
    expect(await ctx.confirmar.ejecutar(ctx.plano.id, jpegComoPng, ACTOR).catch((e) => e)).toBeInstanceOf(ReglaMapaError);
    expect(await ctx.repo.versiones(ctx.plano.id)).toEqual([]);
  });

  it('confirmar la misma subida dos veces es idempotente y devuelve la misma versión', async () => {
    const ctx = await armar();
    const key = await subir(ctx);
    const primera = await ctx.confirmar.ejecutar(ctx.plano.id, key, ACTOR);
    const segunda = await ctx.confirmar.ejecutar(ctx.plano.id, key, ACTOR);
    expect(segunda).toEqual(primera);
    expect(await ctx.repo.versiones(ctx.plano.id)).toHaveLength(1);
  });

  it('responde 404 si el plano no existe', async () => {
    const ctx = await armar();
    await expect(ctx.confirmar.ejecutar('nope', 'x', ACTOR)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('UbicarEstacionEnImagenUseCase', () => {
  it('ubica y mueve una estación sobre la imagen vigente con posición relativa', async () => {
    const ctx = await armar();
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);
    await ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.2, y: 0.3 });
    const imagen = await ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.6, y: 0.4 });
    expect(imagen.ubicaciones).toEqual([{ estacionId: ESTACION, posicion: { x: 0.6, y: 0.4 } }]);
    expect((await ctx.leer.vigente(ctx.plano.id))?.ubicaciones).toEqual(imagen.ubicaciones);
  });

  it('al reemplazar la imagen, la versión anterior conserva sus ubicaciones y la nueva empieza sin ellas', async () => {
    const ctx = await armar();
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);
    await ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.2, y: 0.3 });
    ctx.cambiarHoy('2026-12-10');
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);
    expect((await ctx.leer.vigente(ctx.plano.id))?.ubicaciones).toEqual([]);
    expect((await ctx.leer.paraFecha(ctx.plano.id, '2026-12-05'))?.ubicaciones).toEqual([{ estacionId: ESTACION, posicion: { x: 0.2, y: 0.3 } }]);
  });

  it('responde 409 si el plano no tiene imagen y 404 si la estación no es del plano', async () => {
    const ctx = await armar();
    await expect(ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.5, y: 0.5 })).rejects.toBeInstanceOf(ConflictoMapaError);
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);
    await expect(ctx.ubicar.ejecutar(ctx.plano.id, '55555555-5555-4555-8555-555555555555', { x: 0.5, y: 0.5 })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(ctx.ubicar.ejecutar('nope', ESTACION, { x: 0.5, y: 0.5 })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('LeerImagenPlanoUseCase', () => {
  it('un plano sin imagen se sigue viendo sobre la cuadrícula', async () => {
    const ctx = await armar();
    expect(await ctx.leer.vigente(ctx.plano.id)).toBeNull();
    expect(await ctx.leer.paraFecha(ctx.plano.id, '2026-01-01')).toBeNull();
  });

  it('cada visita se ve con la imagen vigente ese día', async () => {
    const ctx = await armar();
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);
    ctx.cambiarHoy('2026-12-10');
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);
    expect((await ctx.leer.paraFecha(ctx.plano.id, '2026-11-01'))?.version).toBe(1);
    expect((await ctx.leer.paraFecha(ctx.plano.id, '2026-12-09'))?.version).toBe(1);
    expect((await ctx.leer.paraFecha(ctx.plano.id, '2026-12-10'))?.version).toBe(2);
  });

  it('una visita anterior muestra las estaciones ubicadas después en la imagen nueva, marcadas como heredadas', async () => {
    const ctx = await armar();
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);
    ctx.cambiarHoy('2026-12-10');
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);
    await ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.4, y: 0.6 });

    const anterior = await ctx.leer.paraFecha(ctx.plano.id, '2026-11-01');
    expect(anterior?.version).toBe(1);
    expect(anterior?.ubicaciones).toEqual([{ estacionId: ESTACION, posicion: { x: 0.4, y: 0.6 }, posicionHeredada: true }]);
    // La versión 1 sigue sin ubicaciones guardadas: la herencia se calcula al leer.
    expect(await ctx.repo.ubicaciones(ctx.plano.id, 1)).toEqual([]);
    expect((await ctx.leer.paraFecha(ctx.plano.id, '2026-12-10'))?.ubicaciones).toEqual([{ estacionId: ESTACION, posicion: { x: 0.4, y: 0.6 } }]);
  });

  it('si ninguna versión posterior ubicó la estación, la visita toma su lugar en la anterior más cercana', async () => {
    const ctx = await armar();
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);
    await ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.2, y: 0.3 });
    ctx.cambiarHoy('2026-12-10');
    await ctx.confirmar.ejecutar(ctx.plano.id, await subir(ctx), ACTOR);

    expect((await ctx.leer.paraFecha(ctx.plano.id, '2026-12-11'))?.ubicaciones).toEqual([
      { estacionId: ESTACION, posicion: { x: 0.2, y: 0.3 }, posicionHeredada: true },
    ]);
    // Para ubicar estaciones se usa la versión vigente tal como está guardada.
    expect((await ctx.leer.vigente(ctx.plano.id))?.ubicaciones).toEqual([]);
  });
});

describe('Permisos de Técnico en imagen y ubicación del plano', () => {
  const titular = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', cargo: 'TECNICO_OPERADOR' } as const;
  const otroTecnico = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', cargo: 'TECNICO_OPERADOR' } as const;
  const supervisor = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', cargo: 'SUPERVISOR' } as const;

  it('el Técnico titular de una visita activa puede pedir subida, confirmar y ubicar estaciones; otro Técnico o visita en revisión recibe 403', async () => {
    const ctx = await armar();
    ctx.mapa.sembrarVisita({ id: 'v1', proyectoId: PROYECTO, fecha: '2026-12-01', hora: '08:00', estadoCampo: 'EN_CURSO', tecnicoTitularId: titular.id });

    // Otro técnico recibe 403 en las 3 operaciones.
    await expect(ctx.solicitar.ejecutar(ctx.plano.id, { contentType: 'image/png', tamanoBytes: PNG.length }, otroTecnico)).rejects.toBeInstanceOf(PermisoMapaError);
    await expect(ctx.confirmar.ejecutar(ctx.plano.id, 'x', otroTecnico.id, otroTecnico)).rejects.toBeInstanceOf(PermisoMapaError);
    await expect(ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.5, y: 0.5 }, otroTecnico)).rejects.toBeInstanceOf(PermisoMapaError);

    // El técnico titular puede ejecutar las 3 operaciones.
    const { key } = await ctx.solicitar.ejecutar(ctx.plano.id, { contentType: 'image/png', tamanoBytes: PNG.length }, titular);
    ctx.almacen.guardar(key, PNG);
    const imagen = await ctx.confirmar.ejecutar(ctx.plano.id, key, titular.id, titular);
    expect(imagen.version).toBe(1);
    const ubicada = await ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.4, y: 0.6 }, titular);
    expect(ubicada.ubicaciones).toEqual([{ estacionId: ESTACION, posicion: { x: 0.4, y: 0.6 } }]);

    // Si su visita pasa a EN_REVISION -> 403 en las 3 operaciones.
    ctx.mapa.cambiarEstadoVisita('v1', 'EN_REVISION');
    await expect(ctx.solicitar.ejecutar(ctx.plano.id, { contentType: 'image/png', tamanoBytes: PNG.length }, titular)).rejects.toBeInstanceOf(PermisoMapaError);
    await expect(ctx.confirmar.ejecutar(ctx.plano.id, key, titular.id, titular)).rejects.toBeInstanceOf(PermisoMapaError);
    await expect(ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.7, y: 0.8 }, titular)).rejects.toBeInstanceOf(PermisoMapaError);

    // Con un servicio activo en la sede (visita al vuelo) cualquier técnico puede pedir subida.
    ctx.mapa.sembrarServicioActivo(PROYECTO);
    await expect(ctx.solicitar.ejecutar(ctx.plano.id, { contentType: 'image/png', tamanoBytes: PNG.length }, otroTecnico)).resolves.toBeDefined();

    // Supervisor sigue pudiendo sin ser titular.
    const movida = await ctx.ubicar.ejecutar(ctx.plano.id, ESTACION, { x: 0.7, y: 0.8 }, supervisor);
    expect(movida.ubicaciones).toEqual([{ estacionId: ESTACION, posicion: { x: 0.7, y: 0.8 } }]);
  });
});
