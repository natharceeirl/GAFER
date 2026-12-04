/**
 * Doble de `@shopify/react-native-skia` para Vitest (Node): el módulo real necesita JSI. Los componentes se
 * comportan como elementos del harness (`{ type, props }`) y `createPicture` ejecuta el dibujo contra un lienzo que
 * registra las operaciones (`operaciones`), para poder comprobar qué se dibujó.
 */
const host = (name: string) => (props: Record<string, unknown>) => ({ type: name, props });

export const Canvas = host('SkiaCanvas');
export const Group = host('SkiaGroup');
export const Circle = host('SkiaCircle');
export const Rect = host('SkiaRect');
export const Picture = host('SkiaPicture');
export const Image = host('SkiaImage');

export const useImage = (uri: string | null | undefined) =>
  uri ? { width: () => 1000, height: () => 500 } : null;

export const PaintStyle = { Fill: 0, Stroke: 1 };

const crearPaint = () => {
  const p: Record<string, unknown> = {};
  for (const m of ['setStyle', 'setAntiAlias', 'setStrokeWidth']) p[m] = () => undefined;
  p.setColor = (c: unknown) => {
    p.color = c;
  };
  p.setStyle = (e: unknown) => {
    p.estilo = e;
  };
  return p;
};

const crearPath = () => {
  const vertices: Array<[number, number]> = [];
  return {
    vertices,
    moveTo: (x: number, y: number) => vertices.push([x, y]),
    lineTo: (x: number, y: number) => vertices.push([x, y]),
    close: () => undefined,
  };
};

/** Doble del PathBuilder de Skia 2.6: encadenable, y `detach()` entrega el trazo con sus vértices. */
const crearPathBuilder = () => {
  const vertices: Array<[number, number]> = [];
  let cerrado = false;
  const b = {
    moveTo: (x: number, y: number) => (vertices.push([x, y]), b),
    lineTo: (x: number, y: number) => (vertices.push([x, y]), b),
    close: () => ((cerrado = true), b),
    detach: () => ({ vertices, cerrado }),
    build: () => ({ vertices, cerrado }),
  };
  return b;
};

export const Skia = {
  Paint: crearPaint,
  Color: (c: string) => c,
  Path: { Make: crearPath },
  PathBuilder: { Make: crearPathBuilder },
  XYWHRect: (x: number, y: number, width: number, height: number) => ({ x, y, width, height }),
};

export const matchFont = () => ({ measureText: (t: string) => ({ width: t.length * 8 }) });

export interface OperacionDibujo {
  tipo: 'circulo' | 'rect' | 'texto' | 'ruta';
  args: unknown[];
  /** Color de la pintura con que se dibujó (el último argumento de cada operación). */
  color?: string;
  /** Relleno (0) o contorno (1). */
  estilo?: number;
}

export const createPicture = (dibujar: (canvas: unknown) => void) => {
  const operaciones: OperacionDibujo[] = [];
  const registrar = (tipo: OperacionDibujo['tipo'], args: unknown[], pintura: unknown) => {
    const p = pintura as { color?: string; estilo?: number } | undefined;
    operaciones.push({ tipo, args, color: p?.color, estilo: p?.estilo });
  };
  dibujar({
    drawCircle: (...args: unknown[]) => registrar('circulo', args, args[3]),
    drawRect: (...args: unknown[]) => registrar('rect', args, args[1]),
    drawText: (...args: unknown[]) => registrar('texto', args, args[3]),
    drawPath: (...args: unknown[]) => registrar('ruta', args, args[1]),
  });
  return { operaciones };
};
