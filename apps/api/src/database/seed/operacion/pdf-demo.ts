/**
 * pdf-demo.ts
 * PDF mínimo de una página (texto en Helvetica) para los anexos FICTICIOS de los insumos de la demo: ficha técnica,
 * hoja MSDS y resolución. Se arma a mano con su tabla de referencias cruzadas para que cualquier lector de PDF
 * (y el worker al unir anexos) lo abra sin quejas.
 */

/** Escapa un texto para un literal de cadena PDF. Los caracteres fuera de Latin-1 se reemplazan por '?'. */
export function escaparTextoPdf(texto: string): string {
  return [...texto]
    .map((c) => (c.charCodeAt(0) > 255 ? '?' : c))
    .join('')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function crearPdfSimple(titulo: string, lineas: readonly string[]): Buffer {
  const comandos = [
    'BT',
    '/F1 18 Tf',
    '56 780 Td',
    `(${escaparTextoPdf(titulo)}) Tj`,
    '/F1 11 Tf',
    '0 -30 Td',
    ...lineas.flatMap((l) => [`(${escaparTextoPdf(l)}) Tj`, '0 -16 Td']),
    'ET',
    '0.6 0.6 0.6 RG 56 60 m 539 60 l S',
    'BT /F1 8 Tf 56 46 Td (Documento de EJEMPLO generado para la demo; no es un documento real.) Tj ET',
  ].join('\n');
  const contenido = Buffer.from(comandos, 'latin1');

  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];

  const partes: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const desplazamientos: number[] = [];
  let largo = partes[0].length;
  const agregar = (b: Buffer) => {
    partes.push(b);
    largo += b.length;
  };

  objetos.forEach((cuerpo, i) => {
    desplazamientos.push(largo);
    agregar(Buffer.from(`${i + 1} 0 obj\n${cuerpo}\nendobj\n`, 'latin1'));
  });
  desplazamientos.push(largo);
  agregar(Buffer.concat([Buffer.from(`5 0 obj\n<< /Length ${contenido.length} >>\nstream\n`, 'latin1'), contenido, Buffer.from('\nendstream\nendobj\n', 'latin1')]));

  const inicioXref = largo;
  const xref = [
    'xref',
    `0 ${desplazamientos.length + 1}`,
    '0000000000 65535 f ',
    ...desplazamientos.map((d) => `${String(d).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${desplazamientos.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(inicioXref),
    '%%EOF',
    '',
  ].join('\n');
  agregar(Buffer.from(xref, 'latin1'));
  return Buffer.concat(partes);
}
