// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
import { Logger } from '@nestjs/common';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import type { AnexoInsumoPdf, AnexosPdf, DatosInformePdf, LecturaAnexo, LectorAnexosPort } from '@gafer/api';
import { InformeConAnexosRenderer, limiteAnexosBytes } from './informe-con-anexos.renderer';
import { PdfkitInformeRenderer } from './pdfkit-informe.renderer';

/** PDF mínimo generado en la prueba: cada hoja lleva un rótulo para comprobar el orden. Nunca datos reales. */
async function pdfDePrueba(...rotulos: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const fuente = await doc.embedFont(StandardFonts.Helvetica);
  for (const rotulo of rotulos) doc.addPage([300, 200]).drawText(rotulo, { x: 20, y: 100, size: 14, font: fuente });
  return Buffer.from(await doc.save());
}

/** Almacenamiento en memoria con las claves de prueba. */
class LectorMemoria implements LectorAnexosPort {
  readonly pedidos: Array<{ clave: string; maxBytes: number }> = [];
  fallar: Error | null = null;

  constructor(private readonly objetos: Record<string, Buffer>) {}

  async leer(clave: string, maxBytes: number): Promise<LecturaAnexo> {
    this.pedidos.push({ clave, maxBytes });
    if (this.fallar) throw this.fallar;
    const contenido = this.objetos[clave];
    if (!contenido) return { estado: 'NO_EXISTE' };
    if (contenido.length > maxBytes) return { estado: 'EXCEDE_LIMITE' };
    return { estado: 'LEIDO', contenido };
  }
}

function datos(anexos: AnexosPdf): DatosInformePdf {
  return {
    documento: { id: 'd1', tipo: 'INFORME', codigo: 'INFORME-QA001-001-2026', numeroCorrelativo: 1, estado: 'APROBADO', fecha: '2026-11-24' },
    empresa: { razonSocial: null, ruc: null, direccion: null, telefono: null },
    director: { nombre: 'Director Demo', cip: '00000', firma: null },
    cliente: {
      razonSocial: 'Cliente Prueba 001 S.A.',
      ruc: '20000000001',
      direccionFiscal: 'Av. Demo 123',
      giroNegocio: 'Demo',
      contactoNombre: 'Contacto Demo',
      contactoCargo: 'Jefe',
      contactoTelefono: '900000000',
    },
    sede: null,
    servicios: [],
    insumos: [],
    personal: [],
    observaciones: { observaciones: [], recomendaciones: [] },
    inspeccion: null,
    aprobacion: null,
    firmaCliente: null,
    fotos: [],
    anexos,
  };
}

function insumo(producto: string, claves: Partial<AnexoInsumoPdf['claves']>): AnexoInsumoPdf {
  return { producto, registroDigesa: `RD-${producto}`, claves: { FICHA_TECNICA: null, HOJA_MSDS: null, RESOLUCION: null, ...claves } };
}

/** Texto original de una hoja de anexo, sin la numeración "Página X de Y" que le agrega el worker. */
function sinNumeracion(texto: string): string {
  return texto.replace(/\S+ · Página \d+ de \d+/, '').trim();
}

/** Texto de cada hoja (pdf.js). */
async function paginas(buffer: Buffer): Promise<string[]> {
  const documento = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  const textos: string[] = [];
  for (let n = 1; n <= documento.numPages; n++) {
    const contenido = await (await documento.getPage(n)).getTextContent();
    textos.push(contenido.items.map((i: { str: string; hasEOL?: boolean }) => i.str + (i.hasEOL ? '\n' : ' ')).join(''));
  }
  return textos;
}

describe('InformeConAnexosRenderer: anexos de los insumos consumidos al final del PDF (GAF-50, decisión C14)', () => {
  // Cada caso renderiza el informe dos veces y lo vuelve a leer con pdf.js: en CI cargado puede pasar de 5 s.
  jest.setTimeout(30_000);
  const informe = new PdfkitInformeRenderer();
  let avisos: jest.SpyInstance;

  beforeEach(() => {
    avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => avisos.mockRestore());

  async function paginasDelInforme(d: DatosInformePdf): Promise<number> {
    return (await paginas(await informe.renderizar(d))).length;
  }

  it('informe + índice + exactamente los anexos de los dos insumos, en orden (ficha, MSDS, resolución)', async () => {
    const lector = new LectorMemoria({
      'a/ficha.pdf': await pdfDePrueba('ANEXO A FICHA 1', 'ANEXO A FICHA 2'),
      'a/msds.pdf': await pdfDePrueba('ANEXO A MSDS 1'),
      'b/ficha.pdf': await pdfDePrueba('ANEXO B FICHA 1'),
      'b/msds.pdf': await pdfDePrueba('ANEXO B MSDS 1'),
      'b/resolucion.pdf': await pdfDePrueba('ANEXO B RESOLUCION 1'),
      'c/ficha.pdf': await pdfDePrueba('ANEXO DE OTRO INSUMO'),
    });
    const d = datos({
      conInspeccion: true,
      insumos: [
        insumo('Producto A', { FICHA_TECNICA: 'a/ficha.pdf', HOJA_MSDS: 'a/msds.pdf' }),
        insumo('Producto B', { FICHA_TECNICA: 'b/ficha.pdf', HOJA_MSDS: 'b/msds.pdf', RESOLUCION: 'b/resolucion.pdf' }),
      ],
    });
    const base = await paginasDelInforme(d);

    const textos = await paginas(await new InformeConAnexosRenderer(informe, lector).renderizar(d));

    expect(textos).toHaveLength(base + 1 + 6);
    expect(textos[0]).toContain('INFORME-QA001-001-2026');
    const indice = textos[base];
    expect(indice).toContain('ÍNDICE DE ANEXOS');
    expect(indice).toMatch(/Producto A[\s\S]*Adjunto \(2 págs?\.\)[\s\S]*Adjunto \(1 pág\.\)[\s\S]*No registrado/);
    expect(indice).toContain('Producto B');
    expect(textos.slice(base + 1).map(sinNumeracion)).toEqual([
      'ANEXO A FICHA 1',
      'ANEXO A FICHA 2',
      'ANEXO A MSDS 1',
      'ANEXO B FICHA 1',
      'ANEXO B MSDS 1',
      'ANEXO B RESOLUCION 1',
    ]);
    expect(textos.join('\n')).not.toContain('ANEXO DE OTRO INSUMO');
  });

  describe('Spec §6.1: numeración "Página X de Y" de todo el PDF, anexos incluidos', () => {
    it('el total cuenta informe, índice y anexos; cada hoja lleva su número, también las de los anexos', async () => {
      const lector = new LectorMemoria({
        'a/ficha.pdf': await pdfDePrueba('ANEXO A FICHA 1', 'ANEXO A FICHA 2'),
        'a/msds.pdf': await pdfDePrueba('ANEXO A MSDS 1'),
      });
      const d = datos({ conInspeccion: true, insumos: [insumo('Producto A', { FICHA_TECNICA: 'a/ficha.pdf', HOJA_MSDS: 'a/msds.pdf' })] });
      const base = await paginasDelInforme(d);

      const textos = await paginas(await new InformeConAnexosRenderer(informe, lector).renderizar(d));

      const total = base + 1 + 3;
      expect(textos).toHaveLength(total);
      textos.forEach((texto, i) => expect(texto.replace(/\s+/g, ' ')).toContain(`Página ${i + 1} de ${total}`));
      expect(textos.join(' ')).not.toMatch(new RegExp(`Página \\d+ de ${base}(?!\\d)`));
      expect(textos[base]).not.toContain('hoja 1 de');
      expect(textos.slice(base + 1).map(sinNumeracion)).toEqual(['ANEXO A FICHA 1', 'ANEXO A FICHA 2', 'ANEXO A MSDS 1']);
    });

    it('el número de un anexo va en una franja agregada bajo la hoja: no tapa ni mueve su contenido', async () => {
      const lector = new LectorMemoria({ 'a/ficha.pdf': await pdfDePrueba('ANEXO A FICHA 1') });
      const d = datos({ conInspeccion: true, insumos: [insumo('Producto A', { FICHA_TECNICA: 'a/ficha.pdf' })] });

      const final = await PDFDocument.load(await new InformeConAnexosRenderer(informe, lector).renderizar(d));
      const anexo = final.getPage(final.getPageCount() - 1);
      const caja = anexo.getMediaBox();
      // La hoja original (300 × 200) queda intacta en su lugar; la franja de la numeración se suma por debajo.
      expect(caja.x).toBe(0);
      expect(caja.width).toBe(300);
      expect(caja.y).toBeLessThan(0);
      expect(caja.y + caja.height).toBe(200);
    });

    it('en una hoja de anexo girada la numeración queda abajo y legible', async () => {
      const girado = await PDFDocument.create();
      const fuente = await girado.embedFont(StandardFonts.Helvetica);
      const hoja = girado.addPage([200, 300]);
      hoja.drawText('ANEXO GIRADO', { x: 20, y: 100, size: 14, font: fuente });
      hoja.setRotation(degrees(90));
      const lector = new LectorMemoria({ 'a/ficha.pdf': Buffer.from(await girado.save()) });
      const d = datos({ conInspeccion: true, insumos: [insumo('Producto A', { FICHA_TECNICA: 'a/ficha.pdf' })] });
      const base = await paginasDelInforme(d);

      const bytes = await new InformeConAnexosRenderer(informe, lector).renderizar(d);
      const textos = await paginas(bytes);

      expect(textos[base + 1].replace(/\s+/g, ' ')).toContain(`Página ${base + 2} de ${base + 2}`);
      const caja = (await PDFDocument.load(bytes)).getPage(base + 1).getMediaBox();
      // Girada 90°, el borde inferior visible es el derecho de la hoja sin girar: la franja se suma ahí.
      expect(caja.x).toBe(0);
      expect(caja.width).toBeGreaterThan(200);
      expect(caja.height).toBe(300);
    });
  });

  it('Spec §9: los anexos que se quitaron en la revisión no se leen ni se adjuntan; el índice los marca como no incluidos', async () => {
    const lector = new LectorMemoria({
      'a/ficha.pdf': await pdfDePrueba('ANEXO A FICHA 1'),
      'a/msds.pdf': await pdfDePrueba('ANEXO A MSDS 1'),
      'a/resolucion.pdf': await pdfDePrueba('ANEXO A RESOLUCION 1'),
    });
    const d = datos({
      conInspeccion: true,
      insumos: [{
        ...insumo('Producto A', { FICHA_TECNICA: 'a/ficha.pdf', HOJA_MSDS: 'a/msds.pdf', RESOLUCION: 'a/resolucion.pdf' }),
        excluidos: ['FICHA_TECNICA', 'RESOLUCION'],
      }],
    });
    const base = await paginasDelInforme(d);

    const textos = await paginas(await new InformeConAnexosRenderer(informe, lector).renderizar(d));

    expect(lector.pedidos.map((p) => p.clave)).toEqual(['a/msds.pdf']);
    expect(textos.slice(base + 1).map(sinNumeracion)).toEqual(['ANEXO A MSDS 1']);
    expect(textos[base]).toMatch(/Producto A[\s\S]*No incluido[\s\S]*Adjunto \(1 pág\.\)[\s\S]*No incluido/);
    expect(textos[base].replace(/\s+/g, ' ')).toContain('no incluido = el Administrador o el Supervisor no lo eligió para este informe');
  });

  it('un archivo inexistente o ilegible se lista como no disponible, se registra en el log y el informe igual se genera', async () => {
    const lector = new LectorMemoria({
      'a/msds.pdf': Buffer.from('esto no es un PDF'),
      'b/ficha.pdf': await pdfDePrueba('ANEXO B FICHA 1'),
    });
    const d = datos({
      conInspeccion: true,
      insumos: [insumo('Producto A', { FICHA_TECNICA: 'a/no-existe.pdf', HOJA_MSDS: 'a/msds.pdf' }), insumo('Producto B', { FICHA_TECNICA: 'b/ficha.pdf' })],
    });
    const base = await paginasDelInforme(d);

    const textos = await paginas(await new InformeConAnexosRenderer(informe, lector).renderizar(d));

    expect(textos).toHaveLength(base + 1 + 1);
    expect(textos[base].match(/No disponible/g)).toHaveLength(2);
    expect(sinNumeracion(textos[base + 1])).toBe('ANEXO B FICHA 1');
    expect(avisos).toHaveBeenCalledWith(expect.stringContaining('a/no-existe.pdf'));
    expect(avisos).toHaveBeenCalledWith(expect.stringContaining('a/msds.pdf'));
  });

  it('sin inspección ni archivos configurados no adjunta anexos de insumos', async () => {
    const lector = new LectorMemoria({});
    const d = datos({ conInspeccion: false, insumos: [] });
    const base = await paginasDelInforme(d);

    const textos = await paginas(await new InformeConAnexosRenderer(informe, lector).renderizar(d));

    expect(textos).toHaveLength(base + 1);
    expect(textos[base]).toContain('ÍNDICE DE ANEXOS');
    expect(textos[base]).toContain('no está vinculado a una inspección');
    expect(lector.pedidos).toEqual([]);
  });

  it('adjunta el PDF de la resolución de licencia aunque el informe no tenga inspección', async () => {
    const clave = 'empresa/licencia.pdf';
    const lector = new LectorMemoria({ [clave]: await pdfDePrueba('PDF ORIGINAL DE LA LICENCIA') });
    const d = datos({ conInspeccion: false, insumos: [], resolucionSanitariaKey: clave });
    const base = await paginasDelInforme(d);

    const textos = await paginas(await new InformeConAnexosRenderer(informe, lector).renderizar(d));

    expect(textos).toHaveLength(base + 2);
    expect(textos[base]).toContain('Resolución de licencia: Adjunto (1 pág.)');
    expect(sinNumeracion(textos[base + 1])).toBe('PDF ORIGINAL DE LA LICENCIA');
  });

  it('marca como no disponible la resolución cuyo archivo no se encuentra', async () => {
    const lector = new LectorMemoria({});
    const d = datos({ conInspeccion: false, insumos: [], resolucionSanitariaKey: 'empresa/licencia.pdf' });
    const base = await paginasDelInforme(d);

    const textos = await paginas(await new InformeConAnexosRenderer(informe, lector).renderizar(d));

    expect(textos).toHaveLength(base + 1);
    expect(textos[base]).toContain('Resolución de licencia: No disponible');
  });

  it('los anexos que superan el tope total se omiten con una marca visible; los que caben se adjuntan', async () => {
    const grande = await pdfDePrueba(...Array.from({ length: 30 }, (_, i) => `ANEXO GRANDE ${i}`));
    const chico = await pdfDePrueba('ANEXO CHICO');
    const lector = new LectorMemoria({ 'a/ficha.pdf': grande, 'b/ficha.pdf': chico });
    const d = datos({ conInspeccion: true, insumos: [insumo('Producto A', { FICHA_TECNICA: 'a/ficha.pdf' }), insumo('Producto B', { FICHA_TECNICA: 'b/ficha.pdf' })] });
    const base = await paginasDelInforme(d);
    const limite = chico.length + 10;

    const textos = await paginas(await new InformeConAnexosRenderer(informe, lector, limite).renderizar(d));

    expect(textos).toHaveLength(base + 1 + 1);
    expect(textos[base]).toContain('Omitido (límite)');
    expect(sinNumeracion(textos[base + 1])).toBe('ANEXO CHICO');
    expect(lector.pedidos.every((p) => p.maxBytes <= limite)).toBe(true);
    expect(avisos).toHaveBeenCalledWith(expect.stringContaining('a/ficha.pdf'));
  });

  describe('certificado de saneamiento del informe', () => {
    const certificado = { codigo: 'CERTIFICADO-007-2026', vigenteHasta: '2027-02-18', storageKey: 'documentos/c1/CERTIFICADO-007-2026.pdf' };

    it('con el PDF del certificado emitido, va justo después del índice y antes de los anexos de insumos', async () => {
      const lector = new LectorMemoria({
        [certificado.storageKey]: await pdfDePrueba('HOJA DEL CERTIFICADO'),
        'a/ficha.pdf': await pdfDePrueba('ANEXO A FICHA 1'),
      });
      const d = { ...datos({ conInspeccion: true, insumos: [insumo('Producto A', { FICHA_TECNICA: 'a/ficha.pdf' })] }), certificadoAnexo: certificado };
      const base = await paginasDelInforme(d);

      const textos = await paginas(await new InformeConAnexosRenderer(informe, lector).renderizar(d));

      expect(textos).toHaveLength(base + 1 + 2);
      expect(textos.slice(base + 1).map(sinNumeracion)).toEqual(['HOJA DEL CERTIFICADO', 'ANEXO A FICHA 1']);
      expect(textos[base].replace(/\s+/g, ' ')).toContain(
        'Certificado de saneamiento ambiental N° CERTIFICADO-007-2026 (vigente hasta el 18/02/2027): Adjunto (1 pág.)',
      );
      expect(textos.slice(0, base).join(' ').replace(/\s+/g, ' ')).toContain('— Adjunto al final, según el índice de anexos');
    });

    it('sin certificado emitido, el índice y el informe lo marcan pendiente y no se lee nada', async () => {
      const lector = new LectorMemoria({});
      const d = datos({ conInspeccion: false, insumos: [] });
      const base = await paginasDelInforme(d);

      const textos = await paginas(await new InformeConAnexosRenderer(informe, lector).renderizar(d));

      expect(textos).toHaveLength(base + 1);
      expect(textos[base].replace(/\s+/g, ' ')).toContain('Certificado de saneamiento ambiental: Pendiente de emisión');
      expect(textos.slice(0, base).join(' ').replace(/\s+/g, ' ')).toContain('Certificado de saneamiento ambiental — Pendiente de emisión');
      expect(lector.pedidos).toEqual([]);
    });

    it('emitido sin PDF todavía: se nombra en el índice y no se adjunta; si el archivo no existe, queda no disponible', async () => {
      const sinPdf = { ...datos({ conInspeccion: false, insumos: [] }), certificadoAnexo: { ...certificado, storageKey: null } };
      const base = await paginasDelInforme(sinPdf);
      const textos = await paginas(await new InformeConAnexosRenderer(informe, new LectorMemoria({})).renderizar(sinPdf));
      expect(textos).toHaveLength(base + 1);
      expect(textos[base].replace(/\s+/g, ' ')).toContain('CERTIFICADO-007-2026 (vigente hasta el 18/02/2027): Emitido, se entrega por separado');

      const perdido = { ...datos({ conInspeccion: false, insumos: [] }), certificadoAnexo: certificado };
      const conPerdido = await paginas(await new InformeConAnexosRenderer(informe, new LectorMemoria({})).renderizar(perdido));
      expect(conPerdido).toHaveLength(base + 1);
      expect(conPerdido[base].replace(/\s+/g, ' ')).toContain('(vigente hasta el 18/02/2027): No disponible');
      expect(avisos).toHaveBeenCalledWith(expect.stringContaining(certificado.storageKey));
    });
  });

  it('una falla del almacenamiento (no "no existe") se propaga para que la cola reintente', async () => {
    const lector = new LectorMemoria({});
    lector.fallar = new Error('almacenamiento caído');
    const d = datos({ conInspeccion: true, insumos: [insumo('Producto A', { FICHA_TECNICA: 'a/ficha.pdf' })] });

    await expect(new InformeConAnexosRenderer(informe, lector).renderizar(d)).rejects.toThrow('almacenamiento caído');
  });
});

describe('limiteAnexosBytes (PDF_ANEXOS_MAX_MB)', () => {
  it('usa 40 MB por defecto y acepta un valor positivo en MB', () => {
    expect(limiteAnexosBytes(undefined)).toBe(40 * 1024 * 1024);
    expect(limiteAnexosBytes('abc')).toBe(40 * 1024 * 1024);
    expect(limiteAnexosBytes('0')).toBe(40 * 1024 * 1024);
    expect(limiteAnexosBytes('5')).toBe(5 * 1024 * 1024);
  });
});
