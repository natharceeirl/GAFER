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
  for (const m of ['setColor', 'setStyle', 'setAntiAlias', 'setStrokeWidth']) p[m] = () => undefined;
  return p;
};

export const Skia = {
  Paint: crearPaint,
  Color: (c: string) => c,
  XYWHRect: (x: number, y: number, width: number, height: number) => ({ x, y, width, height }),
};

export const matchFont = () => ({ measureText: (t: string) => ({ width: t.length * 8 }) });

export interface OperacionDibujo {
  tipo: 'circulo' | 'rect' | 'texto';
  args: unknown[];
}

export const createPicture = (dibujar: (canvas: unknown) => void) => {
  const operaciones: OperacionDibujo[] = [];
  dibujar({
    drawCircle: (...args: unknown[]) => operaciones.push({ tipo: 'circulo', args }),
    drawRect: (...args: unknown[]) => operaciones.push({ tipo: 'rect', args }),
    drawText: (...args: unknown[]) => operaciones.push({ tipo: 'texto', args }),
  });
  return { operaciones };
};
