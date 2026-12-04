import type { DatosInformePdf, PdfRendererPort } from '@gafer/api';
import type { CertificadoSaneamiento, ReporteRoedores } from '@gafer/contracts';
import { RendererPorTipo } from './renderer-por-tipo';

class RendererFalso implements PdfRendererPort {
  llamadas = 0;
  constructor(private readonly marca: string) {}
  async renderizar(): Promise<Buffer> {
    this.llamadas += 1;
    return Buffer.from(this.marca);
  }
}

const datos = (reporteRoedores?: ReporteRoedores | null, certificado?: CertificadoSaneamiento | null) =>
  ({ documento: { codigo: 'X' }, reporteRoedores, certificado }) as unknown as DatosInformePdf;

describe('RendererPorTipo (GAF-63)', () => {
  it('un documento con datos de reporte de roedores se dibuja con el renderizador del reporte', async () => {
    const informe = new RendererFalso('informe');
    const roedores = new RendererFalso('roedores');
    const pdf = await new RendererPorTipo(informe, roedores).renderizar(datos({ version: 1 } as ReporteRoedores));
    expect(pdf.toString()).toBe('roedores');
    expect(informe.llamadas).toBe(0);
  });

  it('cualquier otro documento (sin esos datos) sigue con el renderizador del informe', async () => {
    const informe = new RendererFalso('informe');
    const roedores = new RendererFalso('roedores');
    const porTipo = new RendererPorTipo(informe, roedores);
    expect((await porTipo.renderizar(datos(null))).toString()).toBe('informe');
    expect((await porTipo.renderizar(datos(undefined))).toString()).toBe('informe');
    expect(roedores.llamadas).toBe(0);
  });

  it('un documento con datos de certificado de saneamiento se dibuja con el renderizador del certificado', async () => {
    const informe = new RendererFalso('informe');
    const roedores = new RendererFalso('roedores');
    const certificado = new RendererFalso('certificado');
    const porTipo = new RendererPorTipo(informe, roedores, certificado);
    expect((await porTipo.renderizar(datos(null, { version: 1 } as CertificadoSaneamiento))).toString()).toBe('certificado');
    expect((await porTipo.renderizar(datos(null, null))).toString()).toBe('informe');
    expect(informe.llamadas + roedores.llamadas).toBe(1);
  });
});
