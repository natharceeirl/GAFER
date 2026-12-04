import type { DatosInformePdf } from '@gafer/api';
import { lineaAnexoCertificado } from './anexo-certificado';

const con = (certificadoAnexo: DatosInformePdf['certificadoAnexo']) => ({ certificadoAnexo }) as DatosInformePdf;

describe('lineaAnexoCertificado', () => {
  it('sin certificado emitido, el anexo sigue pendiente', () => {
    expect(lineaAnexoCertificado(con(undefined))).toBe('Certificado de saneamiento ambiental  —  Anexo pendiente');
    expect(lineaAnexoCertificado(con(null))).toBe('Certificado de saneamiento ambiental  —  Anexo pendiente');
  });

  it('con el PDF del certificado emitido, se adjunta según el índice de anexos', () => {
    expect(lineaAnexoCertificado(con({ codigo: 'CERTIFICADO-007-2026', vigenteHasta: '2027-02-18', storageKey: 'documentos/c/x.pdf' }))).toBe(
      'Certificado de saneamiento ambiental N° CERTIFICADO-007-2026 (vigente hasta el 18/02/2027)  —  Adjunto al final, según el índice de anexos',
    );
  });

  it('emitido pero con su PDF aún sin generar, se nombra y se entrega por separado', () => {
    expect(lineaAnexoCertificado(con({ codigo: 'CERTIFICADO-007-2026', vigenteHasta: '2027-02-18', storageKey: null }))).toBe(
      'Certificado de saneamiento ambiental N° CERTIFICADO-007-2026 (vigente hasta el 18/02/2027)  —  Emitido; se entrega por separado',
    );
  });
});
