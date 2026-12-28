import { describe, expect, it } from 'vitest';
import type { EdicionSeleccionPdfInforme } from '@gafer/contracts';
import {
  agregarFoto,
  formularioSeleccion,
  moverFoto,
  quitarFoto,
  restablecerFotos,
  solicitudDelFormulario,
  textoValorSeleccion,
} from './seleccion-pdf';

const INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';
const foto = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function edicion(parcial: Partial<EdicionSeleccionPdfInforme['fotos']> = {}): EdicionSeleccionPdfInforme {
  const disponibles = Array.from({ length: 22 }, (_, i) => ({
    id: foto(i + 1), tipo: 'PHOTO' as const, etiqueta: `Foto ${i + 1}`, capturadaEn: '2026-12-18T15:00:00.000Z', pendiente: false,
  }));
  return {
    version: 2,
    editable: true,
    motivoNoEditable: null,
    incluirLicenciaSanitaria: true,
    anexos: [
      { insumoId: INSUMO, producto: 'Cipermetrina', registroDigesa: 'D-1', disponibles: ['FICHA_TECNICA', 'HOJA_MSDS'], incluidos: ['FICHA_TECNICA', 'HOJA_MSDS'] },
      { insumoId: null, producto: 'Antiguo', registroDigesa: 'D-0', disponibles: ['FICHA_TECNICA'], incluidos: ['FICHA_TECNICA'] },
    ],
    fotos: { maximo: 20, personalizada: false, fotosSeleccionadas: disponibles.slice(0, 20).map((f) => f.id), disponibles, ...parcial },
    cambios: [],
  };
}

describe('Formulario de anexos y fotografías del PDF', () => {
  it('sin cambios no hay nada que enviar', () => {
    const e = edicion();
    expect(solicitudDelFormulario(formularioSeleccion(e), e)).toBeNull();
  });

  it('envía solo los insumos cuyos anexos cambian, en el orden del PDF', () => {
    const e = edicion();
    const f = formularioSeleccion(e);
    f.anexos[INSUMO] = ['HOJA_MSDS'];
    expect(solicitudDelFormulario(f, e)).toEqual({ version: 2, anexos: [{ insumoId: INSUMO, incluidos: ['HOJA_MSDS'] }] });
    f.anexos[INSUMO] = ['HOJA_MSDS', 'FICHA_TECNICA'];
    expect(solicitudDelFormulario(f, e)).toBeNull();
  });

  it('agrega hasta el máximo, quita y reordena las fotografías', () => {
    const e = edicion({ fotosSeleccionadas: [foto(1), foto(2)] });
    let f = formularioSeleccion(e);
    f = agregarFoto(f, foto(9), 20);
    expect(f.fotos).toEqual([foto(1), foto(2), foto(9)]);
    f = moverFoto(f, 2, -1);
    expect(f.fotos).toEqual([foto(1), foto(9), foto(2)]);
    expect(moverFoto(f, 0, -1).fotos).toEqual(f.fotos);
    f = quitarFoto(f, foto(1));
    expect(solicitudDelFormulario(f, e)).toEqual({ version: 2, fotosSeleccionadas: [foto(9), foto(2)] });
    const lleno = formularioSeleccion(edicion());
    expect(agregarFoto(lleno, foto(21), 20).fotos).toHaveLength(20);
  });

  it('restablecer vuelve al orden de captura: envía null solo si había una selección guardada', () => {
    const elegida = edicion({ personalizada: true, fotosSeleccionadas: [foto(3)] });
    const f = restablecerFotos(formularioSeleccion(elegida), elegida);
    expect(f.fotos).toEqual(elegida.fotos.disponibles.slice(0, 20).map((x) => x.id));
    expect(solicitudDelFormulario(f, elegida)).toEqual({ version: 2, fotosSeleccionadas: null });

    const porDefecto = edicion();
    expect(solicitudDelFormulario(restablecerFotos(formularioSeleccion(porDefecto), porDefecto), porDefecto)).toBeNull();
    // Tocar la lista después de restablecer vuelve a ser una selección.
    expect(solicitudDelFormulario(quitarFoto(f, foto(1)), elegida)?.fotosSeleccionadas).toHaveLength(19);
  });

  it('describe los cambios de la auditoría en palabras', () => {
    expect(textoValorSeleccion('anexos', { insumoId: INSUMO, producto: 'Cipermetrina', incluidos: ['FICHA_TECNICA', 'HOJA_MSDS'] }))
      .toBe('Cipermetrina: Ficha técnica, Hoja de seguridad (MSDS)');
    expect(textoValorSeleccion('anexos', { insumoId: INSUMO, producto: 'Cipermetrina', incluidos: [] })).toBe('Cipermetrina: ninguno');
    expect(textoValorSeleccion('fotosSeleccionadas', [{ id: foto(3), etiqueta: 'Foto 3' }, { id: foto(1), etiqueta: 'Foto 1' }]))
      .toBe('Foto 3, Foto 1');
    expect(textoValorSeleccion('fotosSeleccionadas', [])).toBe('ninguna');
  });
});
