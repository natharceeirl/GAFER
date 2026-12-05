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

  describe('devuelta al técnico (OBSERVADO, GAF-48)', () => {
    const observada = () =>
      new Inspeccion({
        id: 'i1',
        servicioId: 's1',
        codigoInspeccion: 'INSP-1',
        fechaEjecucion: '2026-12-01',
        estado: 'OBSERVADO',
        versionSync: 3,
        tecnicosParticipantes: [{ id: 't1', nombre: 'Juan Perez' }],
        snapshotCatalogos: { insumos: [] },
      });

    it('es editable como un borrador; cerrada no lo es', () => {
      expect(observada().esEditable()).toBe(true);
      expect(new Inspeccion('i2', 's1').esEditable()).toBe(true);
      const cerrada = new Inspeccion('i3', 's1');
      cerrada.cerrar();
      expect(cerrada.esEditable()).toBe(false);
    });

    it('se vuelve a cerrar con el snapshot corregido y sube su versión', () => {
      const inspeccion = observada();
      inspeccion.cerrar({ insumos: ['corregido'] });
      expect(inspeccion.getEstado()).toBe('CERRADO');
      expect(inspeccion.getSnapshot()).toEqual({ insumos: ['corregido'] });
      expect(inspeccion.getVersionSync()).toBe(4);
    });

    it('conserva a sus participantes y admite que se una otro técnico', () => {
      const inspeccion = observada();
      expect(inspeccion.agregarParticipante({ id: 't2', nombre: 'Ana Rojas' })).toBe(true);
      expect(inspeccion.tecnicosParticipantes.map((t) => t.id)).toEqual(['t1', 't2']);
    });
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

describe('Inspeccion: fecha de ejecución', () => {
  afterEach(() => jest.useRealTimers());

  it('una inspección nueva toma el día de Lima, no el de UTC (23:41 en Lima ya es el día siguiente en UTC)', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-05T04:41:00Z'));
    expect(new Inspeccion('insp-1', 'servicio-1').fechaEjecucion).toBe('2026-12-04');
  });
});
