import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { iniciarLatido, latidoVigente, latir } from './latido';

describe('Latido del worker (healthcheck de Docker sin servidor HTTP)', () => {
  let dir: string;
  let archivo: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gafer-latido-'));
    archivo = path.join(dir, 'latido');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('latir escribe el archivo solo si el worker está sano', async () => {
    expect(await latir(async () => false, archivo)).toBe(false);
    expect(fs.existsSync(archivo)).toBe(false);

    expect(await latir(async () => true, archivo)).toBe(true);
    expect(fs.existsSync(archivo)).toBe(true);
  });

  it('una comprobación que falla cuenta como no sano y no escribe', async () => {
    expect(
      await latir(async () => {
        throw new Error('Redis caído');
      }, archivo),
    ).toBe(false);
    expect(fs.existsSync(archivo)).toBe(false);
  });

  it('el latido es vigente si es más reciente que la edad máxima', async () => {
    await latir(async () => true, archivo);
    const ahora = fs.statSync(archivo).mtimeMs;
    expect(latidoVigente(archivo, 60_000, ahora + 59_000)).toBe(true);
    expect(latidoVigente(archivo, 60_000, ahora + 61_000)).toBe(false);
  });

  it('sin archivo de latido el worker no está sano', () => {
    expect(latidoVigente(archivo, 60_000)).toBe(false);
  });

  it('iniciarLatido late enseguida y luego en cada intervalo hasta detenerlo', async () => {
    jest.useFakeTimers();
    try {
      const comprobar = jest.fn(async () => true);
      const detener = iniciarLatido(comprobar, { archivo, intervaloMs: 1_000 });
      expect(comprobar).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(2_000);
      expect(comprobar).toHaveBeenCalledTimes(3);
      detener();
      jest.advanceTimersByTime(5_000);
      expect(comprobar).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });
});
