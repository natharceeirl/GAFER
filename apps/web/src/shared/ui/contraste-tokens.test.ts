import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = join(__dirname, '../..');
const hojas = readdirSync(RAIZ, { recursive: true, encoding: 'utf8' }).filter((ruta) => ruta.endsWith('.css'));
const leer = (ruta: string) => readFileSync(join(RAIZ, ruta), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * `--gf-verde-ink` y similares son el texto que va ENCIMA de `--gf-verde`: claro en el tema claro y oscuro en el
 * oscuro. Sobre un panel no se lee en ninguno de los dos; ahí corresponde el propio `--gf-verde`.
 */
describe('colores de texto de los estados', () => {
  it('el texto «-ink» de un color solo se usa sobre el fondo de ese color', () => {
    const faltas = hojas.flatMap((ruta) =>
      [...leer(ruta).matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selector, cuerpo]) => {
        const color = /(?:^|[;\s])color:\s*var\(--gf-([a-z-]+)-ink\)/.exec(cuerpo)?.[1];
        const sobreSuFondo = color && new RegExp(`background(-color)?:[^;]*var\\(--gf-${color}\\)`).test(cuerpo);
        return color && !sobreSuFondo ? [`${ruta}: ${selector.trim().replace(/\s+/g, ' ')}`] : [];
      }),
    );
    expect(faltas).toEqual([]);
  });

  it('las variables de color que se usan existen', () => {
    const todo = hojas.map(leer).join('\n');
    const definidas = new Set([...todo.matchAll(/(--gf-[a-z-]+):/g)].map((m) => m[1]));
    const usadas = new Set([...todo.matchAll(/var\((--gf-[a-z-]+)/g)].map((m) => m[1]));
    expect([...usadas].filter((v) => !definidas.has(v))).toEqual([]);
  });

  it('cada identificador (#id) de las hojas de estilo existe en alguna pantalla: al renombrarlo, la regla quedaría sin efecto', () => {
    const pantallas = readdirSync(RAIZ, { recursive: true, encoding: 'utf8' })
      .filter((ruta) => ruta.endsWith('.tsx') && !ruta.endsWith('.test.tsx'))
      .map((ruta) => readFileSync(join(RAIZ, ruta), 'utf8'))
      .join('\n');
    const huerfanos = hojas.flatMap((ruta) =>
      [...leer(ruta).matchAll(/([^{}]+)\{/g)]
        .flatMap(([, selector]) => [...selector.matchAll(/#([a-zA-Z][\w-]*)/g)].map((m) => m[1]))
        .filter((id) => !pantallas.includes(`"${id}"`) && !pantallas.includes(`'${id}'`))
        .map((id) => `${ruta}: #${id}`),
    );
    expect(huerfanos).toEqual([]);
  });
});
