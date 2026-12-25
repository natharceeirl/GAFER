import { LIMITES_IMAGEN_PLANO, type ReporteRoedores } from '@gafer/contracts';
import type { LecturaAnexo, LectorAnexosPort } from './ports/pdf.ports';
import { imagenesAnterioresDelReporteRoedores, imagenesDelReporteRoedores } from './imagenes-reporte-roedores';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);

const resumen = { estaciones: 0, circulos: 0, cuadrados: 0, icono: {}, aura: {}, desde: '2026-03-01', hasta: '2026-03-01' };
const plano = (planoId: string, storageKey: string | null) => ({
  planoId,
  nombre: planoId,
  puntos: [],
  cerrado: false,
  estaciones: [],
  resumen,
  irradiacion: [],
  imagen: storageKey
    ? { version: 1, storageKey, contentType: 'image/png' as const, vigenteDesde: '2026-03-01', ubicaciones: [] }
    : null,
});

function reporte(planos: ReturnType<typeof plano>[]): ReporteRoedores {
  return {
    version: 1,
    proyectoId: 'p1',
    visitaId: 'v1',
    fechaVisita: '2026-03-01',
    periodo: { desde: '2026-03-01', hasta: '2026-03-01' },
    planos,
    planosSinRegistro: [],
  };
}

class LectorFalso implements LectorAnexosPort {
  readonly pedidos: Array<{ clave: string; maxBytes: number }> = [];
  constructor(private readonly archivos: Record<string, LecturaAnexo | Error>) {}
  async leer(clave: string, maxBytes: number): Promise<LecturaAnexo> {
    this.pedidos.push({ clave, maxBytes });
    const archivo = this.archivos[clave] ?? { estado: 'NO_EXISTE' };
    if (archivo instanceof Error) throw archivo;
    return archivo;
  }
}

describe('imagenesDelReporteRoedores (GAF-63 / GAF-101)', () => {
  it('lee de cada plano con imagen congelada sus bytes, con el tope de 10 MB de la imagen del plano', async () => {
    const lector = new LectorFalso({ 'k/png': { estado: 'LEIDO', contenido: PNG }, 'k/jpg': { estado: 'LEIDO', contenido: JPEG } });
    const avisos: string[] = [];
    const imagenes = await imagenesDelReporteRoedores(
      reporte([plano('a', 'k/png'), plano('b', null), plano('c', 'k/jpg')]),
      lector,
      (m) => avisos.push(m),
    );
    expect(imagenes).toEqual({ a: PNG, c: JPEG });
    expect(lector.pedidos).toEqual([
      { clave: 'k/png', maxBytes: LIMITES_IMAGEN_PLANO.maxBytes },
      { clave: 'k/jpg', maxBytes: LIMITES_IMAGEN_PLANO.maxBytes },
    ]);
    expect(avisos).toEqual([]);
  });

  it('omite (y avisa) la imagen que no existe, que supera el tope o que no es PNG/JPEG: ese plano va sobre la cuadrícula', async () => {
    const lector = new LectorFalso({
      'k/grande': { estado: 'EXCEDE_LIMITE' },
      'k/rota': { estado: 'LEIDO', contenido: Buffer.from('no es una imagen') },
    });
    const avisos: string[] = [];
    const imagenes = await imagenesDelReporteRoedores(
      reporte([plano('a', 'k/falta'), plano('b', 'k/grande'), plano('c', 'k/rota')]),
      lector,
      (m) => avisos.push(m),
    );
    expect(imagenes).toEqual({});
    expect(avisos).toHaveLength(3);
    expect(avisos[0]).toContain('k/falta');
  });

  it('un error pasajero del almacenamiento se propaga: la cola reintenta en vez de emitir un PDF inmutable sin la imagen', async () => {
    const lector = new LectorFalso({ 'k/png': new Error('timeout') });
    await expect(imagenesDelReporteRoedores(reporte([plano('a', 'k/png')]), lector, () => undefined)).rejects.toThrow('timeout');
  });

  it('un reporte sin imágenes (o congelado antes de GAF-101) no lee nada', async () => {
    const lector = new LectorFalso({});
    const sinCampo = reporte([plano('a', null)]);
    delete (sinCampo.planos[0] as { imagen?: unknown }).imagen;
    expect(await imagenesDelReporteRoedores(sinCampo, lector, () => undefined)).toEqual({});
    expect(lector.pedidos).toEqual([]);
  });
});

describe('imagenesAnterioresDelReporteRoedores (§10.2 mapa comparativo)', () => {
  const conAnterior = (p: ReturnType<typeof plano>, storageKey: string | null) => ({
    ...p,
    anterior: {
      visitaId: 'v0',
      fecha: '2026-02-01',
      estaciones: [],
      irradiacion: [],
      imagen: storageKey ? { version: 1, storageKey, contentType: 'image/png' as const, vigenteDesde: '2026-01-01', ubicaciones: [] } : null,
    },
  });

  it('lee la imagen de la visita anterior de cada plano; si es la misma que la actual reutiliza sus bytes', async () => {
    const lector = new LectorFalso({ 'k/vieja': { estado: 'LEIDO', contenido: JPEG } });
    const datos = reporte([conAnterior(plano('a', 'k/png'), 'k/png'), conAnterior(plano('b', 'k/png2'), 'k/vieja'), conAnterior(plano('c', null), null)]);
    const imagenes = await imagenesAnterioresDelReporteRoedores(datos, lector, () => undefined, { a: PNG });
    expect(imagenes).toEqual({ a: PNG, b: JPEG });
    expect(lector.pedidos.map((p) => p.clave)).toEqual(['k/vieja']);
  });

  it('un reporte sin plano anterior (o congelado antes) no lee nada', async () => {
    const lector = new LectorFalso({});
    expect(await imagenesAnterioresDelReporteRoedores(reporte([plano('a', 'k/png')]), lector, () => undefined, {})).toEqual({});
    expect(lector.pedidos).toEqual([]);
  });
});
