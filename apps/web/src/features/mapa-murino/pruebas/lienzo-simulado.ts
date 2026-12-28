import { vi } from 'vitest';

/** Lo que un <canvas> recibió del contexto 2D simulado: la última imagen volcada y las imágenes dibujadas encima. */
export interface RegistroLienzo {
  imagen: { width: number; height: number; data: Uint8ClampedArray } | null;
  dibujadas: Array<{ fuente: HTMLCanvasElement; x: number; y: number; ancho: number; alto: number }>;
  recortes: number;
}

/**
 * jsdom no dibuja en <canvas>: este doble del contexto 2D registra `putImageData` y `drawImage` por lienzo (el resto
 * de las operaciones no hace nada), para comprobar qué pintó el mapa de calor.
 */
export function simularLienzo2D() {
  const registros = new Map<HTMLCanvasElement, RegistroLienzo>();
  const registroDe = (lienzo: HTMLCanvasElement) => {
    let r = registros.get(lienzo);
    if (!r) {
      r = { imagen: null, dibujadas: [], recortes: 0 };
      registros.set(lienzo, r);
    }
    return r;
  };
  const espia = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const registro = registroDe(this);
    const ctx = new Proxy(
      {
        createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
        putImageData: (imagen: RegistroLienzo['imagen']) => {
          registro.imagen = imagen;
        },
        drawImage: (fuente: HTMLCanvasElement, x: number, y: number, ancho: number, alto: number) => {
          registro.dibujadas.push({ fuente, x, y, ancho, alto });
        },
        clip: () => {
          registro.recortes++;
        },
        measureText: () => ({ width: 0 }),
      } as Record<string | symbol, unknown>,
      { get: (destino, clave) => (clave in destino ? destino[clave] : () => undefined), set: () => true },
    );
    return ctx as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext']);
  return { registros, registroDe, restaurar: () => espia.mockRestore() };
}

/** Opacidad (0..255) de la imagen volcada en `lienzo` en una posición relativa (0 a 1). */
export function alfaEn(registro: RegistroLienzo | undefined, x: number, y: number): number {
  const imagen = registro?.imagen;
  if (!imagen) return 0;
  const col = Math.min(imagen.width - 1, Math.floor(x * imagen.width));
  const fila = Math.min(imagen.height - 1, Math.floor(y * imagen.height));
  return imagen.data[(fila * imagen.width + col) * 4 + 3];
}
