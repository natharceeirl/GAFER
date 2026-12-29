import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** Vitest sustituye los `.css` importados por módulos vacíos: se lee el archivo tal cual. */
function leerCss(archivo: string): string {
  return readFileSync(fileURLToPath(new URL(archivo, import.meta.url)), 'utf8');
}

function reglaDe(selector: string, css: string): string {
  const coincidencia = new RegExp(`(?:^|\\n)${selector}\\s*\\{([^}]*)\\}`).exec(css);
  return coincidencia?.[1] ?? '';
}

describe('estilos globales', () => {
  it('el body existe en tokens.css', () => {
    expect(reglaDe('body', leerCss('./tokens.css'))).toContain('background');
  });

  it('el body no conserva el margen por defecto del navegador: sumaría altura al shell y generaría un segundo scroll', () => {
    expect(reglaDe('body', leerCss('./tokens.css'))).toMatch(/margin:\s*0\b/);
  });

  it('el botón de cerrar sesión usa el rojo del sistema de diseño en texto y borde, y se rellena al pasar el cursor', () => {
    const css = leerCss('../../app/app-shell.css');
    const base = reglaDe('\\.app-shell__salir', css);
    const hover = reglaDe('\\.app-shell__salir:hover', css);

    expect(base).toMatch(/(^|\s)color:\s*var\(--gf-rojo\)/);
    expect(base).toMatch(/border:[^;]*var\(--gf-rojo\)/);
    expect(hover).toMatch(/background:\s*var\(--gf-rojo\)/);
    expect(hover).toMatch(/color:\s*var\(--gf-rojo-ink\)/);
  });

  it('la barra plegada reserva una columna de 60 px sin ocultar las opciones', () => {
    const css = leerCss('../../app/app-shell.css');

    expect(reglaDe('\\.app-shell__opciones', css)).toMatch(/display:\s*flex/);
    expect(reglaDe('\\.app-shell--barra-oculta \\.app-shell__rail', css)).toMatch(/flex-basis:\s*60px/);
  });

  it('un panel plegable no crea un contenedor de desplazamiento: el encabezado de su tabla caería sobre las filas', () => {
    const hoja = reglaDe('\\.fold-panel__leaf', leerCss('./molecules/fold-panel.css'));
    expect(hoja).toMatch(/overflow:\s*clip/);
    expect(hoja).not.toMatch(/overflow(-[xy])?:\s*(hidden|auto|scroll)/);
  });

  it('en pantallas angostas la franja de la página no queda fija y lo fijo se mide desde la barra del menú', () => {
    expect(leerCss('../../app/app-shell.css')).toMatch(/max-width: 720px[\s\S]*--gf-alto-barra:\s*56px/);
    expect(leerCss('./molecules/ticket-header.css')).toMatch(/max-width: 720px[\s\S]*position:\s*static/);
  });

  it('las tablas no tienen alto máximo ni scroll vertical propio: solo se desplaza la página', () => {
    const css = leerCss('./molecules/data-table.css');

    expect(reglaDe('\\.dt-scroll', css)).not.toMatch(/max-height|overflow/);
    expect(reglaDe('\\.dt-scroll--horizontal', css)).toMatch(/overflow-x:\s*auto/);
    expect(reglaDe('\\.dt-scroll--horizontal', css)).toMatch(/--gf-alto-cabecera:\s*0px/);
    expect(reglaDe('\\.dt__tabla thead th', css)).toMatch(/position:\s*sticky/);
    // Un contenedor con overflow sería el que se desplaza, y el encabezado fijo taparía la primera fila.
    expect(reglaDe('\\.mant-contenido', leerCss('../../features/mantenimiento/pages/mantenimiento-page.css'))).not.toMatch(/overflow/);
  });
});
