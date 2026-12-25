import { describe, it, expect, vi } from 'vitest';
import { cargarEtiquetasFormulario, etiquetasCebo, useEtiquetasFormulario } from './etiquetas-formulario';

describe('Etiquetas de tipos de cebo (§13)', () => {
  it('sin descarga usa las de fábrica; con descarga, las editadas', () => {
    expect(etiquetasCebo(null).BLOQUE_5G).toBe('Bloque de 5 g');
    const editadas = etiquetasCebo([{ id: 'tipos-cebo', titulo: 'T', opciones: [{ codigo: 'PELLETS', etiqueta: 'Pellet granulado' }] }]);
    expect(editadas.PELLETS).toBe('Pellet granulado');
    expect(editadas.PASTA).toBe('Pasta');
  });

  it('carga la copia descargada en el almacén compartido', async () => {
    const etiquetas = [{ id: 'tipos-cebo' as const, titulo: 'T', opciones: [{ codigo: 'PASTA', etiqueta: 'Pasta fresca' }] }];
    await cargarEtiquetasFormulario({ obtener: vi.fn(async () => ({ etiquetas, camposPersonalizados: [] })) });
    expect(useEtiquetasFormulario.getState().etiquetas).toEqual(etiquetas);
    await cargarEtiquetasFormulario({ obtener: vi.fn(async () => Promise.reject(new Error('sin base'))) });
    expect(useEtiquetasFormulario.getState().etiquetas).toEqual(etiquetas);
  });
});
