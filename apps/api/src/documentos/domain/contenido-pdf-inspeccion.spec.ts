import {
  conEtiquetasHistoricas,
  anexosDesdeSnapshot,
  equiposDesdeSnapshot,
  insumosDeCatalogoSinRepetir,
  insumosDesdeSnapshot,
  insumosSinAnexosCongelados,
  observacionesDesdeRegistro,
  personalDesdeInspeccion,
  registroDesdeServicio,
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
          dosis: '10 ml/L',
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

describe('Anexos de los insumos consumidos en la inspección (GAF-50)', () => {
  const conClaves = (id: string, nombre: string, claves: Record<string, string | null>) => ({
    ...insumoCongelado,
    insumoId: id,
    nombreHistorico: nombre,
    registroDigesa: `RD-${id}`,
    ...claves,
  });

  it('un insumo por id, en orden de consumo, con las claves congeladas al cierre', () => {
    const snapshot = {
      insumos: [
        conClaves('ins-1', 'Producto A', { fichaTecnicaKey: 'f/a.pdf', hojaMsdsKey: 'm/a.pdf', resolucionKey: null }),
        conClaves('ins-2', 'Producto B', { fichaTecnicaKey: 'f/b.pdf', hojaMsdsKey: 'm/b.pdf', resolucionKey: 'r/b.pdf' }),
        // Segundo consumo del mismo insumo: sus anexos se adjuntan una sola vez.
        conClaves('ins-1', 'Producto A', { fichaTecnicaKey: 'f/a.pdf', hojaMsdsKey: 'm/a.pdf', resolucionKey: null }),
      ],
    };
    expect(anexosDesdeSnapshot(snapshot)).toEqual([
      { producto: 'Producto A', registroDigesa: 'RD-ins-1', claves: { FICHA_TECNICA: 'f/a.pdf', HOJA_MSDS: 'm/a.pdf', RESOLUCION: null } },
      { producto: 'Producto B', registroDigesa: 'RD-ins-2', claves: { FICHA_TECNICA: 'f/b.pdf', HOJA_MSDS: 'm/b.pdf', RESOLUCION: 'r/b.pdf' } },
    ]);
  });

  it('una clave congelada vacía cuenta como no registrada', () => {
    const snapshot = { insumos: [conClaves('ins-1', 'Producto A', { fichaTecnicaKey: '  ', hojaMsdsKey: 'm/a.pdf', resolucionKey: null })] };
    expect(anexosDesdeSnapshot(snapshot)[0].claves).toEqual({ FICHA_TECNICA: null, HOJA_MSDS: 'm/a.pdf', RESOLUCION: null });
  });

  it('un snapshot cerrado antes de congelar las claves usa las del catálogo; sin catálogo, no registradas', () => {
    const antiguo = { insumos: [insumoCongelado] };
    expect(insumosSinAnexosCongelados(antiguo)).toEqual(['ins-1']);
    expect(insumosSinAnexosCongelados({ insumos: [conClaves('ins-2', 'B', { fichaTecnicaKey: 'f', hojaMsdsKey: 'm', resolucionKey: null })] })).toEqual([]);
    const catalogo = new Map([['ins-1', { FICHA_TECNICA: 'f/actual.pdf', HOJA_MSDS: 'm/actual.pdf', RESOLUCION: null }]]);
    expect(anexosDesdeSnapshot(antiguo, catalogo)[0].claves).toEqual({ FICHA_TECNICA: 'f/actual.pdf', HOJA_MSDS: 'm/actual.pdf', RESOLUCION: null });
    expect(anexosDesdeSnapshot(antiguo)[0].claves).toEqual({ FICHA_TECNICA: null, HOJA_MSDS: null, RESOLUCION: null });
  });

  it('sin insumos consumidos no hay anexos', () => {
    expect(anexosDesdeSnapshot({})).toEqual([]);
  });
});

describe('registroDesdeServicio: lo registrado en campo para el informe', () => {
  it('formulario de campo: método, condiciones, diagnóstico, acciones, conformidad y certificado tal como se registraron', () => {
    const payload = {
      metodos: ['Aspersión', 'Gel', ' '],
      temperatura: '21',
      humedad: '60',
      viento: 'Leve',
      estadoGeneral: 'Regular',
      nivelInfestacion: 'Bajo',
      hallazgos: ['Hallazgo demo A'],
      hallazgosDetalle: 'Detalle del recorrido (demo)',
      acciones: ['Acción demo 1', 'Acción demo 2'],
      firmanteNombre: 'Responsable Demo',
      firmanteCargo: 'Jefe de planta (demo)',
      responsableNoDisponible: false,
      certificadoNumero: 'CERT-DEMO-1',
      certificadoVencimiento: '2027-01-31',
      certificadoEntregado: true,
    };
    expect(registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', payload)).toEqual({
      origen: 'CAMPO',
      metodos: ['Aspersión', 'Gel'],
      condiciones: { temperatura: '21', humedad: '60', viento: 'Leve' },
      diagnostico: { estadoGeneral: 'Regular', nivelInfestacion: 'Bajo', hallazgos: ['Hallazgo demo A'], detalle: 'Detalle del recorrido (demo)' },
      acciones: ['Acción demo 1', 'Acción demo 2'],
      areaTratadaM2: null,
      controlRoedores: null,
      conformidad: { nombre: 'Responsable Demo', cargo: 'Jefe de planta (demo)', responsableNoDisponible: false, motivo: null },
      certificado: { numero: 'CERT-DEMO-1', vencimiento: '2027-01-31', entregado: true },
      detalle: null,
    });
  });

  it('formulario de campo: tipo de infestación, hallazgos por zona y campos personalizados (§4.5, §4.12)', () => {
    const registro = registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', {
      tipoInfestacion: 'Roedores',
      hallazgos: ['Excretas frescas', 'Nidos activos'],
      hallazgosZona: [
        { hallazgo: 'Excretas frescas', zona: 'Almacén' },
        { hallazgo: 'Nidos activos', zona: ' ' },
        { hallazgo: 'No marcado', zona: 'Cocina' },
      ],
      camposPersonalizados: [
        { campoId: 'c1', bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', tipo: 'NUMERO', valor: 4 },
        { campoId: 'c2', bloque: 'CONFORMIDAD', etiqueta: 'Turno', tipo: 'LISTA', valor: 'Tarde' },
        { campoId: 'c3', bloque: 'CONFORMIDAD', etiqueta: 'Acompañó el cliente', tipo: 'SI_NO', valor: false },
        { campoId: 'c4', bloque: 'METODOS', etiqueta: 'Vacío', tipo: 'TEXTO', valor: '' },
        { bloque: 'NO_EXISTE', etiqueta: 'Malo', valor: 'x' },
      ],
    });
    expect(registro?.diagnostico).toMatchObject({
      tipoInfestacion: 'Roedores',
      hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }],
    });
    expect(registro?.camposPersonalizados).toEqual([
      { bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', valor: '4' },
      { bloque: 'CONFORMIDAD', etiqueta: 'Turno', valor: 'Tarde' },
      { bloque: 'CONFORMIDAD', etiqueta: 'Acompañó el cliente', valor: 'No' },
    ]);
  });

  it('el tipo de cebo se imprime con la etiqueta congelada al cierre o, en una inspección anterior, con la de fábrica', () => {
    const registro = registroDesdeServicio('REGISTRO_SERVICIO_DRT', { tipoCebo: 'PELLETS' });
    expect(conEtiquetasHistoricas(registro, { etiquetas: { 'tipos-cebo': { PELLETS: 'Pellet granulado' } } })?.controlRoedores?.tipoCeboEtiqueta).toBe(
      'Pellet granulado',
    );
    expect(conEtiquetasHistoricas(registro, {})?.controlRoedores?.tipoCeboEtiqueta).toBe('Pellets');
    expect(conEtiquetasHistoricas(null, {})).toBeNull();
  });

  it('acta DRT: área tratada, conteos de cebos y trampas, especies y conformidad del cliente', () => {
    const payload = {
      areaTratadaM2: 1200,
      actividad: 'MONITOREO',
      tipoCebo: 'BLOQUE_10G',
      cebosInstalados: 10,
      cebosConsumidos: 2,
      cebosRepuestos: 2,
      tipoTrampa: 'PEGATINA',
      trampasInstaladas: 4,
      trampasActivadas: 1,
      roedoresDetectados: ['MUS_MUSCULUS'],
      firmas: { clienteConformidadNombre: '', clienteConformidadCargo: '', responsableNoDisponible: true, motivoNoDisponible: 'Fuera de turno (demo)' },
    };
    expect(registroDesdeServicio('REGISTRO_SERVICIO_DRT', payload)).toEqual({
      origen: 'DRT',
      metodos: [],
      condiciones: { temperatura: null, humedad: null, viento: null },
      diagnostico: { estadoGeneral: null, nivelInfestacion: null, hallazgos: [], detalle: null },
      acciones: [],
      areaTratadaM2: 1200,
      controlRoedores: {
        actividad: 'MONITOREO',
        tipoCebo: 'BLOQUE_10G',
        cebosInstalados: 10,
        cebosConsumidos: 2,
        cebosRepuestos: 2,
        tipoTrampa: 'PEGATINA',
        trampasInstaladas: 4,
        trampasActivadas: 1,
        especies: ['MUS_MUSCULUS'],
      },
      conformidad: { nombre: null, cargo: null, responsableNoDisponible: true, motivo: 'Fuera de turno (demo)' },
      certificado: { numero: null, vencimiento: null, entregado: null },
      detalle: null,
    });
  });

  it('campo: el detalle propio de DSS (insecto con "Otros", volumen, trampas de luz y estaciones) y que no se entregó el certificado', () => {
    const registro = registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', {
      certificadoEntregado: false,
      detalleServicio: {
        tipo: 'DSS',
        volumenSolucionL: 10,
        insectosObjetivo: ['Hormigas', 'Otros'],
        insectoOtro: 'Pulgas',
        trampasLuz: [{ id: 'a', codigo: 'TL-01', ubicacion: 'Cocina', estado: 'Instalada', capturas: 4 }],
        estacionesInsectos: [],
      },
    });
    expect(registro?.certificado.entregado).toBe(false);
    expect(registro?.detalle).toEqual({
      tipo: 'DSS',
      campos: [
        { etiqueta: 'Volumen de solución', valor: '10 L' },
        { etiqueta: 'Insecto objetivo', valor: 'Hormigas, Otros: Pulgas' },
      ],
      dispositivos: [{ titulo: 'Trampas de luz', filas: [{ codigo: 'TL-01', ubicacion: 'Cocina', estado: 'Instalada', capturas: 4 }] }],
    });
  });

  it('campo: detalle de DSF, LRA y LTG con sus unidades; lo no registrado no aparece', () => {
    const detalle = (d: unknown) => registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', { detalleServicio: d })?.detalle;
    expect(detalle({ tipo: 'DSF', volumenSolucionL: 5, objetivos: ['Virus'], objetivoOtro: '' })?.campos).toEqual([
      { etiqueta: 'Volumen de solución', valor: '5 L' },
      { etiqueta: 'Objetivo de la desinfección', valor: 'Virus' },
    ]);
    expect(
      detalle({ tipo: 'LRA', tipoReservorio: 'Tanque elevado', ubicacion: 'Elevado', piso: '4', capacidadM3: 12.5, epp: ['Guantes', 'Lentes'], herramientas: [] })?.campos,
    ).toEqual([
      { etiqueta: 'Tipo de reservorio', valor: 'Tanque elevado' },
      { etiqueta: 'Ubicación', valor: 'Elevado, piso 4' },
      { etiqueta: 'Capacidad', valor: '12.5 m³' },
      { etiqueta: 'EPP utilizado', valor: 'Guantes, Lentes' },
    ]);
    expect(detalle({ tipo: 'LTG', capacidadL: 80, epp: [], herramientas: ['Baldes'] })?.campos).toEqual([
      { etiqueta: 'Capacidad de la trampa', valor: '80 L' },
      { etiqueta: 'Herramientas', valor: 'Baldes' },
    ]);
    // Vacío, de un tipo desconocido o sin objeto: sin detalle.
    expect(detalle({ tipo: 'DSF', objetivos: [], objetivoOtro: '' })).toBeNull();
    expect(detalle({ tipo: 'DRT' })).toBeNull();
    expect(detalle('basura')).toBeNull();
    expect(registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', {})?.certificado.entregado).toBeNull();
  });

  it('sin registro, con otra acción o con un payload que no es objeto devuelve null', () => {
    expect(registroDesdeServicio(null, null)).toBeNull();
    expect(registroDesdeServicio('OTRA_ACCION', { metodos: ['x'] })).toBeNull();
    expect(registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', 'basura')).toBeNull();
  });

  it('lo no registrado o mal formado llega nulo o vacío, nunca inventado', () => {
    const r = registroDesdeServicio('REGISTRO_SERVICIO_DRT', { areaTratadaM2: 'mucho', cebosInstalados: -1, roedoresDetectados: 'X', firmas: 'no' });
    expect(r).toMatchObject({
      areaTratadaM2: null,
      controlRoedores: { actividad: null, cebosInstalados: null, especies: [] },
      conformidad: { nombre: null, cargo: null, responsableNoDisponible: false, motivo: null },
    });
  });
});
