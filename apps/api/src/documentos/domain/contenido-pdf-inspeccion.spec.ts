import {
  equiposDesdeSnapshot,
  insumosDeCatalogoSinRepetir,
  insumosDesdeSnapshot,
  observacionesDesdeRegistro,
  personalDesdeInspeccion,
} from './contenido-pdf-inspeccion';

const insumoCongelado = {
  insumoId: 'ins-1',
  nombreHistorico: 'Producto Demo 10 EC',
  principioActivo: 'Activo demo',
  presentacion: 'LIQUIDO',
  unidadMedida: 'L',
  registroDigesa: 'RD-DEMO-0001',
  concentracion: '10%',
  categoriaToxicologica: 'III',
  antidoto: 'Tratamiento sintomático (demo)',
  periodoReingreso: '4 horas',
  dosisAplicada: '10 ml/L',
  lote: 'L-DEMO-1',
  vencimiento: '2027-04-30',
  cantidadUtilizada: 2.5,
  unidad: 'ml',
  zonas: 'Almacén y perímetro',
};

describe('Contenido del PDF desde la inspección vinculada (GAF-107, GAF-108)', () => {
  describe('insumosDesdeSnapshot', () => {
    it('usa el nombre y la ficha congelados al cierre y lo registrado en campo', () => {
      expect(insumosDesdeSnapshot({ insumos: [insumoCongelado] })).toEqual([
        {
          producto: 'Producto Demo 10 EC',
          principioActivo: 'Activo demo',
          registroDigesa: 'RD-DEMO-0001',
          concentracion: '10%',
          presentacion: 'LIQUIDO',
          categoriaToxicologica: 'III',
          antidoto: 'Tratamiento sintomático (demo)',
          periodoReingreso: '4 horas',
          lote: 'L-DEMO-1',
          vencimiento: '2027-04-30',
          cantidad: '2.5 ml',
          zonas: 'Almacén y perímetro',
        },
      ]);
    });

    it('sin unidad registrada usa la unidad de medida congelada; lo no registrado llega nulo', () => {
      const { unidad, vencimiento, zonas, ...sinCampo } = insumoCongelado;
      void unidad;
      void vencimiento;
      void zonas;
      expect(insumosDesdeSnapshot({ insumos: [sinCampo] })[0]).toMatchObject({ cantidad: '2.5 L', vencimiento: null, zonas: null });
    });

    it('un snapshot anterior sin la ficha de seguridad la completa con la ficha del catálogo, solo esos campos', () => {
      const { categoriaToxicologica, antidoto, periodoReingreso, ...antiguo } = insumoCongelado;
      void categoriaToxicologica;
      void antidoto;
      void periodoReingreso;
      const fichas = new Map([['ins-1', { categoriaToxicologica: 'II', antidoto: 'Atropina (demo)', periodoReingreso: '12 horas' }]]);
      expect(insumosDesdeSnapshot({ insumos: [antiguo] }, fichas)[0]).toMatchObject({
        producto: 'Producto Demo 10 EC',
        categoriaToxicologica: 'II',
        antidoto: 'Atropina (demo)',
        periodoReingreso: '12 horas',
      });
      expect(insumosDesdeSnapshot({ insumos: [antiguo] })[0]).toMatchObject({ categoriaToxicologica: null, antidoto: null, periodoReingreso: null });
    });

    it('sin insumos registrados (o snapshot vacío) devuelve una lista vacía', () => {
      expect(insumosDesdeSnapshot({})).toEqual([]);
      expect(insumosDesdeSnapshot({ insumos: [] })).toEqual([]);
      expect(insumosDesdeSnapshot({ insumos: 'basura' })).toEqual([]);
    });
  });

  it('equiposDesdeSnapshot: los equipos usados, con el nombre congelado', () => {
    expect(equiposDesdeSnapshot({ equipos: [{ equipoId: 'e1', nombre: 'Nebulizadora demo', codigoInterno: 'EQ-DEMO-1' }] })).toEqual([
      'Nebulizadora demo (EQ-DEMO-1)',
    ]);
    expect(equiposDesdeSnapshot({})).toEqual([]);
  });

  describe('personalDesdeInspeccion', () => {
    it('prefiere el personal congelado al cierre, con su cargo', () => {
      const snapshot = { personal: [{ personalId: 'p1', nombreCompleto: 'Técnico Demo Uno', cargo: 'TECNICO_OPERADOR' }] };
      expect(personalDesdeInspeccion(snapshot, [{ id: 'p1', nombre: 'Otro nombre' }])).toEqual([
        { nombre: 'Técnico Demo Uno', cargo: 'TECNICO_OPERADOR' },
      ]);
    });

    it('sin personal congelado usa los técnicos participantes', () => {
      expect(personalDesdeInspeccion({ personal: [] }, [{ id: 'p1', nombre: 'Técnico Demo Uno' }])).toEqual([
        { nombre: 'Técnico Demo Uno', cargo: 'TECNICO_OPERADOR' },
      ]);
      expect(personalDesdeInspeccion({}, [])).toEqual([]);
    });
  });

  it('insumosDeCatalogoSinRepetir: un insumo autorizado por dos servicios aparece una sola vez', () => {
    const a = { id: 'ins-1', producto: 'A' };
    const b = { id: 'ins-2', producto: 'B' };
    expect(insumosDeCatalogoSinRepetir([[a, b], [a]])).toEqual([a, b]);
  });

  describe('observacionesDesdeRegistro (GAF-109)', () => {
    it('acta DRT: observaciones del cliente y resultados/recomendaciones, tal como se registraron', () => {
      expect(
        observacionesDesdeRegistro('REGISTRO_SERVICIO_DRT', { observacionesCliente: ' Texto del cliente ', resultadosRecomendaciones: 'Mantener orden' }),
      ).toEqual({ observaciones: ['Texto del cliente'], recomendaciones: ['Mantener orden'] });
    });

    it('formulario de campo: observaciones elegidas más la libre, y recomendaciones', () => {
      expect(
        observacionesDesdeRegistro('REGISTRO_SERVICIO_CAMPO', {
          observaciones: ['Acceso normal', ''],
          observacionesLibre: 'Nota libre',
          recomendaciones: ['Reparar puertas'],
        }),
      ).toEqual({ observaciones: ['Acceso normal', 'Nota libre'], recomendaciones: ['Reparar puertas'] });
    });

    it('formulario de campo con textos libres (copiados por valor del catálogo) en vez de listas', () => {
      expect(
        observacionesDesdeRegistro('REGISTRO_SERVICIO_CAMPO', { observaciones: 'Texto copiado del catálogo', recomendaciones: 'Recomendación editada' }),
      ).toEqual({ observaciones: ['Texto copiado del catálogo'], recomendaciones: ['Recomendación editada'] });
    });

    it('sin registro o con campos vacíos devuelve listas vacías', () => {
      const vacio = { observaciones: [], recomendaciones: [] };
      expect(observacionesDesdeRegistro(null, null)).toEqual(vacio);
      expect(observacionesDesdeRegistro('REGISTRO_SERVICIO_DRT', { observacionesCliente: '', resultadosRecomendaciones: '  ' })).toEqual(vacio);
      expect(observacionesDesdeRegistro('REGISTRO_SERVICIO_CAMPO', { observaciones: 42, recomendaciones: [null] })).toEqual(vacio);
    });
  });
});
