// Solo para pruebas: tsconfig.build.json excluye src/testing, así que no llega a dist ni a la imagen Docker.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');

/** Caja de una imagen pintada en una hoja, en puntos y medida desde la esquina superior izquierda. */
export interface ImagenEnHoja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

type Matriz = [number, number, number, number, number, number];

function multiplicar(m: Matriz, n: Matriz): Matriz {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

/**
 * Imágenes (XObject) realmente pintadas en cada hoja, con su posición: sigue la matriz de transformación (q / Q / cm)
 * de la lista de operadores de pdf.js y proyecta el cuadrado unidad de cada `Do`.
 */
export async function imagenesPorHoja(buffer: Buffer): Promise<ImagenEnHoja[][]> {
  const documento = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  const hojas: ImagenEnHoja[][] = [];
  for (let n = 1; n <= documento.numPages; n++) {
    const pagina = await documento.getPage(n);
    const altoHoja = (pagina.view as number[])[3];
    const { fnArray, argsArray } = await pagina.getOperatorList();
    const pila: Matriz[] = [];
    let ctm: Matriz = [1, 0, 0, 1, 0, 0];
    const imagenes: ImagenEnHoja[] = [];
    fnArray.forEach((fn: number, i: number) => {
      if (fn === pdfjs.OPS.save) pila.push(ctm);
      else if (fn === pdfjs.OPS.restore) ctm = pila.pop() ?? [1, 0, 0, 1, 0, 0];
      else if (fn === pdfjs.OPS.transform) ctm = multiplicar(argsArray[i] as Matriz, ctm);
      else if (fn === pdfjs.OPS.paintImageXObject) {
        const esquinas = [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ].map(([u, v]) => [u * ctm[0] + v * ctm[2] + ctm[4], u * ctm[1] + v * ctm[3] + ctm[5]]);
        const xs = esquinas.map((p) => p[0]);
        const ys = esquinas.map((p) => p[1]);
        imagenes.push({
          x: Math.min(...xs),
          y: altoHoja - Math.max(...ys),
          ancho: Math.max(...xs) - Math.min(...xs),
          alto: Math.max(...ys) - Math.min(...ys),
        });
      }
    });
    hojas.push(imagenes);
  }
  return hojas;
}
