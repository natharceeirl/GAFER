import { describe, it, expect } from 'vitest';
import type { ActaServicioDrtBorrador, ItemEstacionPlanilla, LoteDisponibleAgenda } from '@gafer/contracts';
import { editarInsumoAplicado, lotesSugeridosInsumo, prellenarActaDesdeFormulario, propagarCeboAlInsumo, proponerSinAplicacionDrt } from './acta-prellenado';
import { crearFormularioCampo } from './formulario-campo';
import { DRT_LOCAL_VACIO } from './drt-visita';

function acta(parcial: Partial<ActaServicioDrtBorrador> = {}): ActaServicioDrtBorrador {
  return {
    servicioId: '2d28d740-8716-4bd3-8f94-71019c34a493',
    clienteRazonSocial: 'Cliente Demo',
    sedeDireccion: 'Km 12',
    fecha: '',
    horaInicio: '',
    horaTermino: '',
    roedoresDetectados: [],
    resultadosRecomendaciones: '',
    observacionesCliente: '',
    firmas: {
      personalResponsableNombre: 'Juan Perez',
      personalResponsableCargo: 'TECNICO_OPERADOR',
      clienteConformidadNombre: '',
      clienteConformidadCargo: '',
      fecha: '2026-11-30',
      responsableNoDisponible: false,
    },
    planillaEstaciones: [],
    fotos: [],
    ...parcial,
  } as ActaServicioDrtBorrador;
}

describe('prellenarActaDesdeFormulario', () => {
  it('llena fecha y hora de inicio vacías con las del formulario general', () => {
    const r = prellenarActaDesdeFormulario(acta(), { fecha: '2026-11-29', horaInicio: '08:30' });
    expect(r.fecha).toBe('2026-11-29');
    expect(r.horaInicio).toBe('08:30');
    expect(r.horaTermino).toBe('');
  });

  it('nunca pisa un valor que el acta ya tiene', () => {
    const original = acta({ fecha: '2026-11-30', horaInicio: '09:00' });
    const r = prellenarActaDesdeFormulario(original, { fecha: '2026-11-29', horaInicio: '08:30' });
    expect(r).toBe(original);
    expect(r.fecha).toBe('2026-11-30');
    expect(r.horaInicio).toBe('09:00');
  });

  it('completa solo lo que falta y no inventa nada sin formulario', () => {
    const parcial = prellenarActaDesdeFormulario(acta({ fecha: '2026-11-30' }), { fecha: '2026-11-29', horaInicio: '08:30' });
    expect(parcial.fecha).toBe('2026-11-30');
    expect(parcial.horaInicio).toBe('08:30');
    const sinNada = acta();
    expect(prellenarActaDesdeFormulario(sinNada, undefined)).toBe(sinNada);
    expect(prellenarActaDesdeFormulario(sinNada, { fecha: '', horaInicio: '  ' })).toBe(sinNada);
  });

  it('prellena las áreas vacías con el área del formulario o con el nombre de la sede', () => {
    const original = acta({ areas: '  ' });
    expect(prellenarActaDesdeFormulario(original, { areas: ' Almacén ', proyectoNombre: 'Planta Norte' }).areas).toBe('Almacén');
    const desdeSede = prellenarActaDesdeFormulario(original, { areas: ' ', proyectoNombre: 'Planta Norte' });
    expect(desdeSede.areas).toBe('Planta Norte');
    expect(desdeSede.areaTratadaM2).toBeUndefined();
  });

  it('conserva el área registrada por el técnico', () => {
    const original = acta({ areas: 'Perímetro', areaTratadaM2: 250 });
    expect(prellenarActaDesdeFormulario(original, { proyectoNombre: 'Planta Norte' })).toBe(original);
  });
});

describe('lotes de Inventario', () => {
  const loteA = { lote: 'LOTE-A', cantidadDisponible: 12, unidadMedida: 'L' };
  const loteB = { lote: 'LOTE-B', cantidadDisponible: 3, unidadMedida: 'L' };
  function formularioDss(lotesDisponibles: LoteDisponibleAgenda[]) {
    return crearFormularioCampo({
      cliente: { razonSocial: 'Cliente Demo' },
      sede: { nombre: 'Planta Norte' },
      servicio: {
        id: acta().servicioId, tipo: 'DESINSECTACION', tipoServicio: 'DSS',
        insumosAutorizados: [{ insumoId: 'insecticida', lotesDisponibles }],
      },
    });
  }

  it('sugiere los lotes del insumo en un servicio DSS', () => {
    const formulario = formularioDss([loteA, loteB]);
    expect(lotesSugeridosInsumo(formulario, 'insecticida')).toEqual([loteA, loteB]);
    expect(lotesSugeridosInsumo(formulario, 'otro')).toEqual([]);
  });

  it('al marcar aplicado copia el único lote y su vencimiento de Inventario', () => {
    const formulario = formularioDss([{ ...loteA, fechaVencimiento: '2027-08-30' }]);
    const aplicado = editarInsumoAplicado(formulario, 'insecticida', { aplicado: true });
    expect(aplicado.insumos[0]).toMatchObject({ aplicado: true, lote: 'LOTE-A', vencimiento: '2027-08-30' });
  });

  it('al marcar aplicado copia el único lote y conserva el vencimiento ingresado', () => {
    const formulario = formularioDss([{ ...loteA, fechaVencimiento: '2027-08-30' }]);
    const editado = editarInsumoAplicado(formulario, 'insecticida', { vencimiento: '2027-06-15' });
    const aplicado = editarInsumoAplicado(editado, 'insecticida', { aplicado: true });
    expect(aplicado.insumos[0]).toMatchObject({ aplicado: true, lote: 'LOTE-A', vencimiento: '2027-06-15' });
  });

  it('al escribir un lote del inventario toma su vencimiento (D2a-2); un lote desconocido no lo cambia', () => {
    const formulario = formularioDss([{ ...loteA, fechaVencimiento: '2027-08-30' }, { ...loteB, fechaVencimiento: '2028-01-31' }]);
    const conB = editarInsumoAplicado(formulario, 'insecticida', { lote: 'lote-b' });
    expect(conB.insumos[0]).toMatchObject({ lote: 'lote-b', vencimiento: '2028-01-31' });
    const libre = editarInsumoAplicado(conB, 'insecticida', { lote: 'L-OTRO' });
    expect(libre.insumos[0]).toMatchObject({ lote: 'L-OTRO', vencimiento: '2028-01-31' });
  });

  it('al marcar aplicado copia las áreas atendidas y respeta las zonas existentes o explícitas', () => {
    const formulario = { ...formularioDss([loteA]), areas: ' Cocina y almacén ' };
    const aplicado = editarInsumoAplicado(formulario, 'insecticida', { aplicado: true });
    expect(aplicado.insumos[0]).toMatchObject({ zonas: 'Cocina y almacén', lote: 'LOTE-A' });

    const editado = editarInsumoAplicado(formulario, 'insecticida', { zonas: 'Patio' });
    expect(editarInsumoAplicado(editado, 'insecticida', { aplicado: true }).insumos[0].zonas).toBe('Patio');
    expect(editarInsumoAplicado(formulario, 'insecticida', { aplicado: true, zonas: 'Terraza' }).insumos[0].zonas).toBe('Terraza');
  });

  it('deja vacío el lote cuando hay más de una sugerencia', () => {
    const aplicado = editarInsumoAplicado(formularioDss([loteA, loteB]), 'insecticida', { aplicado: true });
    expect(aplicado.insumos[0]).toMatchObject({ aplicado: true, lote: '', vencimiento: '' });
  });
});

describe('propagarCeboAlInsumo', () => {
  const formularioDrt = () => ({
    ...crearFormularioCampo({
      cliente: { razonSocial: 'Cliente Demo' },
      sede: { nombre: 'Planta Norte' },
      servicio: {
        id: acta().servicioId, tipo: 'DESRATIZACION', tipoServicio: 'DRT', requiereCertificado: false,
        insumosAutorizados: [
          { insumoId: 'insecticida', nombreComercial: 'Insecticida', principioActivo: 'Cipermetrina' },
          { insumoId: 'cebo', nombreComercial: 'Cebo en bloque', principioActivo: 'Brodifacoum' },
        ],
      },
      fecha: '2026-11-30', horaInicio: '09:00', horaFin: '10:00', tecnicoNombre: 'Juan Perez',
    }),
    drtLocal: {
      ...DRT_LOCAL_VACIO,
      ceboVisita: { ...DRT_LOCAL_VACIO.ceboVisita, lote: 'L-1', vencimiento: '2027-06-15' },
    },
  });
  const estacion = (numero: number, cambios: Partial<ItemEstacionPlanilla> = {}): ItemEstacionPlanilla => ({
    numero, estado: 'CON_CONSUMO', lote: 'L-1', vencimiento: '2027-06-15', ...cambios,
  });

  it.each([
    { vencimientoCebo: undefined, esperado: '2027-08-30' },
    { vencimientoCebo: '2027-06-15', esperado: '2027-06-15' },
  ])('sugiere $esperado al combinar el stock con el vencimiento del cebo $vencimientoCebo', ({ vencimientoCebo, esperado }) => {
    const base = formularioDrt();
    const original = propagarCeboAlInsumo({
      ...base,
      drtLocal: { ...base.drtLocal, ceboVisita: { ...base.drtLocal.ceboVisita, vencimiento: vencimientoCebo } },
    }, acta());
    const loteAdicional = { lote: 'L-2', cantidadDisponible: 3, unidadMedida: 'KG' };
    const formulario = {
      ...original,
      insumos: [
        original.insumos[0],
        {
          ...original.insumos[1],
          lotesDisponibles: [
            { lote: ' l-1 ', cantidadDisponible: 15, unidadMedida: 'KG', fechaVencimiento: '2027-08-30' },
            loteAdicional,
          ],
        },
      ],
    };
    expect(lotesSugeridosInsumo(formulario, 'cebo')).toEqual([
      { lote: 'L-1', vencimiento: esperado, cantidadDisponible: 15, unidadMedida: 'KG' },
      loteAdicional,
    ]);
  });

  it('copia lote, vencimiento y gramos de reposición al rodenticida autorizado', () => {
    const original = formularioDrt();
    const visita = acta({ planillaEstaciones: [
      estacion(1, { consumoGramos: 10, repuestoGramos: 8, cantidadReposicion: 12 }),
      estacion(2, { consumoGramos: 4 }),
      estacion(3, { consumoGramos: 20, cantidadReposicion: 0 }),
      estacion(4, { repuestoGramos: 30, retirada: true }),
      estacion(5, { repuestoGramos: 30, tipoDispositivo: 'TRAMPA_GOMA' }),
      estacion(6, { repuestoGramos: 30, lote: 'L-2' }),
      estacion(7, { repuestoGramos: 2 }),
    ] });
    const resultado = propagarCeboAlInsumo(original, visita);
    expect(resultado.insumos[0]).toBe(original.insumos[0]);
    expect(resultado.insumos[1]).toMatchObject({ aplicado: true, lote: 'L-1', vencimiento: '2027-06-15', cantidad: '18', unidad: 'g' });
    expect(original.insumos[1].aplicado).toBe(false);
    expect(propagarCeboAlInsumo(resultado, visita)).toBe(resultado);
  });

  describe('D2a-5: cebo con stock en BLOQUE', () => {
    const conUnidad = (unidadMedida: string, dosisReferencial?: string, tipoCebo?: 'BLOQUE_10G') => {
      const base = crearFormularioCampo({
        cliente: { razonSocial: 'Cliente Demo' },
        sede: { nombre: 'Planta Norte' },
        servicio: {
          id: acta().servicioId, tipo: 'DESRATIZACION', tipoServicio: 'DRT',
          insumosAutorizados: [{ insumoId: 'cebo', nombreComercial: 'Cebo', principioActivo: 'Brodifacoum', unidadMedida, ...(dosisReferencial ? { dosisReferencial } : {}) }],
        },
        fecha: '2026-11-30',
      });
      return { ...base, drtLocal: { ...DRT_LOCAL_VACIO, ceboVisita: { ...DRT_LOCAL_VACIO.ceboVisita, tipoCebo, lote: 'L-1', vencimiento: '2027-06-15' } } };
    };
    const visita = acta({ planillaEstaciones: [estacion(1, { cantidadReposicion: 20 }), estacion(2, { cantidadReposicion: 20 })] });

    it('convierte los gramos repuestos a bloques con el peso del bloque del cebo de la visita', () => {
      const r = propagarCeboAlInsumo(conUnidad('BLOQUE', undefined, 'BLOQUE_10G'), visita);
      expect(r.insumos[0]).toMatchObject({ aplicado: true, cantidad: '4', unidad: 'bloque' });
    });

    it('toma el peso del bloque de la dosis de referencia («1 bloque (20 g) por estación»)', () => {
      const r = propagarCeboAlInsumo(conUnidad('BLOQUE', '1 bloque (20 g) por estación'), visita);
      expect(r.insumos[0]).toMatchObject({ cantidad: '2', unidad: 'bloque' });
    });

    it('sin el peso del bloque no envía gramos: deja la cantidad para que el técnico la cuente en bloques', () => {
      const r = propagarCeboAlInsumo(conUnidad('BLOQUE'), visita);
      expect(r.insumos[0]).toMatchObject({ aplicado: true, cantidad: '', unidad: 'bloque' });
    });

    it('con stock en gramos o kilos sigue en gramos (el servidor convierte masa)', () => {
      expect(propagarCeboAlInsumo(conUnidad('KG'), visita).insumos[0]).toMatchObject({ cantidad: '40', unidad: 'g' });
    });
  });

  describe('D2b: monitoreo sin consumo', () => {
    it('sin reposición el cebo no queda «Aplicado» y se propone «Sin aplicación en esta visita»', () => {
      const visita = acta({ planillaEstaciones: [estacion(1, { estado: 'SIN_ACTIVIDAD', cantidadReposicion: 0 }), estacion(2, { cantidadReposicion: 0 })] });
      const r = proponerSinAplicacionDrt(propagarCeboAlInsumo(formularioDrt(), visita), visita);
      expect(r.insumos[1]).toMatchObject({ aplicado: false, cantidad: '' });
      expect(r.sinAplicacion).toBe(true);
    });

    it('con reposición se aplica el cebo y deja de proponerse', () => {
      const sinConsumo = acta({ planillaEstaciones: [estacion(1, { cantidadReposicion: 0 })] });
      const propuesto = proponerSinAplicacionDrt(propagarCeboAlInsumo(formularioDrt(), sinConsumo), sinConsumo);
      const conConsumo = acta({ planillaEstaciones: [estacion(1, { cantidadReposicion: 15 })] });
      const r = proponerSinAplicacionDrt(propagarCeboAlInsumo(propuesto, conConsumo), conConsumo);
      expect(r.insumos[1]).toMatchObject({ aplicado: true, cantidad: '15' });
      expect(r.sinAplicacion).toBe(false);
    });

    it('lo que el técnico eligió a mano no se cambia solo', () => {
      const visita = acta({ planillaEstaciones: [estacion(1, { cantidadReposicion: 0 })] });
      const base = formularioDrt();
      const manual = { ...base, sinAplicacion: false, drtLocal: { ...base.drtLocal, sinAplicacionManual: true } };
      expect(proponerSinAplicacionDrt(manual, visita).sinAplicacion).toBe(false);
      expect(proponerSinAplicacionDrt(manual, visita)).toBe(manual);
    });

    it('fuera de DRT no se propone', () => {
      const dss = crearFormularioCampo({
        cliente: { razonSocial: 'C' }, sede: { nombre: 'S' }, servicio: { id: 's', tipo: 'DSS', tipoServicio: 'DSS' },
      });
      expect(proponerSinAplicacionDrt(dss, acta())).toBe(dss);
    });
  });

  it('actualiza los campos automáticos y conserva correcciones incluso si están vacías', () => {
    const inicial = propagarCeboAlInsumo(formularioDrt(), acta({ planillaEstaciones: [estacion(1, { consumoGramos: 4 })] }));
    const editado = editarInsumoAplicado(inicial, 'cebo', { lote: '', aplicado: false, zonas: 'Patio' });
    const nuevo = propagarCeboAlInsumo({
      ...editado,
      drtLocal: { ...editado.drtLocal!, ceboVisita: { ...editado.drtLocal!.ceboVisita, vencimiento: '2027-07-01' } },
    }, acta({ primeraVisita: true, planillaEstaciones: [estacion(1, { vencimiento: '2027-07-01', cantidadGramos: 20 })] }));
    expect(nuevo.insumos[1]).toMatchObject({ aplicado: false, lote: '', vencimiento: '2027-07-01', cantidad: '20', zonas: 'Patio' });
  });

  it('completa las zonas del cebo aplicado incluso si los demás campos ya están sincronizados', () => {
    const visita = acta({ planillaEstaciones: [estacion(1, { cantidadReposicion: 10 })] });
    const sincronizado = propagarCeboAlInsumo({ ...formularioDrt(), areas: '' }, visita);
    expect(sincronizado.insumos[1].zonas).toBe('');

    const resultado = propagarCeboAlInsumo({ ...sincronizado, areas: '  Almacén y perímetro  ' }, visita);
    expect(resultado.insumos[1].zonas).toBe('Almacén y perímetro');
    expect(resultado.insumos[0]).toBe(sincronizado.insumos[0]);

    const editado = editarInsumoAplicado(resultado, 'cebo', { zonas: 'Patio' });
    const nuevaEntrada = { ...editado, areas: 'Oficina' };
    expect(propagarCeboAlInsumo(nuevaEntrada, visita)).toBe(nuevaEntrada);
    expect(nuevaEntrada.insumos[1].zonas).toBe('Patio');
  });

  it('respeta los valores manuales de borradores anteriores y no agrega insumos al catálogo', () => {
    const original = formularioDrt();
    const declarado = { ...original.insumos[1], aplicado: true, lote: 'MANUAL', cantidad: '3', unidad: 'bloque' };
    const entrada = { ...original, insumos: [original.insumos[0], declarado] };
    expect(propagarCeboAlInsumo(entrada, acta()).insumos[1]).toMatchObject({ ...declarado, vencimiento: '2027-06-15' });
    const sinRaticida = { ...original, insumos: [original.insumos[0]] };
    expect(propagarCeboAlInsumo(sinRaticida, acta())).toBe(sinRaticida);
  });
});
