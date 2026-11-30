import { Inspeccion } from './inspeccion';

describe('Inspeccion', () => {
  it('arranca en BORRADOR', () => {
    const inspeccion = new Inspeccion('i1', 's1');
    expect(inspeccion.getEstado()).toBe('BORRADOR');
  });

  it('pasa a CERRADO al cerrar', () => {
    const inspeccion = new Inspeccion('i1', 's1');
    inspeccion.cerrar();
    expect(inspeccion.getEstado()).toBe('CERRADO');
  });

  it('no permite cerrar una inspección ya cerrada', () => {
    const inspeccion = new Inspeccion('i1', 's1');
    inspeccion.cerrar();
    expect(() => inspeccion.cerrar()).toThrow('La inspección ya está cerrada');
  });

  describe('participantes', () => {
    const tecnico = { id: 't1', nombre: 'Juan Perez' };

    it('agrega un técnico participante una sola vez', () => {
      const inspeccion = new Inspeccion('i1', 's1');
      expect(inspeccion.agregarParticipante(tecnico)).toBe(true);
      expect(inspeccion.agregarParticipante(tecnico)).toBe(false);
      expect(inspeccion.tecnicosParticipantes).toEqual([tecnico]);
      expect(inspeccion.participa('t1')).toBe(true);
      expect(inspeccion.participa('t2')).toBe(false);
    });

    it('no agrega participantes a una inspección cerrada', () => {
      const inspeccion = new Inspeccion('i1', 's1');
      inspeccion.cerrar();
      expect(() => inspeccion.agregarParticipante(tecnico)).toThrow('cerrada');
    });
  });
});
