// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { DatosInformePdf, PdfRendererPort } from '@gafer/api';
import { marcarBorrador, NOTA_VISTA_PREVIA, RendererBorrador } from './marca-borrador';
import { PdfkitInformeRenderer } from './pdfkit-informe.renderer';

/** PDF mínimo con hojas de distinto tamaño (las de los anexos no siempre son A4). Nunca datos reales. */
async function pdfDePrueba(...tamanos: Array<[number, number]>): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const fuente = await doc.embedFont(StandardFonts.Helvetica);
  tamanos.forEach((tamano, i) => doc.addPage(tamano).drawText(`Hoja ${i + 1}`, { x: 20, y: 40, size: 12, font: fuente }));
  return Buffer.from(await doc.save());
}

/** Texto de cada hoja (pdf.js). */
async function paginas(buffer: Buffer): Promise<string[]> {
  const documento = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  const textos: string[] = [];
  for (let n = 1; n <= documento.numPages; n++) {
    const contenido = await (await documento.getPage(n)).getTextContent();
    textos.push(contenido.items.map((i: { str: string }) => i.str).join(' '));
  }
  return textos;
}

function datos(): DatosInformePdf {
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
    fotosPendientes: 3,
    anexos: { conInspeccion: false, insumos: [] },
  };
}

describe('Marca de agua de la vista previa (borrador)', () => {
  jest.setTimeout(30_000);

  it('pone "BORRADOR" y la nota de vista previa en cada hoja, sin quitar el contenido', async () => {
    const marcado = await marcarBorrador(await pdfDePrueba([595.28, 841.89], [300, 200], [841.89, 595.28]));
    const textos = await paginas(marcado);
    expect(textos).toHaveLength(3);
    textos.forEach((texto, i) => {
      expect(texto).toContain(`Hoja ${i + 1}`);
      expect(texto).toContain('BORRADOR');
      expect(texto).toContain(NOTA_VISTA_PREVIA);
    });
    expect(NOTA_VISTA_PREVIA).toBe('Vista previa: no válido como documento final');
  });

  it('envuelve el mismo generador del PDF final: todas sus hojas quedan marcadas', async () => {
    const informe = new PdfkitInformeRenderer();
    const final = await informe.renderizar(datos());
    const borrador = await new RendererBorrador(informe).renderizar(datos());
    const textosFinal = await paginas(final);
    const textosBorrador = await paginas(borrador);
    expect(textosBorrador).toHaveLength(textosFinal.length);
    for (const texto of textosBorrador) {
      expect(texto).toContain('BORRADOR');
      expect(texto).toContain(NOTA_VISTA_PREVIA);
    }
    // El contenido es el del PDF final, incluido lo pendiente ("foto pendiente").
    expect(textosBorrador.join(' ')).toContain('INFORME-QA001-001-2026');
    expect(textosFinal.join(' ')).toMatch(/pendiente/i);
    expect(textosBorrador.join(' ')).toMatch(/pendiente/i);
    expect(textosFinal.join(' ')).not.toContain(NOTA_VISTA_PREVIA);
  });

  it('nunca muestra una aprobación: el borrador aún no está aprobado', async () => {
    const recibidos: DatosInformePdf[] = [];
    const base: PdfRendererPort = {
      renderizar: async (d) => {
        recibidos.push(d);
        return pdfDePrueba([595.28, 841.89]);
      },
    };
    const conAprobacion = { ...datos(), aprobacion: { usuario: 'SUP.ANTERIOR', nombre: 'Supervisor Anterior', cargo: 'SUPERVISOR', fecha: '2026-12-01T10:00:00.000Z' } };
    await new RendererBorrador(base).renderizar(conAprobacion);
    expect(recibidos[0].aprobacion).toBeNull();
  });

  it('un fallo del dibujo se propaga', async () => {
    const roto: PdfRendererPort = { renderizar: () => Promise.reject(new Error('imagen corrupta')) };
    await expect(new RendererBorrador(roto).renderizar(datos())).rejects.toThrow('imagen corrupta');
  });
});
