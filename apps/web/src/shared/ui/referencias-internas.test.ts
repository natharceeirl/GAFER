import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** Secciones de la especificación y decisiones internas: no le dicen nada a quien usa el sistema (H-012). */
const REFERENCIA_INTERNA = /§|decisi[oó]n C\d/i;
const IGNORADAS = new Set(['pruebas']);

/** Archivos de código de la interfaz (sin pruebas ni datos de prueba). */
function archivos(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) return IGNORADAS.has(e.name) ? [] : archivos(ruta);
    return /\.tsx?$/.test(e.name) && !/\.(test|spec|d)\./.test(e.name) ? [ruta] : [];
  });
}

/** Textos del código (cadenas, plantillas y JSX) con una referencia interna; los comentarios no cuentan. */
function referenciasInternas(ruta: string, codigo: string): string[] {
  const fuente = ts.createSourceFile(ruta, codigo, ts.ScriptTarget.Latest, true, ruta.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const halladas: string[] = [];
  const visitar = (nodo: ts.Node): void => {
    const esTexto =
      ts.isStringLiteralLike(nodo) || ts.isJsxText(nodo) || ts.isTemplateHead(nodo) || ts.isTemplateMiddle(nodo) || ts.isTemplateTail(nodo);
    // `describe` de los contratos documenta la API: no se muestra.
    if (ts.isCallExpression(nodo) && ts.isPropertyAccessExpression(nodo.expression) && nodo.expression.name.text === 'describe') {
      visitar(nodo.expression.expression);
      return;
    }
    if (esTexto && REFERENCIA_INTERNA.test(nodo.text)) {
      halladas.push(`${ruta}:${fuente.getLineAndCharacterOfPosition(nodo.getStart()).line + 1} ${nodo.text.trim()}`);
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuente);
  return halladas;
}

describe('Los textos de la interfaz no muestran referencias internas (H-012)', () => {
  it('reconoce una referencia en cadenas, plantillas y JSX, y no en comentarios', () => {
    const codigo = `
      // comentario §1
      /** decisión C2 */
      const a = 'ALTA · §7.1';
      const b = \`\${a} · §7.2\`;
      const c = <p>{/* §3 */}se anexa (decisión C14)</p>;`;
    expect(referenciasInternas('x.tsx', codigo)).toHaveLength(3);
  });

  it('ningún texto de la aplicación las tiene', () => {
    // Los contratos llevan los mensajes de validación que la web y la app muestran.
    const rutas = [...archivos(join(__dirname, '../..')), ...archivos(join(__dirname, '../../../../../packages/contracts/src'))];
    expect(rutas.length).toBeGreaterThan(50);
    expect(rutas.flatMap((ruta) => referenciasInternas(ruta, readFileSync(ruta, 'utf8')))).toEqual([]);
  });
});
