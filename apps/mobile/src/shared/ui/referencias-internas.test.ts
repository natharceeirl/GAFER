import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** Secciones de la especificación y decisiones internas: no le dicen nada a quien usa el sistema (H-012). */
const REFERENCIA_INTERNA = /§|decisi[oó]n C\d/i;
/** Una sola palabra para cada cosa: «contraseña» (no «clave») y «sede» (no «proyecto»). Solo cuentan los textos, no los códigos. */
const TERMINO_REEMPLAZADO = /(?<![\p{L}\d_-])(claves?|proyectos?)(?![\p{L}\d_-])/iu;
/** Columnas de la base del teléfono y nombres del almacenamiento seguro: no son contraseñas ni sedes. */
const OTRO_SENTIDO = /^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE)\b|clave de SecureStore/;
/** Un texto lleva espacios o empieza con mayúscula; `clave` o `/proyectos/` a secas son identificadores. */
const esLegible = (texto: string) => /\s/.test(texto.trim()) || /^\s*[«¿¡]?\p{Lu}/u.test(texto);
const conTerminoReemplazado = (texto: string) => esLegible(texto) && TERMINO_REEMPLAZADO.test(texto) && !OTRO_SENTIDO.test(texto);
const IGNORADAS = new Set(['test-utils']);

/** Archivos de código de la interfaz (sin pruebas ni datos de prueba). */
function archivos(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) return IGNORADAS.has(e.name) ? [] : archivos(ruta);
    return /\.tsx?$/.test(e.name) && !/\.(test|spec|d)\./.test(e.name) ? [ruta] : [];
  });
}

/** Textos del código (cadenas, plantillas y JSX) que cumplen la condición; los comentarios no cuentan. */
function textosQue(cumple: (texto: string) => boolean, ruta: string, codigo: string): string[] {
  const fuente = ts.createSourceFile(ruta, codigo, ts.ScriptTarget.Latest, true, ruta.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const halladas: string[] = [];
  const visitar = (nodo: ts.Node): void => {
    const esTexto =
      ts.isStringLiteralLike(nodo) || ts.isJsxText(nodo) || ts.isTemplateHead(nodo) || ts.isTemplateMiddle(nodo) || ts.isTemplateTail(nodo);
    if (esTexto && cumple(nodo.text)) {
      halladas.push(`${ruta}:${fuente.getLineAndCharacterOfPosition(nodo.getStart()).line + 1} ${nodo.text.trim()}`);
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuente);
  return halladas;
}

const referenciasInternas = (ruta: string, codigo: string) => textosQue((texto) => REFERENCIA_INTERNA.test(texto), ruta, codigo);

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
    const rutas = archivos(join(__dirname, '../..'));
    expect(rutas.length).toBeGreaterThan(50);
    expect(rutas.flatMap((ruta) => referenciasInternas(ruta, readFileSync(ruta, 'utf8')))).toEqual([]);
  });
});

describe('Los textos usan «contraseña» y «sede»', () => {
  it('reconoce los términos reemplazados y no los identificadores ni las otras acepciones', () => {
    const codigo = `
      const a = 'Usuario o clave incorrectos';
      const b = <p>Proyectos activos</p>;
      const c = \`La clave de \${a}\`;
      const d = ['clave', '/proyectos/', 'proyectoId', 'Contraseña de la sede', 'SELECT x FROM sedes_cache WHERE clave = ?;'];`;
    expect(textosQue(conTerminoReemplazado, 'x.tsx', codigo)).toHaveLength(3);
  });

  it('ningún texto de la app usa los términos reemplazados', () => {
    const rutas = archivos(join(__dirname, '../..')).filter((ruta) => !ruta.endsWith('sqlite/migrations.ts'));
    expect(rutas.flatMap((ruta) => textosQue(conTerminoReemplazado, ruta, readFileSync(ruta, 'utf8')))).toEqual([]);
  });
});
