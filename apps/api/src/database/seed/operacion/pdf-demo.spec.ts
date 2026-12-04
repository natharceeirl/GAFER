import { crearPdfSimple, escaparTextoPdf } from './pdf-demo';

describe('pdf-demo (anexos PDF ficticios)', () => {
  it('escapa paréntesis y barras, y reemplaza lo que no es Latin-1', () => {
    expect(escaparTextoPdf('Dosis (máx.) a\\b')).toBe('Dosis \\(máx.\\) a\\\\b');
    expect(escaparTextoPdf('Fórmula ✓')).toBe('Fórmula ?');
  });

  it('arma un PDF con cabecera, fin y una tabla xref cuyos desplazamientos apuntan a cada objeto', () => {
    const pdf = crearPdfSimple('FICHA TÉCNICA - Producto (demo)', ['Línea 1', 'Línea 2']);
    const texto = pdf.toString('latin1');

    expect(texto.startsWith('%PDF-1.4')).toBe(true);
    expect(texto.trimEnd().endsWith('%%EOF')).toBe(true);

    const inicioXref = Number(/startxref\n(\d+)/.exec(texto)![1]);
    expect(texto.slice(inicioXref, inicioXref + 4)).toBe('xref');
    const entradas = [...texto.slice(inicioXref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(entradas).toHaveLength(5);
    entradas.forEach((desplazamiento, i) => expect(texto.slice(desplazamiento, desplazamiento + 8)).toBe(`${i + 1} 0 obj\n`));
  });

  it('el largo declarado del contenido coincide con los bytes del stream', () => {
    const texto = crearPdfSimple('Título', ['Producto: Demo']).toString('latin1');
    const m = /<< \/Length (\d+) >>\nstream\n/.exec(texto)!;
    const inicio = m.index + m[0].length;
    const fin = texto.indexOf('\nendstream', inicio);
    expect(fin - inicio).toBe(Number(m[1]));
    expect(texto).toContain('(Título) Tj');
  });
});
