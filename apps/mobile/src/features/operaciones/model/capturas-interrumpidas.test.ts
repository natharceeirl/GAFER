import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { CapturasInterrumpidas, type ArchivoCamara, type CarpetaCamaraPort, type ContextoCaptura } from './capturas-interrumpidas';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3, 0xff, 0xd9]);
const TOMADA = Date.parse('2026-12-29T14:46:00.000Z');

/** `cache/ImagePicker/`: lo que hay ahí sobrevive cuando Android termina el proceso. */
class CarpetaCamara implements CarpetaCamaraPort {
  archivos = new Map<string, { bytes: Uint8Array; modificadoEn: number }>();
  poner(nombre: string, bytes = JPEG, modificadoEn = TOMADA) {
    this.archivos.set(nombre, { bytes, modificadoEn });
  }
  async listar(): Promise<ArchivoCamara[]> {
    return [...this.archivos].map(([nombre, a]) => ({ nombre, tamano: a.bytes.length, modificadoEn: a.modificadoEn }));
  }
  async leer(nombre: string) {
    return this.archivos.get(nombre)!.bytes;
  }
  async eliminar(nombre: string) {
    this.archivos.delete(nombre);
  }
}

const ANA: ContextoCaptura = { usuarioId: 'ana', servicioId: 'serv-1', seccion: 'CAMPO' };

describe('CapturasInterrumpidas', () => {
  let fs: MemoryFilesystemAdapter;
  let camara: CarpetaCamara;
  let hoy: Date;
  /** Cada llamada es un proceso nuevo de la app sobre el mismo teléfono. */
  const abrirApp = () => new CapturasInterrumpidas(() => fs, camara, () => hoy);

  beforeEach(() => {
    fs = new MemoryFilesystemAdapter();
    camara = new CarpetaCamara();
    hoy = new Date('2026-12-29T14:45:00.000Z');
  });

  /** La app abre la cámara, Android la cierra y la cámara guarda la foto. */
  async function interrumpir(contexto = ANA, archivo = 'nueva.jpg') {
    await abrirApp().iniciar(contexto);
    camara.poner(archivo);
  }

  it('entrega la foto al mismo servicio, sección y técnico, con la hora en que se tomó', async () => {
    camara.poner('de-antes.jpg', JPEG, TOMADA - 60_000);
    await interrumpir();

    const app = abrirApp();
    expect(await app.rescatar('ana')).toMatchObject([{ ...ANA, capturadaEn: '2026-12-29T14:46:00.000Z' }]);
    const [foto] = await app.pendientes(ANA);
    expect(foto.bytes).toEqual(JPEG);
    expect([...camara.archivos.keys()]).toEqual(['de-antes.jpg']);

    await app.olvidar(foto.captura.id);
    expect(await app.pendientes(ANA)).toEqual([]);
    expect(await fs.listar()).toEqual([]);
  });

  it.each([
    ['otro servicio', { ...ANA, servicioId: 'serv-2' }],
    ['otro técnico en el mismo servicio', { ...ANA, usuarioId: 'luis' }],
    ['otra sección', { ...ANA, seccion: 'DRT' as const }],
  ])('nunca la entrega a %s, y sigue esperando a su dueño', async (_caso, ajeno) => {
    await interrumpir();
    const app = abrirApp();
    expect(await app.pendientes(ajeno)).toEqual([]);
    expect(await app.pendientes(ANA)).toHaveLength(1);
  });

  it('el aviso de otro técnico que ingresa en el teléfono no la incluye', async () => {
    await interrumpir();
    expect(await abrirApp().rescatar('luis')).toEqual([]);
    expect(await abrirApp().rescatar('ana')).toHaveLength(1);
  });

  it('sobrevive a que se limpie la caché después de abrir la app', async () => {
    await interrumpir();
    await abrirApp().rescatar('ana');
    camara.archivos.clear();
    expect(await abrirApp().pendientes(ANA)).toHaveLength(1);
  });

  it('no hay nada que recuperar si la cámara respondió, se canceló o dejó un archivo vacío o ilegible', async () => {
    const app = abrirApp();
    await app.iniciar(ANA);
    camara.poner('exportada.jpg');
    await app.terminar();
    expect(await abrirApp().pendientes(ANA)).toEqual([]);

    await app.iniciar(ANA);
    camara.poner('vacia.jpg', new Uint8Array());
    expect(await abrirApp().pendientes(ANA)).toEqual([]);
    camara.poner('vacia.jpg', new Uint8Array([1, 2, 3, 4, 5]));
    expect(await abrirApp().pendientes(ANA)).toEqual([]);
  });

  it('la foto de un plano o de otra captura posterior no se confunde con la interrumpida', async () => {
    await abrirApp().iniciar(ANA); // Cámara cancelada con la app ya cerrada: no dejó foto.
    const app = abrirApp();
    await app.iniciar(); // Foto del plano.
    camara.poner('plano.jpg');
    expect(await app.pendientes(ANA)).toEqual([]);

    await interrumpir(ANA, 'primera.jpg');
    await abrirApp().iniciar({ ...ANA, servicioId: 'serv-2' });
    camara.poner('segunda.jpg');
    expect(await abrirApp().pendientes(ANA)).toHaveLength(1);
    expect(await abrirApp().pendientes({ ...ANA, servicioId: 'serv-2' })).toHaveLength(1);
  });

  it('con más de un archivo nuevo no se sabe cuál es: no agrega ninguno', async () => {
    await interrumpir();
    camara.poner('otra.jpg');
    expect(await abrirApp().pendientes(ANA)).toEqual([]);
  });

  it('se borra al descartar el borrador y a los 30 días', async () => {
    await interrumpir();
    await abrirApp().descartarDeServicio('serv-1', 'ana');
    expect(await fs.listar()).toEqual([]);
    expect(camara.archivos.size).toBe(0);

    await interrumpir();
    await abrirApp().rescatar('ana');
    hoy = new Date('2027-02-01T00:00:00.000Z');
    expect(await abrirApp().rescatar('ana')).toEqual([]);
    expect(await fs.listar()).toEqual([]);
  });

  it('un fallo del almacenamiento no impide tomar fotos', async () => {
    const roto = new CapturasInterrumpidas(
      () => { throw new Error('disco'); },
      camara,
    );
    await expect(roto.iniciar(ANA)).resolves.toBeUndefined();
    await expect(roto.pendientes(ANA)).resolves.toEqual([]);
    await expect(roto.terminar()).resolves.toBeUndefined();
  });
});
