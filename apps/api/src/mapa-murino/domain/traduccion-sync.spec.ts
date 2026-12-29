import { EstacionEnMapa } from './mapa';
import { acumularEstaciones, PlanoParaSync, traducirAlMapa } from './traduccion-sync';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const E1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const E2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const NUEVO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const inspeccionSinConsumo = {
  tipoCebo: 'BLOQUE_10G',
  cantidadGramos: 20,
  lote: 'L-1',
  vencimiento: '2027-01-01',
  huboConsumo: false,
  estadoFisico: 'BUENAS_CONDICIONES',
  cantidadReposicion: 0,
};

function enMapa(id: string, numero: number, planoId: string, posicion = { x: 10 * numero, y: 10 }): EstacionEnMapa {
  return {
    estacion: { id, numero, tipoEstacion: 'CEBO_RATICIDA', colorIcono: 'VERDE', colorAura: 'SIN_COLOR' },
    planoId,
    posicion,
    reubicadaDesde: null,
    instaladaEnVisita: false,
    reubicaciones: [],
    historial: [],
    consumosSeguidos: 0,
  };
}

const plano = (id: string, previo: EstacionEnMapa[] = [], nombre = `Plano ${id.slice(0, 2)}`): PlanoParaSync => ({
  id,
  nombre,
  previo,
  registradas: previo.map((e) => ({ id: e.estacion.id, numero: e.estacion.numero, tipoEstacion: e.estacion.tipoEstacion })),
});

const op = (payload: Record<string, unknown>, tipo = 'REGISTRO_ESTACION') => ({ tipo, payload });
const nuevoId = () => NUEVO;

describe('acumularEstaciones (GAF-62)', () => {
  it('fusiona en orden las operaciones de cada estación: el último valor de cada campo prevalece', () => {
    const r = acumularEstaciones([
      op({ numeroEstacion: 1, huboConsumo: false, lote: 'L-1' }),
      op({ numeroEstacion: 2, huboConsumo: false }),
      op({ numeroEstacion: 1, huboConsumo: true }, 'ACTUALIZACION_ESTACION'),
    ]);
    expect([...r.keys()]).toEqual(['|1', '|2']);
    expect(r.get('|1')).toMatchObject({ numeroEstacion: 1, huboConsumo: true, lote: 'L-1' });
  });

  it('ignora operaciones que no son de estación y payloads sin número de estación', () => {
    const r = acumularEstaciones([
      op({ numeroEstacion: 1, observaciones: 'x' }, 'REGISTRO_OBSERVACIONES'),
      op({ huboConsumo: true }),
      op({ numeroEstacion: 'dos' }),
    ]);
    expect(r.size).toBe(0);
  });

  it('no arrastra campos técnicos de la auditoría (operationId, clienteTimestamp)', () => {
    const r = acumularEstaciones([op({ numeroEstacion: 1, operationId: 'x', clienteTimestamp: 'y' })]);
    expect(r.get('|1')).toEqual({ numeroEstacion: 1 });
  });
});

describe('acumularEstaciones: numeración por plano', () => {
  it('mantiene separadas dos estaciones con el mismo número en planos distintos', () => {
    const r = acumularEstaciones([
      op({ numeroEstacion: 1, planoId: P1, lote: 'A' }),
      op({ numeroEstacion: 1, planoId: P2, lote: 'B' }),
    ]);
    expect(r.size).toBe(2);
    expect(r.get(`${P1}|1`)).toMatchObject({ lote: 'A' });
    expect(r.get(`${P2}|1`)).toMatchObject({ lote: 'B' });
  });

  it('una operación sin planoId se suma a la única estación con ese número', () => {
    const r = acumularEstaciones([op({ numeroEstacion: 1, planoId: P1, lote: 'A' }), op({ numeroEstacion: 1, huboConsumo: true }, 'ACTUALIZACION_ESTACION')]);
    expect(r.size).toBe(1);
    expect(r.get(`${P1}|1`)).toMatchObject({ lote: 'A', huboConsumo: true });
  });
});

describe('traducirAlMapa (GAF-62)', () => {
  it('con planoId, el mismo número en dos planos proyecta las dos estaciones', () => {
    const estaciones = acumularEstaciones([
      op({ numeroEstacion: 1, planoId: P1, posicion: { x: 5, y: 6 }, tipoEstacion: 'CEBO_RATICIDA', esInstalacion: true }),
      op({ numeroEstacion: 1, planoId: P2, posicion: { x: 7, y: 8 }, tipoEstacion: 'CEBO_RATICIDA', esInstalacion: true }),
    ]);
    const r = traducirAlMapa(estaciones, [plano(P1), plano(P2)], nuevoId);
    expect(r.tipo).toBe('LISTA');
    if (r.tipo === 'LISTA') {
      expect(r.porPlano.map((g) => [g.planoId, g.estaciones.map((e) => e.numero)])).toEqual([[P1, [1]], [P2, [1]]]);
    }
  });

  it('sin planoId y con el número presente en dos planos queda pendiente, sin fusión', () => {
    const estaciones = acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo })]);
    const r = traducirAlMapa(estaciones, [plano(P1, [enMapa(E1, 1, P1)]), plano(P2, [enMapa(E2, 1, P2)])], nuevoId);
    expect(r.tipo).toBe('PENDIENTE');
    if (r.tipo === 'PENDIENTE') expect(r.motivos.join(' ')).toMatch(/estación 1 existe en 2 planos.*planoId/);
  });

  it('con planoId y posicion instala la estación nueva en ese plano', () => {
    const estaciones = acumularEstaciones([
      op({ numeroEstacion: 1, estacionId: E1, planoId: P2, posicion: { x: 5, y: 6 }, tipoEstacion: 'TRAMPA_MECANICA', esInstalacion: true }),
    ]);
    const r = traducirAlMapa(estaciones, [plano(P1), plano(P2)], nuevoId);
    expect(r).toEqual({
      tipo: 'LISTA',
      porPlano: [
        {
          planoId: P2,
          estaciones: [
            {
              estacionId: E1,
              numero: 1,
              tipoEstacion: 'TRAMPA_MECANICA',
              tipoDispositivo: 'TRAMPA_SIN_ESPECIFICAR',
              posicion: { x: 5, y: 6 },
              instalada: true,
              reubicada: false,
              inspeccion: null,
            },
          ],
        },
      ],
    });
  });

  it('sin plano, en un proyecto con un solo plano, usa ese plano y la posición que la estación ya tiene', () => {
    const estaciones = acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo })]);
    const r = traducirAlMapa(estaciones, [plano(P1, [enMapa(E1, 1, P1, { x: 40, y: 50 })])], nuevoId);
    expect(r).toEqual({
      tipo: 'LISTA',
      porPlano: [
        {
          planoId: P1,
          estaciones: [
            {
              estacionId: E1,
              numero: 1,
              tipoEstacion: 'CEBO_RATICIDA',
              tipoDispositivo: 'CEBO_RATICIDA',
              posicion: { x: 40, y: 50 },
              instalada: false,
              reubicada: false,
              inspeccion: {
                tipoCebo: 'BLOQUE_10G',
                cantidadGramos: 20,
                lote: 'L-1',
                vencimiento: '2027-01-01',
                huboConsumo: false,
                estadoFisico: 'BUENAS_CONDICIONES',
                cantidadRepuesta: 0,
              },
            },
          ],
        },
      ],
    });
  });

  it('lleva las observaciones del técnico a la inspección de la estación (§5.6); vacías no se guardan', () => {
    const conNota = traducirAlMapa(
      acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo, observaciones: '  Caja con humedad ' })]),
      [plano(P1, [enMapa(E1, 1, P1)])],
      nuevoId,
    );
    const sinNota = traducirAlMapa(
      acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo, observaciones: '   ' })]),
      [plano(P1, [enMapa(E1, 1, P1)])],
      nuevoId,
    );
    if (conNota.tipo !== 'LISTA' || sinNota.tipo !== 'LISTA') throw new Error('se esperaba LISTA');
    expect(conNota.porPlano[0].estaciones[0].inspeccion?.observaciones).toBe('Caja con humedad');
    expect(sinNota.porPlano[0].estaciones[0].inspeccion).not.toHaveProperty('observaciones');
  });

  it('sin plano, ubica la estación en el único plano donde su número está activo', () => {
    const estaciones = acumularEstaciones([op({ numeroEstacion: 2, ...inspeccionSinConsumo })]);
    const r = traducirAlMapa(estaciones, [plano(P1, [enMapa(E1, 1, P1)]), plano(P2, [enMapa(E2, 2, P2)])], nuevoId);
    expect(r.tipo).toBe('LISTA');
    if (r.tipo === 'LISTA') expect(r.porPlano.map((g) => g.planoId)).toEqual([P2]);
  });

  it('sin plano y con varios planos posibles queda pendiente con un motivo visible', () => {
    const estaciones = acumularEstaciones([op({ numeroEstacion: 7, esInstalacion: true, posicion: { x: 1, y: 1 }, tipoEstacion: 'CEBO_RATICIDA' })]);
    const r = traducirAlMapa(estaciones, [plano(P1), plano(P2)], nuevoId);
    expect(r.tipo).toBe('PENDIENTE');
    if (r.tipo === 'PENDIENTE') expect(r.motivos.join(' ')).toMatch(/estación 7.*2 planos.*planoId/);
  });

  it('un proyecto sin planos deja el mapa pendiente', () => {
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 1 })]), [], nuevoId);
    expect(r).toEqual({ tipo: 'PENDIENTE', motivos: [expect.stringContaining('no tiene planos')] });
  });

  it('un planoId que no es del proyecto queda pendiente', () => {
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 1, planoId: P2 })]), [plano(P1)], nuevoId);
    expect(r.tipo).toBe('PENDIENTE');
    if (r.tipo === 'PENDIENTE') expect(r.motivos[0]).toContain('no es del proyecto');
  });

  it('no inventa posiciones: una estación nueva sin posición queda pendiente', () => {
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 1, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA' })]), [plano(P1)], nuevoId);
    expect(r.tipo).toBe('PENDIENTE');
    if (r.tipo === 'PENDIENTE') expect(r.motivos[0]).toContain('posición');
  });

  it('una estación nueva sin tipo de estación queda pendiente', () => {
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 1, esInstalacion: true, posicion: { x: 1, y: 1 } })]), [plano(P1)], nuevoId);
    expect(r.tipo).toBe('PENDIENTE');
    if (r.tipo === 'PENDIENTE') expect(r.motivos[0]).toContain('tipoDispositivo');
  });
});

describe('traducirAlMapa · GAF-102 tipo de dispositivo y estado de la planilla', () => {
  const entradaDe = (r: ReturnType<typeof traducirAlMapa>) => (r.tipo === 'LISTA' ? r.porPlano[0].estaciones[0] : null);

  it('instala con el tipo de dispositivo que eligió el técnico, sin necesitar la forma', () => {
    const r = traducirAlMapa(
      acumularEstaciones([op({ numeroEstacion: 1, esInstalacion: true, posicion: { x: 1, y: 1 }, tipoDispositivo: 'TRAMPA_GOMA' })]),
      [plano(P1)],
      nuevoId,
    );
    expect(entradaDe(r)).toMatchObject({ tipoDispositivo: 'TRAMPA_GOMA', tipoEstacion: 'TRAMPA_MECANICA', instalada: true });
  });

  it('una app anterior que instala con la forma sigue funcionando', () => {
    const r = traducirAlMapa(
      acumularEstaciones([op({ numeroEstacion: 1, esInstalacion: true, posicion: { x: 1, y: 1 }, tipoEstacion: 'CEBO_RATICIDA' })]),
      [plano(P1)],
      nuevoId,
    );
    expect(entradaDe(r)).toMatchObject({ tipoDispositivo: 'CEBO_RATICIDA', tipoEstacion: 'CEBO_RATICIDA' });
  });

  it('sin tipo declarado conserva el tipo de dispositivo que la estación ya tenía', () => {
    const previa = enMapa(E1, 1, P1);
    previa.estacion = { ...previa.estacion, tipoEstacion: 'TRAMPA_MECANICA', tipoDispositivo: 'TRAMPA_CAPTURA' };
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo })]), [plano(P1, [previa])], nuevoId);
    expect(entradaDe(r)).toMatchObject({ tipoDispositivo: 'TRAMPA_CAPTURA', tipoEstacion: 'TRAMPA_MECANICA' });
  });

  it('el técnico puede cambiar el tipo de una estación ya instalada', () => {
    const r = traducirAlMapa(
      acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo, tipoDispositivo: 'TRAMPA_GOLPE' })]),
      [plano(P1, [enMapa(E1, 1, P1)])],
      nuevoId,
    );
    expect(entradaDe(r)).toMatchObject({ tipoDispositivo: 'TRAMPA_GOLPE', tipoEstacion: 'TRAMPA_MECANICA' });
  });

  it('una estación retirada que vuelve a instalarse con su número toma el tipo que tenía registrado', () => {
    const p = plano(P1);
    p.registradas.push({ id: E2, numero: 2, tipoEstacion: 'TRAMPA_MECANICA', tipoDispositivo: 'TRAMPA_GOMA' });
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 2, esInstalacion: true, posicion: { x: 1, y: 2 } })]), [p], nuevoId);
    expect(entradaDe(r)).toMatchObject({ estacionId: E2, tipoDispositivo: 'TRAMPA_GOMA' });
  });

  it('lleva el estado de la planilla a la inspección (sin acceso o extraviada = sin inspección en la leyenda)', () => {
    const r = traducirAlMapa(
      acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo, estadoEstacion: 'SIN_ACCESO' })]),
      [plano(P1, [enMapa(E1, 1, P1)])],
      nuevoId,
    );
    expect(entradaDe(r)?.inspeccion).toMatchObject({ estadoEstacion: 'SIN_ACCESO' });
  });

  it.each(['SIN_ACCESO', 'EXTRAVIADA'] as const)('%s: nadie la vio, así que no exige cebo ni estado físico', (estadoEstacion) => {
    const r = traducirAlMapa(
      acumularEstaciones([op({ numeroEstacion: 1, huboConsumo: false, estadoEstacion, observaciones: 'Candado' })]),
      [plano(P1, [enMapa(E1, 1, P1)])],
      nuevoId,
    );
    expect(r.tipo).toBe('LISTA');
    expect(entradaDe(r)?.inspeccion).toMatchObject({ estadoEstacion });
    expect(entradaDe(r)?.inspeccion?.estadoFisico).toBeUndefined();
  });

  it('una app anterior sin estado de planilla no lo inventa', () => {
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo })]), [plano(P1, [enMapa(E1, 1, P1)])], nuevoId);
    expect(entradaDe(r)?.inspeccion).not.toHaveProperty('estadoEstacion');
  });

  it('una estación ya instalada sin los datos de la inspección queda pendiente y dice cuáles faltan', () => {
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 1, huboConsumo: true })]), [plano(P1, [enMapa(E1, 1, P1)])], nuevoId);
    expect(r.tipo).toBe('PENDIENTE');
    if (r.tipo === 'PENDIENTE') expect(r.motivos[0]).toMatch(/estación 1.*tipoCebo/);
  });

  describe('trampas sin cebo', () => {
    const trampa = (tipoDispositivo: string) => {
      const previa = enMapa(E1, 1, P1);
      previa.estacion = { ...previa.estacion, tipoEstacion: 'TRAMPA_MECANICA', tipoDispositivo: tipoDispositivo as never };
      return [plano(P1, [previa])];
    };

    it.each(['TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA', 'TRAMPA_SIN_ESPECIFICAR'])(
      'una %s sin tipo de cebo, gramos, lote ni vencimiento se lleva al mapa con su captura',
      (tipo) => {
        const r = traducirAlMapa(
          acumularEstaciones([op({ numeroEstacion: 1, huboConsumo: true, estadoFisico: 'BUENAS_CONDICIONES', estadoEstacion: 'CON_CONSUMO' })]),
          trampa(tipo),
          nuevoId,
        );
        expect(r.tipo).toBe('LISTA');
        expect(entradaDe(r)?.inspeccion).toEqual({ huboConsumo: true, estadoFisico: 'BUENAS_CONDICIONES', estadoEstacion: 'CON_CONSUMO' });
      },
    );

    it('guarda la causa de las malas condiciones (§5.1) y la descarta si la estación está en buenas condiciones', () => {
      const conCausa = traducirAlMapa(
        acumularEstaciones([op({ numeroEstacion: 1, huboConsumo: false, estadoFisico: 'MALAS_CONDICIONES', causaEstadoFisico: ' Agua ' })]),
        trampa('TRAMPA_GOMA'),
        nuevoId,
      );
      expect(entradaDe(conCausa)?.inspeccion).toMatchObject({ estadoFisico: 'MALAS_CONDICIONES', causaEstadoFisico: 'Agua' });
      const buenas = traducirAlMapa(
        acumularEstaciones([op({ numeroEstacion: 1, huboConsumo: false, estadoFisico: 'BUENAS_CONDICIONES', causaEstadoFisico: 'Agua' })]),
        trampa('TRAMPA_GOMA'),
        nuevoId,
      );
      expect(entradaDe(buenas)?.inspeccion).not.toHaveProperty('causaEstadoFisico');
    });

    it('una trampa conserva el atrayente si el técnico lo indicó; lote y cebo en blanco no se guardan', () => {
      const r = traducirAlMapa(
        acumularEstaciones([op({ numeroEstacion: 1, huboConsumo: false, tipoCebo: 'PASTA', lote: ' ', cantidadGramos: 0 })]),
        trampa('TRAMPA_GOMA'),
        nuevoId,
      );
      expect(entradaDe(r)?.inspeccion).toMatchObject({ tipoCebo: 'PASTA', cantidadGramos: 0 });
      expect(entradaDe(r)?.inspeccion).not.toHaveProperty('lote');
    });

    it('una trampa elegida en esta visita sobre un cebo raticida tampoco exige cebo', () => {
      const r = traducirAlMapa(
        acumularEstaciones([op({ numeroEstacion: 1, huboConsumo: false, tipoDispositivo: 'TRAMPA_GOLPE' })]),
        [plano(P1, [enMapa(E1, 1, P1)])],
        nuevoId,
      );
      expect(r.tipo).toBe('LISTA');
    });

    it('el cebo raticida sigue exigiendo tipo de cebo, gramos, lote y vencimiento (un lote en blanco no cuenta)', () => {
      const r = traducirAlMapa(
        acumularEstaciones([op({ numeroEstacion: 1, huboConsumo: false, tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: '  ' })]),
        [plano(P1, [enMapa(E1, 1, P1)])],
        nuevoId,
      );
      expect(r.tipo).toBe('PENDIENTE');
      if (r.tipo === 'PENDIENTE') expect(r.motivos[0]).toBe('Faltan datos de la inspección de la estación 1: lote, vencimiento');
    });
  });

  it('un lote parcial no retira estaciones: si falta alguna del plano queda pendiente', () => {
    const previo = [enMapa(E1, 1, P1), enMapa(E2, 2, P1)];
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo })]), [plano(P1, previo, 'Patio')], nuevoId);
    expect(r.tipo).toBe('PENDIENTE');
    if (r.tipo === 'PENDIENTE') expect(r.motivos[0]).toMatch(/Faltan.*2.*Patio/);
  });

  it('una estación declarada retirada cuenta como recibida y no se registra', () => {
    const previo = [enMapa(E1, 1, P1), enMapa(E2, 2, P1)];
    const estaciones = acumularEstaciones([op({ numeroEstacion: 1, ...inspeccionSinConsumo }), op({ numeroEstacion: 2, retirada: true })]);
    const r = traducirAlMapa(estaciones, [plano(P1, previo)], nuevoId);
    expect(r.tipo).toBe('LISTA');
    if (r.tipo === 'LISTA') expect(r.porPlano[0].estaciones.map((e) => e.numero)).toEqual([1]);
  });

  it('marca reubicada cuando la posición enviada difiere de la que tenía', () => {
    const estaciones = acumularEstaciones([op({ numeroEstacion: 1, posicion: { x: 300, y: 200 }, ...inspeccionSinConsumo })]);
    const r = traducirAlMapa(estaciones, [plano(P1, [enMapa(E1, 1, P1)])], nuevoId);
    expect(r.tipo).toBe('LISTA');
    if (r.tipo === 'LISTA') expect(r.porPlano[0].estaciones[0]).toMatchObject({ reubicada: true, posicion: { x: 300, y: 200 } });
  });

  it('reusa el id que la estación ya tiene en el plano y genera uno solo si es realmente nueva', () => {
    const instalar = (numero: number) => op({ numeroEstacion: numero, esInstalacion: true, posicion: { x: 1, y: numero }, tipoEstacion: 'CEBO_RATICIDA' });
    const p = plano(P1);
    p.registradas.push({ id: E2, numero: 2, tipoEstacion: 'CEBO_RATICIDA' });
    const r = traducirAlMapa(acumularEstaciones([instalar(1), instalar(2)]), [p], nuevoId);
    expect(r.tipo).toBe('LISTA');
    if (r.tipo === 'LISTA') expect(r.porPlano[0].estaciones.map((e) => e.estacionId)).toEqual([NUEVO, E2]);
  });

  it('un estacionId que no coincide con el de la estación del plano queda pendiente', () => {
    const r = traducirAlMapa(acumularEstaciones([op({ numeroEstacion: 1, estacionId: E2, ...inspeccionSinConsumo })]), [plano(P1, [enMapa(E1, 1, P1)])], nuevoId);
    expect(r.tipo).toBe('PENDIENTE');
    if (r.tipo === 'PENDIENTE') expect(r.motivos[0]).toContain('otro identificador');
  });

  it('con consumo lleva porcentaje y reposición a la inspección del mapa', () => {
    const estaciones = acumularEstaciones([
      op({ numeroEstacion: 1, ...inspeccionSinConsumo, huboConsumo: true, porcentajeConsumo: 50, cantidadReposicion: 10, estadoFisico: undefined }),
    ]);
    const r = traducirAlMapa(estaciones, [plano(P1, [enMapa(E1, 1, P1)])], nuevoId);
    expect(r.tipo).toBe('LISTA');
    if (r.tipo === 'LISTA') {
      expect(r.porPlano[0].estaciones[0].inspeccion).toEqual({
        tipoCebo: 'BLOQUE_10G',
        cantidadGramos: 20,
        lote: 'L-1',
        vencimiento: '2027-01-01',
        huboConsumo: true,
        porcentajeConsumo: 50,
        cantidadReposicion: 10,
      });
    }
  });

  it('con posicionEnImagen y sin posicion deriva {x: round(px*1000), y: round(py*1000)} y recoge la ubicación en imagen', () => {
    const estaciones = acumularEstaciones([
      op({ numeroEstacion: 1, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', posicionEnImagen: { x: 0.2564, y: 0.7512 } }),
    ]);
    const r = traducirAlMapa(estaciones, [plano(P1)], nuevoId);
    expect(r.tipo).toBe('LISTA');
    if (r.tipo === 'LISTA') {
      expect(r.porPlano[0].estaciones[0]).toMatchObject({ estacionId: NUEVO, posicion: { x: 256, y: 751 }, instalada: true, reubicada: false });
      expect(r.porPlano[0].ubicacionesEnImagen).toEqual([{ estacionId: NUEVO, posicion: { x: 0.2564, y: 0.7512 } }]);
    }
  });

  it('detecta reubicación cuando cambia posicionEnImagen sin enviar posicion', () => {
    const estaciones = acumularEstaciones([
      op({ numeroEstacion: 1, posicionEnImagen: { x: 0.8, y: 0.6 }, ...inspeccionSinConsumo }),
    ]);
    const r = traducirAlMapa(estaciones, [plano(P1, [enMapa(E1, 1, P1, { x: 250, y: 500 })])], nuevoId);
    expect(r.tipo).toBe('LISTA');
    if (r.tipo === 'LISTA') {
      expect(r.porPlano[0].estaciones[0]).toMatchObject({ reubicada: true, posicion: { x: 800, y: 600 } });
      expect(r.porPlano[0].ubicacionesEnImagen).toEqual([{ estacionId: E1, posicion: { x: 0.8, y: 0.6 } }]);
    }
  });

  it('una estación movida solo en la web (imagen) no queda reubicada al volver la app con esa misma ubicación', () => {
    const p = { ...plano(P1, [enMapa(E1, 1, P1, { x: 250, y: 500 })]), ubicacionesImagen: [{ estacionId: E1, posicion: { x: 0.8, y: 0.6 } }] };
    const estaciones = acumularEstaciones([op({ numeroEstacion: 1, estacionId: E1, posicionEnImagen: { x: 0.8, y: 0.6 }, ...inspeccionSinConsumo })]);
    const r = traducirAlMapa(estaciones, [p], nuevoId);
    expect(r.tipo).toBe('LISTA');
    if (r.tipo === 'LISTA') expect(r.porPlano[0].estaciones[0]).toMatchObject({ reubicada: false, posicion: { x: 250, y: 500 } });
  });

  it('respecto de la ubicación vigente en la imagen, un cambio real sí reubica', () => {
    const p = { ...plano(P1, [enMapa(E1, 1, P1, { x: 250, y: 500 })]), ubicacionesImagen: [{ estacionId: E1, posicion: { x: 0.8, y: 0.6 } }] };
    const estaciones = acumularEstaciones([op({ numeroEstacion: 1, posicionEnImagen: { x: 0.1, y: 0.6 }, ...inspeccionSinConsumo })]);
    const r = traducirAlMapa(estaciones, [p], nuevoId);
    if (r.tipo === 'LISTA') expect(r.porPlano[0].estaciones[0]).toMatchObject({ reubicada: true, posicion: { x: 100, y: 600 } });
    else throw new Error(r.motivos.join());
  });

  it('un temblor bajo la tolerancia respecto de la ubicación en la imagen no la reescribe (no pisa lo ubicado en la web ni deriva)', () => {
    const p = { ...plano(P1, [enMapa(E1, 1, P1, { x: 250, y: 500 })]), ubicacionesImagen: [{ estacionId: E1, posicion: { x: 0.8, y: 0.6 } }] };
    const estaciones = acumularEstaciones([op({ numeroEstacion: 1, estacionId: E1, posicionEnImagen: { x: 0.8015, y: 0.5992 }, ...inspeccionSinConsumo })]);
    const r = traducirAlMapa(estaciones, [p], nuevoId);
    if (r.tipo !== 'LISTA') throw new Error(r.motivos.join());
    expect(r.porPlano[0].estaciones[0]).toMatchObject({ reubicada: false, posicion: { x: 250, y: 500 } });
    expect(r.porPlano[0].ubicacionesEnImagen).toBeUndefined();
  });

  it('un temblor bajo la tolerancia no reubica: conserva la posición anterior', () => {
    const estaciones = acumularEstaciones([op({ numeroEstacion: 1, posicionEnImagen: { x: 0.2511, y: 0.4989 }, ...inspeccionSinConsumo })]);
    const r = traducirAlMapa(estaciones, [plano(P1, [enMapa(E1, 1, P1, { x: 250, y: 500 })])], nuevoId);
    if (r.tipo === 'LISTA') expect(r.porPlano[0].estaciones[0]).toMatchObject({ reubicada: false, posicion: { x: 250, y: 500 } });
    else throw new Error(r.motivos.join());
  });
});
