import { describe, expect, it } from 'vitest';
import {
  CertificadoDeInformeSchema,
  CertificadoEmitidoSchema,
  CertificadoSaneamientoSchema,
  TITULO_CERTIFICADO_SANEAMIENTO,
  vigenciaCertificado,
  type CertificadoSaneamiento,
} from './certificado';
import { NOMBRES_TIPO_SERVICIO, TipoServicioSchema } from './servicio';

function certificado(extra: Partial<CertificadoSaneamiento> = {}): CertificadoSaneamiento {
  return {
    version: 1,
    informeId: 'informe-1',
    informeCodigo: 'INFORME-DEMO-004-2026',
    inspeccionId: 'inspeccion-1',
    inspeccionCodigo: 'INSP-2026-0042',
    servicioId: 'servicio-1',
    tiposServicio: ['DRT'],
    fechaServicio: '2026-11-20',
    fechaEmision: '2026-11-22',
    vigenciaDias: 90,
    vigenteHasta: '2027-02-18',
    areaTratadaM2: 3500,
    productos: [{ nombre: 'Cebo demo', registroDigesa: 'RD-DEMO-0001' }],
    ...extra,
  };
}

describe('vigenciaCertificado', () => {
  it('vence la fecha del servicio más los días de vigencia', () => {
    expect(vigenciaCertificado('2026-11-20', 90)).toBe('2027-02-18');
    expect(vigenciaCertificado('2026-01-31', 30)).toBe('2026-03-02');
  });

  it('cruza años bisiestos sin perder un día', () => {
    expect(vigenciaCertificado('2028-02-28', 1)).toBe('2028-02-29');
    expect(vigenciaCertificado('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('rechaza fechas o vigencias inválidas', () => {
    expect(() => vigenciaCertificado('2026-02-30', 10)).toThrow();
    expect(() => vigenciaCertificado('2026-02-10', 0)).toThrow();
    expect(() => vigenciaCertificado('2026-02-10', 1.5)).toThrow();
  });
});

describe('CertificadoSaneamientoSchema', () => {
  it('acepta los datos congelados del certificado', () => {
    expect(CertificadoSaneamientoSchema.parse(certificado())).toEqual(certificado());
  });

  it('exige que "vigente hasta" sea la fecha del servicio más la vigencia', () => {
    const r = CertificadoSaneamientoSchema.safeParse(certificado({ vigenteHasta: '2027-02-19' }));
    expect(r.success).toBe(false);
    expect(r.success ? [] : r.error.issues.map((i) => i.path.join('.'))).toContain('vigenteHasta');
  });

  it('exige al menos un servicio realizado y un área no negativa', () => {
    expect(CertificadoSaneamientoSchema.safeParse(certificado({ tiposServicio: [] })).success).toBe(false);
    expect(CertificadoSaneamientoSchema.safeParse(certificado({ areaTratadaM2: -1 })).success).toBe(false);
  });

  it('admite un servicio sin productos registrados (el PDF lo dice, no inventa)', () => {
    expect(CertificadoSaneamientoSchema.safeParse(certificado({ productos: [] })).success).toBe(true);
  });
});

describe('respuestas del certificado', () => {
  it('describe el certificado emitido', () => {
    const emitido = {
      id: '11111111-1111-4111-8111-111111111111',
      codigo: 'CERTIFICADO-001-2026',
      numeroCorrelativo: 1,
      estado: 'APROBADO',
      informeId: '22222222-2222-4222-8222-222222222222',
      fechaServicio: '2026-11-20',
      vigenteHasta: '2027-02-18',
    };
    expect(CertificadoEmitidoSchema.parse(emitido)).toEqual(emitido);
  });

  it('describe el certificado de un informe: requerido, emitible y el emitido (si hay)', () => {
    const sinEmitir = { requerido: true, emitible: true, motivoNoEmitible: null, emitido: null };
    expect(CertificadoDeInformeSchema.parse(sinEmitir)).toEqual(sinEmitir);
    const emitido = {
      requerido: true,
      emitible: false,
      motivoNoEmitible: 'El informe ya tiene el certificado CERTIFICADO-001-2026',
      emitido: { id: '11111111-1111-4111-8111-111111111111', codigo: 'CERTIFICADO-001-2026', estado: 'APROBADO', fechaEmision: '2026-11-22', vigenteHasta: '2027-02-18' },
    };
    expect(CertificadoDeInformeSchema.parse(emitido)).toEqual(emitido);
  });
});

describe('textos', () => {
  it('cada tipo de servicio tiene su nombre legible', () => {
    for (const tipo of TipoServicioSchema.options) expect(NOMBRES_TIPO_SERVICIO[tipo]).toMatch(/\S/);
    expect(NOMBRES_TIPO_SERVICIO.DRT).toBe('Desratización');
  });

  it('el título del certificado', () => {
    expect(TITULO_CERTIFICADO_SANEAMIENTO).toBe('CERTIFICADO DE SANEAMIENTO AMBIENTAL');
  });
});
