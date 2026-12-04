import type { DatosInformePdf, RegistroServicioPdf } from '@gafer/api';
import { anexoCertificado, certificadoDeConformidad, certificadoEntregadoTexto } from './anexo-certificado';

const emitido = { codigo: 'CERTIFICADO-007-2026', vigenteHasta: '2027-02-18', storageKey: 'documentos/c/x.pdf' };
const con = (certificadoAnexo: DatosInformePdf['certificadoAnexo']) => ({ certificadoAnexo }) as DatosInformePdf;

describe('anexoCertificado', () => {
  it('sin certificado emitido, queda pendiente de emisión', () => {
    expect(anexoCertificado(con(undefined))).toEqual(['Certificado de saneamiento ambiental', 'Pendiente de emisión']);
    expect(anexoCertificado(con(null))).toEqual(['Certificado de saneamiento ambiental', 'Pendiente de emisión']);
  });

  it('con el PDF del certificado emitido, se adjunta según el índice de anexos', () => {
    expect(anexoCertificado(con(emitido))).toEqual([
      'Certificado de saneamiento ambiental N° CERTIFICADO-007-2026 (vigente hasta el 18/02/2027)',
      'Adjunto al final, según el índice de anexos',
    ]);
  });

  it('emitido pero con su PDF aún sin generar, se entrega por separado', () => {
    expect(anexoCertificado(con({ ...emitido, storageKey: null }))[1]).toBe('Emitido, se entrega por separado');
  });
});

describe('certificadoEntregadoTexto', () => {
  const registro = (entregado: boolean | null | undefined) => ({ certificado: { numero: null, vencimiento: null, entregado } }) as RegistroServicioPdf;

  it('Sí o No cuando se respondió; nada cuando no consta', () => {
    expect(certificadoEntregadoTexto(registro(true))).toBe('Sí');
    expect(certificadoEntregadoTexto(registro(false))).toBe('No');
    expect(certificadoEntregadoTexto(registro(null))).toBeNull();
    expect(certificadoEntregadoTexto(registro(undefined))).toBeNull();
    expect(certificadoEntregadoTexto(null)).toBeNull();
  });
});

describe('certificadoDeConformidad (sección 10)', () => {
  const registro = { certificado: { numero: 'CERT-CAMPO-1', vencimiento: '2027-01-31' } } as RegistroServicioPdf;

  it('prefiere el certificado emitido por el sistema', () => {
    expect(certificadoDeConformidad(con(emitido), registro)).toEqual({ numero: 'CERTIFICADO-007-2026', vencimiento: '2027-02-18' });
  });

  it('sin certificado emitido, usa lo registrado en campo; sin registro, nada', () => {
    expect(certificadoDeConformidad(con(null), registro)).toEqual({ numero: 'CERT-CAMPO-1', vencimiento: '2027-01-31' });
    expect(certificadoDeConformidad(con(null), null)).toEqual({ numero: null, vencimiento: null });
  });
});
