import { describe, expect, it } from 'vitest';
import type { ActaServicioDrtBorrador, InspeccionRegistrada } from '@gafer/contracts';
import { ActaServicioDrtSchema, CerrarInspeccionSchema } from '@gafer/contracts';
import { sincronizarActaConFormulario } from './acta-prellenado';
import {
  CEBO_VISITA_VACIO,
  alternarEspecieRoedor,
  cambiarCapturaEspecie,
  ceboVisitaDesdeInsumos,
  normalizarDrtLocal,
} from './drt-visita';
import {
  aCerrarInspeccionPayload,
  crearFormularioCampo,
  validarCamposCierre,
  validarCierre,
  type FormularioCampo,
} from './formulario-campo';
import { ultimaReposicion } from './recorrido-estaciones';

const FIRMA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function formulario(parcial: Partial<FormularioCampo> = {}): FormularioCampo {
  const base = crearFormularioCampo({
    cliente: { razonSocial: 'Cliente Demo' },
    sede: { id: 'sede-1', nombre: 'SEDE_DEMO', direccion: 'Av. Demo 123' },
    servicio: {
      id: '2d28d740-8716-4bd3-8f94-71019c34a493',
      tipo: 'DRT',
      requiereCertificado: true,
      insumosAutorizados: [
        {
          insumoId: 'i-1',
          nombreComercial: 'Raticida demo',
          principioActivo: 'Principio demo',
          dosisReferencial: '1 bloque',
          registroDigesa: 'RD-0001',
          concentracion: '0.005 %',
        },
      ],
    },
    fecha: '2026-11-30',
    horaInicio: '08:00',
    tecnicoNombre: 'Persona Técnica',
  });
  return { ...base, ...parcial };
}

function acta(parcial: Partial<ActaServicioDrtBorrador> = {}): ActaServicioDrtBorrador {
  return {
    servicioId: '2d28d740-8716-4bd3-8f94-71019c34a493',
    clienteRazonSocial: 'Cliente Demo',
    sedeDireccion: '',
    fecha: '',
    horaInicio: '',
    horaTermino: '',
    roedoresDetectados: [],
    resultadosRecomendaciones: '',
    observacionesCliente: '',
    firmas: {
      personalResponsableNombre: 'Persona Técnica',
      personalResponsableCargo: 'Técnico',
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

describe('Certificado: solo "¿Se entregó?"; el número lo asigna el servidor (requisito 19)', () => {
  it('cerrar no exige número, emisión ni vencimiento del certificado', () => {
    const f = formulario({ certificadoEntregado: true });
    const errores = validarCierre(f);
    expect(Object.keys(errores)).not.toContain('certificado');
    expect(Object.keys(validarCamposCierre(f)).filter((k) => k.startsWith('certificado.'))).toEqual([]);
  });

  it('sigue pidiendo responder si se entregó el certificado', () => {
    expect(validarCamposCierre(formulario())['conformidad.certificadoEntregado']).toBeDefined();
  });
});

describe('Observaciones del cliente, firma con fecha-hora, áreas y dirección real (requisitos 5-7, 15, 18)', () => {
  it('el formulario guarda la dirección real de la sede', () => {
    expect(formulario().sedeDireccion).toBe('Av. Demo 123');
  });

  it('el acta toma la dirección real, las áreas, las observaciones del cliente y la hora de la firma', () => {
    const f = formulario({
      observacionesCliente: 'Conforme con el servicio',
      areas: 'Almacén y cocina',
      firma: FIRMA,
      firmanteNombre: 'Contacto',
      firmanteCargo: 'Jefe',
      firmaClienteEn: '2026-11-30T15:20:00.000Z',
    });
    const r = sincronizarActaConFormulario(acta(), f);
    expect(r.sedeDireccion).toBe('Av. Demo 123');
    expect(r.areas).toBe('Almacén y cocina');
    expect(r.observacionesCliente).toBe('Conforme con el servicio');
    expect(r.firmas.firmadoEn).toBe('2026-11-30T15:20:00.000Z');
  });

  it('sin dirección real (borrador anterior) usa el nombre de la sede; sin firma no envía firmadoEn', () => {
    const f = formulario({ sedeDireccion: undefined, responsableNoDisponible: true, firmaClienteEn: '2026-11-30T15:20:00.000Z' });
    const r = sincronizarActaConFormulario(acta(), f);
    expect(r.sedeDireccion).toBe('SEDE_DEMO');
    expect(r.firmas.firmadoEn).toBeUndefined();
  });
});

describe('Cebo de la visita: dos lotes, componente activo y "otro" (requisito 10)', () => {
  it('prellena el componente activo desde el insumo raticida autorizado', () => {
    expect(ceboVisitaDesdeInsumos([{ insumoId: 'i', nombreComercial: 'Raticida demo', principioActivo: 'Brodifacoum' }]).componenteActivo).toBe('Brodifacoum');
  });

  it('el acta lleva los dos lotes con su vencimiento, el componente activo y la descripción de "otro"', () => {
    const f = formulario({
      drtLocal: {
        ceboVisita: {
          ...CEBO_VISITA_VACIO,
          tipoCebo: 'OTRO',
          tipoCeboOtro: 'Gel demo',
          componenteActivo: 'Principio demo',
          lote: 'L-1',
          vencimiento: '2027-05-01',
          segundoLote: true,
          lote2: 'L-2',
          vencimiento2: '2027-06-01',
        },
        ceboPropio: [],
        resultadosManual: [],
      },
    });
    const r = sincronizarActaConFormulario(acta(), f);
    expect(r.lotes).toEqual([
      { lote: 'L-1', vencimiento: '2027-05-01' },
      { lote: 'L-2', vencimiento: '2027-06-01' },
    ]);
    expect(r.componenteActivo).toBe('Principio demo');
    expect(r.tipoCeboOtro).toBe('Gel demo');
  });

  it('sin segundo lote marcado solo envía el primero; sin lotes no envía la lista', () => {
    const conUno = formulario({ drtLocal: { ceboVisita: { ...CEBO_VISITA_VACIO, lote: 'L-1', lote2: 'X' }, ceboPropio: [], resultadosManual: [] } });
    expect(sincronizarActaConFormulario(acta(), conUno).lotes).toEqual([{ lote: 'L-1' }]);
    const sinLotes = formulario({ drtLocal: { ceboVisita: CEBO_VISITA_VACIO, ceboPropio: [], resultadosManual: [] } });
    expect(sincronizarActaConFormulario(acta(), sinLotes).lotes).toBeUndefined();
  });

  it('un borrador guardado conserva componente activo y descripción de "otro"', () => {
    const r = normalizarDrtLocal({ ceboVisita: { tipoCebo: 'OTRO', tipoCeboOtro: 'Gel', componenteActivo: 'X', lote: '' } });
    expect(r.ceboVisita).toMatchObject({ tipoCebo: 'OTRO', tipoCeboOtro: 'Gel', componenteActivo: 'X' });
  });
});

describe('Roedores capturados por especie (requisito 10)', () => {
  it('registrar la cantidad marca la especie; en cero quita la captura pero la especie sigue detectada', () => {
    const conTres = cambiarCapturaEspecie(acta(), 'MUS_MUSCULUS', 3);
    expect(conTres.capturasPorEspecie).toEqual([{ especie: 'MUS_MUSCULUS', cantidad: 3 }]);
    expect(conTres.roedoresDetectados).toEqual(['MUS_MUSCULUS']);
    const enCero = cambiarCapturaEspecie(conTres, 'MUS_MUSCULUS', 0);
    expect(enCero.capturasPorEspecie).toBeUndefined();
    expect(enCero.roedoresDetectados).toEqual(['MUS_MUSCULUS']);
  });

  it('desmarcar una especie quita también sus capturas', () => {
    const conTres = cambiarCapturaEspecie(acta(), 'R_RATTUS', 3);
    const sin = alternarEspecieRoedor(conTres, 'R_RATTUS');
    expect(sin.roedoresDetectados).toEqual([]);
    expect(sin.capturasPorEspecie).toBeUndefined();
    expect(alternarEspecieRoedor(sin, 'R_RATTUS').roedoresDetectados).toEqual(['R_RATTUS']);
  });
});

describe('Personal con cargo, DNI y rol en el cierre (requisitos 17 y 21)', () => {
  it('envía personalDetalle con el rol según el cargo; el DNI solo si es válido', () => {
    const f = formulario({
      personalDetalle: [
        { nombre: 'Persona Técnica', cargo: 'Técnico', dni: '12345678' },
        { nombre: 'Persona Campo', cargo: 'Supervisor de campo', dni: '' },
        { nombre: 'Persona Sup', cargo: 'Supervisor', dni: '87654321' },
        { nombre: 'Persona Ayuda', cargo: 'Ayudante', dni: '11111111' },
      ],
    });
    const payload = aCerrarInspeccionPayload(f);
    expect(payload.personalDetalle).toEqual([
      { nombre: 'Persona Técnica', cargo: 'Técnico', dni: '12345678', rol: 'OPERADOR_TECNICO' },
      { nombre: 'Persona Campo', cargo: 'Supervisor de campo', rol: 'SUPERVISOR_CAMPO' },
      { nombre: 'Persona Sup', cargo: 'Supervisor', dni: '87654321', rol: 'SUPERVISOR' },
      { nombre: 'Persona Ayuda', cargo: 'Ayudante', dni: '11111111', rol: 'OPERADOR_TECNICO' },
    ]);
    expect(CerrarInspeccionSchema.safeParse(payload).success).toBe(true);
  });
});

describe('Insumos con registro DIGESA y concentración del catálogo (requisito 9)', () => {
  it('los insumos del formulario llevan registro DIGESA y concentración', () => {
    expect(formulario().insumos[0]).toMatchObject({ registroDigesa: 'RD-0001', concentracion: '0.005 %' });
  });
});

describe('Fecha de la última reposición de la estación (requisito 11)', () => {
  const insp = (fecha: string, extra: Partial<InspeccionRegistrada> = {}): InspeccionRegistrada => ({ fecha, huboConsumo: false, ...extra });

  it('es la última inspección con reposición mayor a cero', () => {
    expect(
      ultimaReposicion([
        insp('2026-09-01', { huboConsumo: true, cantidadReposicion: 10 }),
        insp('2026-11-01', { huboConsumo: true, cantidadReposicion: 5 }),
        insp('2026-11-20', { cantidadReposicion: 0 }),
      ]),
    ).toBe('01/11/2026');
  });

  it('sin reposiciones no hay fecha', () => {
    expect(ultimaReposicion([insp('2026-11-20')])).toBeNull();
    expect(ultimaReposicion(undefined)).toBeNull();
  });
});

describe('Cebo sugerido desde la visita anterior', () => {
  it('la formulación que se ve marcada llega al acta sin que el técnico la toque', () => {
    const f = formulario({
      drtLocal: { ceboVisita: { ...CEBO_VISITA_VACIO, tipoCebo: 'BLOQUE_10G', lote: 'L-1' }, ceboPropio: [], resultadosManual: [] },
    });
    expect(sincronizarActaConFormulario(acta({ tipoCebo: undefined }), f).tipoCebo).toBe('BLOQUE_10G');
  });

  it('sin formulación en la visita se conserva la que ya tenía el acta', () => {
    const f = formulario({ drtLocal: { ceboVisita: CEBO_VISITA_VACIO, ceboPropio: [], resultadosManual: [] } });
    expect(sincronizarActaConFormulario(acta({ tipoCebo: 'PELLETS' }), f).tipoCebo).toBe('PELLETS');
  });
});

describe('El acta resultante sigue validando con el contrato', () => {
  it('acta con lotes, componente, capturas, áreas y firmadoEn es válida', () => {
    const f = formulario({
      areas: 'Almacén',
      firma: FIRMA,
      firmanteNombre: 'Contacto',
      firmanteCargo: 'Jefe',
      firmaClienteEn: '2026-11-30T15:20:00.000Z',
      drtLocal: { ceboVisita: { ...CEBO_VISITA_VACIO, tipoCebo: 'BLOQUE_10G', componenteActivo: 'X', lote: 'L-1' }, ceboPropio: [], resultadosManual: [] },
    });
    const r = sincronizarActaConFormulario(
      acta({
        actividad: 'MONITOREO',
        tipoCebo: 'BLOQUE_10G',
        areaTratadaM2: 10,
        cebosInstalados: 0,
        cebosConsumidos: 0,
        cebosRepuestos: 0,
        tipoTrampa: 'NINGUNA',
        trampasInstaladas: 0,
        trampasActivadas: 0,
        horaTermino: '09:00',
      }),
      f,
    );
    const conCapturas = cambiarCapturaEspecie(r, 'R_RATTUS', 2);
    expect(ActaServicioDrtSchema.safeParse(conCapturas).success).toBe(true);
  });
});
