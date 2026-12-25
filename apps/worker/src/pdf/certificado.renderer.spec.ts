// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { deflateSync } from 'zlib';
import type { DatosInformePdf } from '@gafer/api';
import type { CertificadoSaneamiento } from '@gafer/contracts';
import { PdfkitCertificadoRenderer } from './certificado.renderer';
import { cargarLogoGafer } from './logo-gafer';
import { imagenesPorHoja, type ImagenEnHoja } from '../testing/imagenes-pdf';

/** PNG RGB de `ancho` x `alto` píxeles, armado a mano para no depender de archivos binarios en el repositorio. */
function png(ancho: number, alto: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const trozo = (tipo: string, datos: Buffer) => {
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length);
    const cuerpo = Buffer.concat([Buffer.from(tipo), datos]);
    const suma = Buffer.alloc(4);
    suma.writeUInt32BE(crc(cuerpo));
    return Buffer.concat([largo, cuerpo, suma]);
  };
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera[8] = 8;
  cabecera[9] = 2;
  // Un trazo diagonal oscuro sobre fondo blanco: una "firma" de prueba.
  const filas = Array.from({ length: alto }, (_, y) =>
    Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: ancho }, (_, x) => (Math.abs(x / ancho - y / alto) < 0.04 ? Buffer.from([20, 40, 90]) : Buffer.from([255, 255, 255]))))]),
  );
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', cabecera),
    trozo('IDAT', deflateSync(Buffer.concat(filas))),
    trozo('IEND', Buffer.alloc(0)),
  ]);
}

function certificado(extra: Partial<CertificadoSaneamiento> = {}): CertificadoSaneamiento {
  return {
    version: 1,
    informeId: 'informe-1',
    informeCodigo: 'INFORME-QA001-004-2026',
    inspeccionId: 'inspeccion-1',
    inspeccionCodigo: 'GAFER-2026-QA001-0042',
    servicioId: 'servicio-1',
    tiposServicio: ['DRT', 'DSS'],
    fechaServicio: '2026-11-20',
    fechaEmision: '2026-11-22',
    vigenciaDias: 90,
    vigenteHasta: '2027-02-18',
    areaTratadaM2: 3500,
    productos: [
      { nombre: 'Rodenticida Demo Bloque', registroDigesa: 'RD-DEMO-0001-2026/SA' },
      { nombre: 'Insecticida Demo Gel', registroDigesa: 'RD-DEMO-0002-2026/SA' },
    ],
    ...extra,
  };
}

function datosBase(extra: Partial<DatosInformePdf> = {}): DatosInformePdf {
  return {
    documento: { id: 'c1', tipo: 'CERTIFICADO', codigo: 'CERTIFICADO-007-2026', numeroCorrelativo: 7, estado: 'APROBADO', fecha: '2026-11-22' },
    empresa: {
      razonSocial: 'Empresa Demo de Saneamiento S.A.C.',
      ruc: '20999999991',
      direccion: 'Av. Demo 123, Arequipa',
      telefono: '999000111',
      resolucionSanitaria: 'R.D. N° 0000-2026/DEMO',
    },
    director: { nombre: 'Ing. Director Demo', cip: '84512', firma: null },
    cliente: {
      razonSocial: 'Cliente Prueba 001 S.A.',
      ruc: '20000000001',
      direccionFiscal: 'Av. Las Palmas 123, Mollendo',
      giroNegocio: 'Generación Eléctrica',
      contactoNombre: 'Carlos Ramos',
      contactoCargo: 'Jefe de SSOMA',
      contactoTelefono: '958123456',
    },
    sede: {
      nombre: 'PLANTA_001',
      direccion: 'Carretera Costanera Km 12',
      distrito: 'Mollendo',
      provincia: 'Islay',
      departamento: 'Arequipa',
      contactoNombre: 'Mario Vargas',
      contactoCargo: 'Supervisor de Planta',
    },
    servicios: [],
    insumos: [],
    personal: [],
    observaciones: { observaciones: [], recomendaciones: [] },
    inspeccion: null,
    aprobacion: null,
    firmaCliente: null,
    fotos: [],
    anexos: { conInspeccion: false, insumos: [] },
    certificado: certificado(),
    ...extra,
  };
}

async function abrir(buffer: Buffer) {
  return pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
}

/** Texto de todas las hojas (pdf.js), para comprobar lo que realmente quedó escrito en el PDF. */
async function leer(buffer: Buffer) {
  const documento = await abrir(buffer);
  let texto = '';
  for (let n = 1; n <= documento.numPages; n++) {
    const contenido = await (await documento.getPage(n)).getTextContent();
    texto += contenido.items.map((i: { str: string; hasEOL?: boolean }) => i.str + (i.hasEOL ? '\n' : ' ')).join('') + '\n';
  }
  const pagina = await documento.getPage(1);
  const [, , ancho, alto] = pagina.view as number[];
  return { texto: texto.replace(/\s+/g, ' '), paginas: documento.numPages as number, ancho, alto, info: (await documento.getMetadata()).info };
}

async function contarImagenes(buffer: Buffer): Promise<number> {
  const documento = await abrir(buffer);
  const operadores = await (await documento.getPage(1)).getOperatorList();
  return operadores.fnArray.filter((f: number) => f === pdfjs.OPS.paintImageXObject).length;
}

describe('PdfkitCertificadoRenderer', () => {
  // Sin logo: estas pruebas cuentan la imagen de la firma; el logo tiene su propio bloque al final.
  const renderer = new PdfkitCertificadoRenderer(null);

  it('es una sola hoja A4 con el título, el número y el título del documento en los metadatos', async () => {
    const pdf = await renderer.renderizar(datosBase());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const { texto, paginas, ancho, alto, info } = await leer(pdf);
    expect(paginas).toBe(1);
    expect(Math.round(ancho)).toBe(595);
    expect(Math.round(alto)).toBe(842);
    expect(texto).toContain('CERTIFICADO DE SANEAMIENTO AMBIENTAL');
    expect(texto).toContain('N° CERTIFICADO-007-2026');
    expect(info.Title).toBe('Certificado de saneamiento ambiental CERTIFICADO-007-2026');
  });

  it('encabeza con los datos de la empresa: razón social, RUC y resolución sanitaria', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase()));
    expect(texto).toContain('Empresa Demo de Saneamiento S.A.C.');
    expect(texto).toContain('RUC 20999999991');
    expect(texto).toContain('Resolución sanitaria / licencia: R.D. N° 0000-2026/DEMO');
    expect(texto).toContain('Av. Demo 123, Arequipa');
  });

  it('certifica al cliente y su establecimiento, con los servicios, la fecha y el área tratada', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase()));
    expect(texto).toContain('Empresa Demo de Saneamiento S.A.C. certifica que realizó los servicios de saneamiento ambiental');
    expect(texto).toContain('Cliente Prueba 001 S.A.');
    expect(texto).toContain('20000000001');
    expect(texto).toContain('Av. Las Palmas 123, Mollendo');
    expect(texto).toContain('PLANTA_001');
    expect(texto).toContain('Carretera Costanera Km 12, Mollendo, Islay, Arequipa');
    expect(texto).toContain('Desratización, Desinsectación');
    expect(texto).toContain('20/11/2026');
    expect(texto).toContain('3,500 m²');
  });

  it('lista los productos utilizados con su registro sanitario DIGESA', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase()));
    expect(texto).toContain('PRODUCTOS UTILIZADOS');
    expect(texto).toContain('Rodenticida Demo Bloque');
    expect(texto).toContain('RD-DEMO-0001-2026/SA');
    expect(texto).toContain('Insecticida Demo Gel');
    expect(texto).toContain('RD-DEMO-0002-2026/SA');
  });

  it('muestra la emisión y la vigencia (fecha del servicio + días)', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase()));
    expect(texto).toContain('Fecha de emisión 22/11/2026');
    expect(texto).toContain('Vigente hasta 18/02/2027');
    expect(texto).toContain('90 días desde el servicio');
  });

  it('Spec §4, §7.3: imprime las fechas de emisión y vencimiento ingresadas al emitir', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase({
      certificado: certificado({ version: 2, fechaEmision: '2026-11-25', vigenteHasta: '2027-05-24' }),
    })));
    expect(texto).toContain('Fecha de emisión 25/11/2026');
    expect(texto).toContain('Vigente hasta 24/05/2027');
    expect(texto).toContain('180 días desde la emisión');
    expect(texto).not.toContain('desde el servicio');
  });

  it('firma el Director Técnico con su nombre y CIP; con imagen configurada la dibuja', async () => {
    const sinFirma = await renderer.renderizar(datosBase());
    const { texto } = await leer(sinFirma);
    expect(texto).toContain('Ing. Director Demo');
    expect(texto).toContain('CIP N° 84512');
    expect(texto).toContain('Director Técnico');
    expect(texto).toContain('Firma no configurada');
    expect(await contarImagenes(sinFirma)).toBe(0);

    const conFirma = await renderer.renderizar(datosBase({ director: { nombre: 'Ing. Director Demo', cip: '84512', firma: png(120, 40) } }));
    expect(await contarImagenes(conFirma)).toBe(1);
    expect((await leer(conFirma)).texto).not.toContain('Firma no configurada');
  });

  it('cierra con una línea de verificación con el código y el informe de origen', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase()));
    expect(texto).toContain('Verificación: CERTIFICADO-007-2026');
    expect(texto).toContain('INFORME-QA001-004-2026');
    expect(texto).toContain('GAFER-2026-QA001-0042');
  });

  it('marca lo no configurado sin inventarlo y dice cuando no hubo productos', async () => {
    const { texto } = await leer(
      await renderer.renderizar(
        datosBase({
          empresa: { razonSocial: null, ruc: null, direccion: null, telefono: null },
          director: { nombre: '', cip: '', firma: null },
          sede: null,
          certificado: certificado({ productos: [] }),
        }),
      ),
    );
    expect(texto).toContain('Razón social no configurada');
    expect(texto).toContain('RUC No configurado');
    expect(texto).toContain('Resolución sanitaria / licencia: No configurado');
    expect(texto).toContain('La empresa certifica que realizó');
    expect(texto).toContain('Sin productos registrados en el servicio.');
    expect(texto).toContain('CIP N° No configurado');
    // Sin sede, el establecimiento es la dirección fiscal del cliente.
    expect(texto).toMatch(/Dirección del establecimiento\s*Av\. Las Palmas 123, Mollendo/);
  });

  it('con muchos productos sigue siendo una hoja y dice cuántos no entraron', async () => {
    const productos = Array.from({ length: 30 }, (_, i) => ({ nombre: `Producto demo ${i + 1}`, registroDigesa: `RD-DEMO-${String(i + 1).padStart(4, '0')}` }));
    const { texto, paginas } = await leer(await renderer.renderizar(datosBase({ certificado: certificado({ productos }) })));
    expect(paginas).toBe(1);
    expect(texto).toContain('Producto demo 1 ');
    expect(texto).toMatch(/y \d+ productos más: ver el informe INFORME-QA001-004-2026/);
  });

  it('textos largos (razón social, dirección) no desbordan a otra hoja', async () => {
    const largo = 'Texto muy largo de prueba '.repeat(12);
    const { paginas } = await leer(
      await renderer.renderizar(
        datosBase({
          empresa: { razonSocial: largo, ruc: '20999999991', direccion: largo, telefono: null, resolucionSanitaria: largo },
          cliente: { ...datosBase().cliente, razonSocial: largo, direccionFiscal: largo },
        }),
      ),
    );
    expect(paginas).toBe(1);
  });

  it('rechaza un documento sin datos de certificado', async () => {
    await expect(renderer.renderizar(datosBase({ certificado: null }))).rejects.toThrow('no tiene datos de certificado');
  });

  // Muestra para revisión visual: `CERTIFICADO_MUESTRA_DIR=/ruta pnpm --filter @gafer/worker test -- certificado`.
  const destino = process.env.CERTIFICADO_MUESTRA_DIR;
  (destino ? it : it.skip)('guarda un certificado de muestra', async () => {
    mkdirSync(destino as string, { recursive: true });
    const pdf = await new PdfkitCertificadoRenderer().renderizar(datosBase({
      director: { nombre: 'Ing. Director Demo', cip: '84512', firma: png(240, 80) },
      certificado: certificado({ version: 2, fechaEmision: '2026-11-25', vigenteHasta: '2027-05-24' }),
    }));
    writeFileSync(join(destino as string, 'certificado-muestra.pdf'), pdf);
  });
});

describe('PdfkitCertificadoRenderer: logo de GAFER en el encabezado', () => {
  /** El encabezado: la franja superior, sobre el título del certificado. */
  const enEncabezado = (img: ImagenEnHoja) => img.y >= 30 && img.y + img.alto <= 120;

  it('dibuja el logo empaquetado centrado arriba, más grande que en el informe, y sigue siendo una hoja', async () => {
    const pdf = await new PdfkitCertificadoRenderer().renderizar(datosBase());
    const hojas = await imagenesPorHoja(pdf);
    expect(hojas).toHaveLength(1);
    const logos = hojas[0].filter(enEncabezado);
    expect(logos).toHaveLength(1);
    expect(logos[0].x + logos[0].ancho / 2).toBeCloseTo(595.28 / 2, 0);
    expect(logos[0].alto).toBeGreaterThanOrEqual(48);
    expect(logos[0].ancho / logos[0].alto).toBeCloseTo(480 / 282, 1);
    const { texto } = await leer(pdf);
    expect(texto).toContain('Empresa Demo de Saneamiento S.A.C.');
    expect(texto).toContain('CERTIFICADO DE SANEAMIENTO AMBIENTAL');
  });

  it('prefiere el logo configurado en la empresa; uno ilegible cae al empaquetado', async () => {
    const renderer = new PdfkitCertificadoRenderer();
    const propio = (await imagenesPorHoja(await renderer.renderizar(datosBase({ empresa: { ...datosBase().empresa, logo: png(50, 50) } }))))[0].filter(enEncabezado);
    expect(propio).toHaveLength(1);
    expect(propio[0].ancho / propio[0].alto).toBeCloseTo(1, 1);
    const roto = (await imagenesPorHoja(await renderer.renderizar(datosBase({ empresa: { ...datosBase().empresa, logo: Buffer.from('xx') } }))))[0].filter(enEncabezado);
    expect(roto).toHaveLength(1);
  });

  it('sin archivo de logo el encabezado queda solo con texto, sin fallar', async () => {
    const pdf = await new PdfkitCertificadoRenderer(cargarLogoGafer('/no/existe/logo-gafer.png')).renderizar(datosBase());
    expect((await imagenesPorHoja(pdf))[0].filter(enEncabezado)).toHaveLength(0);
    expect((await leer(pdf)).texto).toContain('Empresa Demo de Saneamiento S.A.C.');
  });
});
