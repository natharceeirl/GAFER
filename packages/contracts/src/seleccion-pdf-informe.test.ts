import { describe, expect, it } from 'vitest';
import {
  EdicionSeleccionPdfInformeSchema,
  MAX_FOTOS_PDF_INFORME,
  SeleccionPdfInformeSchema,
  TIPOS_ANEXO_INSUMO,
} from './seleccion-pdf-informe';

const foto = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';

describe('Selección de anexos y fotografías del PDF del informe (Spec §4, §6.1, §9)', () => {
  it('anexos en el orden en que se adjuntan: ficha técnica, MSDS y resolución', () => {
    expect(TIPOS_ANEXO_INSUMO).toEqual(['FICHA_TECNICA', 'HOJA_MSDS', 'RESOLUCION']);
    expect(MAX_FOTOS_PDF_INFORME).toBe(20);
  });

  it('exige la versión leída y acepta solo lo que cambia', () => {
    expect(SeleccionPdfInformeSchema.safeParse({}).success).toBe(false);
    expect(SeleccionPdfInformeSchema.safeParse({ version: -1 }).success).toBe(false);
    expect(SeleccionPdfInformeSchema.parse({ version: 0, fotosSeleccionadas: [foto(1)] })).toEqual({ version: 0, fotosSeleccionadas: [foto(1)] });
    expect(SeleccionPdfInformeSchema.parse({ version: 2, anexos: [{ insumoId: INSUMO, incluidos: ['HOJA_MSDS'] }] }).anexos)
      .toEqual([{ insumoId: INSUMO, incluidos: ['HOJA_MSDS'] }]);
  });

  it('admite hasta 20 fotografías, sin repetir, y `null` para volver al orden de captura', () => {
    const veinte = Array.from({ length: 20 }, (_, i) => foto(i));
    expect(SeleccionPdfInformeSchema.safeParse({ version: 0, fotosSeleccionadas: veinte }).success).toBe(true);
    expect(SeleccionPdfInformeSchema.safeParse({ version: 0, fotosSeleccionadas: [...veinte, foto(99)] }).success).toBe(false);
    expect(SeleccionPdfInformeSchema.safeParse({ version: 0, fotosSeleccionadas: [foto(1), foto(1)] }).success).toBe(false);
    expect(SeleccionPdfInformeSchema.safeParse({ version: 0, fotosSeleccionadas: ['no-es-uuid'] }).success).toBe(false);
    expect(SeleccionPdfInformeSchema.parse({ version: 0, fotosSeleccionadas: null }).fotosSeleccionadas).toBeNull();
  });

  it('acepta excluir la licencia sanitaria y distingue la omisión en una solicitud parcial', () => {
    expect(SeleccionPdfInformeSchema.parse({ version: 0 })).toEqual({ version: 0 });
    expect(SeleccionPdfInformeSchema.parse({ version: 0, incluirLicenciaSanitaria: false }).incluirLicenciaSanitaria).toBe(false);
    expect(SeleccionPdfInformeSchema.safeParse({ version: 0, incluirLicenciaSanitaria: 'false' }).success).toBe(false);
  });

  it('rechaza tipos de anexo desconocidos, repetidos o un insumo dos veces', () => {
    const anexos = (a: unknown) => SeleccionPdfInformeSchema.safeParse({ version: 0, anexos: a }).success;
    expect(anexos([{ insumoId: INSUMO, incluidos: [] }])).toBe(true);
    expect(anexos([{ insumoId: INSUMO, incluidos: ['LICENCIA'] }])).toBe(false);
    expect(anexos([{ insumoId: INSUMO, incluidos: ['HOJA_MSDS', 'HOJA_MSDS'] }])).toBe(false);
    expect(anexos([{ insumoId: INSUMO, incluidos: [] }, { insumoId: INSUMO, incluidos: ['RESOLUCION'] }])).toBe(false);
    expect(anexos([{ insumoId: '', incluidos: [] }])).toBe(false);
  });

  it('describe lo que muestra la pantalla de selección', () => {
    const edicion = {
      version: 1,
      editable: true,
      motivoNoEditable: null,
      anexos: [{ insumoId: INSUMO, producto: 'Biothrine', registroDigesa: 'R-1', disponibles: ['FICHA_TECNICA', 'HOJA_MSDS'], incluidos: ['HOJA_MSDS'] }],
      fotos: {
        maximo: 20,
        personalizada: true,
        fotosSeleccionadas: [foto(2)],
        disponibles: [{ id: foto(2), tipo: 'PHOTO', etiqueta: 'Foto 2', capturadaEn: '2026-12-01T15:00:00.000Z', pendiente: false }],
      },
      cambios: [],
    };
    expect(EdicionSeleccionPdfInformeSchema.parse(edicion)).toEqual({ ...edicion, incluirLicenciaSanitaria: true });
    expect(EdicionSeleccionPdfInformeSchema.parse({ ...edicion, incluirLicenciaSanitaria: false }).incluirLicenciaSanitaria).toBe(false);
    expect(EdicionSeleccionPdfInformeSchema.safeParse({ ...edicion, anexos: [{ ...edicion.anexos[0], insumoId: null }] }).success).toBe(true);
  });
});
