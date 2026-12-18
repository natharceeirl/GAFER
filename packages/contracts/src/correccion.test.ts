import { describe, expect, it } from 'vitest';
import { DatosCorreccionSchema } from './correccion';

const base = {
  inspeccionId: '11111111-1111-4111-8111-111111111111',
  servicioId: '22222222-2222-4222-8222-222222222222',
  campo: null,
  acta: null,
  configServicio: {
    proyectoId: '33333333-3333-4333-8333-333333333333',
    sedeDireccion: 'Av. Siempre Viva 742',
    tipoServicio: 'DSS',
    requiereCertificado: false,
    insumosAutorizados: [
      {
        insumoId: '44444444-4444-4444-8444-444444444444',
        nombreComercial: 'Cipermetrina 25',
        principioActivo: 'Cipermetrina',
        dosisReferencial: '5 ml/L',
        unidadMedida: 'L',
      },
    ],
    equiposAutorizados: [
      { id: '55555555-5555-4555-8555-555555555555', nombre: 'Aspersora', codigoInterno: 'EQ-001', tipo: 'ASPERSION' },
    ],
    dosisReferencial: { '44444444-4444-4444-8444-444444444444': '5 ml/L' },
  },
};

describe('DatosCorreccionSchema', () => {
  it('acepta una corrección sin formulario ni acta guardados (campo y acta nulos)', () => {
    expect(DatosCorreccionSchema.safeParse(base).success).toBe(true);
  });

  it('acepta el formulario y el acta como objetos libres', () => {
    const r = DatosCorreccionSchema.safeParse({ ...base, campo: { insumos: [] }, acta: { planillaEstaciones: [] } });
    expect(r.success).toBe(true);
  });

  it('rechaza una configuración con un tipo de servicio desconocido', () => {
    const r = DatosCorreccionSchema.safeParse({ ...base, configServicio: { ...base.configServicio, tipoServicio: 'XXX' } });
    expect(r.success).toBe(false);
  });

  it('exige la configuración del servicio', () => {
    const { configServicio: _c, ...sinConfig } = base;
    expect(DatosCorreccionSchema.safeParse(sinConfig).success).toBe(false);
  });
});
