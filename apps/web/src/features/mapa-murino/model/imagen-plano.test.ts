import { describe, expect, it } from 'vitest';
import { errorDeImagenPlano, posicionRelativa } from './imagen-plano';

const archivo = (tipo: string, bytes: number) => new File([new Uint8Array(bytes)], 'plano', { type: tipo });

describe('errorDeImagenPlano', () => {
  it('acepta PNG y JPEG de hasta 10 MB', () => {
    expect(errorDeImagenPlano(archivo('image/png', 10))).toBeNull();
    expect(errorDeImagenPlano(archivo('image/jpeg', 10 * 1024 * 1024))).toBeNull();
  });

  it('explica por qué rechaza otros formatos, archivos vacíos o de más de 10 MB', () => {
    expect(errorDeImagenPlano(archivo('image/gif', 10))).toBe('La imagen del plano debe ser PNG o JPEG.');
    expect(errorDeImagenPlano(archivo('application/pdf', 10))).toBe('La imagen del plano debe ser PNG o JPEG.');
    expect(errorDeImagenPlano(archivo('image/png', 0))).toBe('El archivo está vacío.');
    expect(errorDeImagenPlano(archivo('image/png', 10 * 1024 * 1024 + 1))).toBe('La imagen del plano no puede superar 10 MB.');
  });
});

describe('posicionRelativa', () => {
  const rect = { left: 100, top: 50, width: 400, height: 200 };

  it('convierte el punto de la pantalla en una posición relativa a la imagen (0 a 1)', () => {
    expect(posicionRelativa(200, 100, rect)).toEqual({ x: 0.25, y: 0.25 });
    expect(posicionRelativa(500, 250, rect)).toEqual({ x: 1, y: 1 });
  });

  it('un punto fuera de la imagen queda en el borde', () => {
    expect(posicionRelativa(0, 400, rect)).toEqual({ x: 0, y: 1 });
  });

  it('redondea a 4 decimales para no guardar ruido del mouse', () => {
    expect(posicionRelativa(100 + 400 / 3, 50, rect)).toEqual({ x: 0.3333, y: 0 });
  });

  it('sin tamaño medido (la imagen aún no carga) no hay posición', () => {
    expect(posicionRelativa(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toBeNull();
  });

  it('un evento sin coordenadas no produce una posición', () => {
    expect(posicionRelativa(Number.NaN, 10, rect)).toBeNull();
  });
});
