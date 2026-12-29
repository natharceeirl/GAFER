import { describe, it, expect } from 'vitest';
import {
  crearFormularioCampo,
  clasificarTipoServicio,
  estadoAvancePaso,
  validarCierre,
  errorHorario,
  validarCamposCierre,
  sinEquiposAutorizados,
  cerrarFormulario,
  registrarGuardado,
  aCerrarInspeccionPayload,
  conNumerosNormalizados,
  tipoDocumentoDe,
  completarZonasInsumos,
  cambiarAreasAtendidas,
  marcarSinAplicacion,
  type FormularioCampo,
  type ResumenPaso,
  INSUMOS_CATALOGO_SEMILLA,
  EQUIPOS_CATALOGO_SEMILLA,
} from './formulario-campo';
import { esFirmaDataUriValida } from './firma-svg';
import { generarPngFirmaBase64 } from './firma-png';

const FIRMA_VALIDA = generarPngFirmaBase64([
  [
    { x: 10, y: 20 },
    { x: 80, y: 60 },
    { x: 140, y: 30 },
  ],
]);

describe('formulario-campo (Mobile §4, §8.2, §8.3)', () => {
  const mockCliente = {
    id: 'cli-001',
    codigo: 'ALICORP',
    razonSocial: 'ALICORP S.A.A.',
  };

  const mockSede = {
    id: 'sede-001',
    nombre: 'PLANTA_CALLAO',
    direccion: 'Av. Argentina 4793',
  };

  const mockServicio = {
    id: 'srv-001',
    tipo: 'DESRATIZACION Y CONTROL MURINO',
    tipoServicio: 'DRT' as const,
    requiereCertificado: true,
    insumosAutorizados: [
      {
        insumoId: INSUMOS_CATALOGO_SEMILLA[1].id,
        nombreComercial: INSUMOS_CATALOGO_SEMILLA[1].nombreComercial,
        dosisReferencial: '1 bloque (20 g) por estación',
      },
    ],
    dosisReferencial: {
      [INSUMOS_CATALOGO_SEMILLA[1].id]: '1 bloque (20 g) por estación',
    },
    equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[0].id],
  };

  function formularioBase(): FormularioCampo {
    return crearFormularioCampo({
      cliente: mockCliente,
      sede: mockSede,
      servicio: mockServicio,
      fecha: '2026-11-03',
      horaInicio: '08:30',
      tecnicoNombre: 'Marco Ponce',
    });
  }

  function formularioCompleto(): FormularioCampo {
    const f = formularioBase();
    return {
      ...f,
      metodos: ['Cebado'],
      insumos: [
        {
          ...f.insumos[0],
          aplicado: true,
          lote: 'L-2026-09A',
          vencimiento: '2027-11-01',
          cantidad: '200',
          unidad: 'g',
          zonas: 'Perímetro exterior y garita 2',
        },
      ],
      temperatura: '22',
      humedad: '65',
      viento: '12',
      estadoGeneral: 'Regular',
      nivelInfestacion: 'Bajo',
      hallazgos: ['Actividad de roedores en área perimetral'],
      hallazgosDetalle: 'Se observaron huellas en zócalo exterior.',
      acciones: ['Refuerzo de cebado perimetral'],
      observaciones: ['Acceso normal a todas las zonas asignadas'],
      observacionesLibre: 'Cebaderos perimetrales inspeccionados.',
      recomendaciones: ['Mantener despejada la franja de 30 cm de los zócalos'],
      personalDetalle: [{ nombre: 'Marco Ponce', cargo: 'Técnico', dni: '45678912' }],
      firma: FIRMA_VALIDA,
      firmaTecnico: FIRMA_VALIDA,
      firmanteNombre: 'Julio Valdivia',
      firmanteCargo: 'Supervisor de Planta',
      certificadoEntregado: true,
      certificadoNumero: 'CERT-ALICORP-001-2026',
      certificadoEmision: '2026-11-03',
      certificadoVencimiento: '2026-12-03',
    };
  }

  describe('estado de avance de los pasos', () => {
    const paso: ResumenPaso = {
      numero: 3,
      titulo: 'Métodos de aplicación',
      estado: 'sinRevisar',
      faltan: 0,
      texto: 'Sin revisar',
    };

    it('distingue un paso prellenado de uno revisado y completo', () => {
      expect(estadoAvancePaso(paso)).toBe('prellenado');
      expect(estadoAvancePaso({ ...paso, estado: 'completo', texto: 'Completo' })).toBe('completo');
    });

    it('muestra como pendiente un paso con faltantes aun antes de abrirlo', () => {
      expect(estadoAvancePaso({ ...paso, faltan: 1 })).toBe('pendiente');
    });

    it('las fotos son opcionales salvo que la validación detecte un problema', () => {
      const fotos = { ...paso, titulo: 'Fotos de evidencia' };
      expect(estadoAvancePaso(fotos)).toBe('opcional');
      expect(estadoAvancePaso({ ...fotos, estado: 'completo' })).toBe('opcional');
      expect(estadoAvancePaso({ ...fotos, estado: 'faltan', faltan: 1 })).toBe('pendiente');
    });
  });

  describe('crearFormularioCampo (§8.2 - Precarga)', () => {
    it('precarga identificación de cliente, sede y servicio', () => {
      const f = formularioBase();
      expect(f.estado).toBe('BORRADOR');
      expect(f.clienteRazon).toBe('ALICORP S.A.A.');
      expect(f.proyectoNombre).toBe('PLANTA_CALLAO');
      expect(f.servicioId).toBe('srv-001');
      expect(f.tipoServicio).toBe('DRT');
      expect(f.requiereCertificado).toBe(true);
    });

    it('lista los insumos autorizados con su dosis referencial, sin marcarlos como aplicados ni copiar la dosis (§8.2)', () => {
      const f = formularioBase();
      expect(f.insumos).toHaveLength(1);
      expect(f.insumos[0].insumoId).toBe(INSUMOS_CATALOGO_SEMILLA[1].id);
      expect(f.insumos[0].dosisReferencial).toBe('1 bloque (20 g) por estación');
      expect(f.insumos[0].nombreComercial).toBe('DemoRaticida Bloque B');
      expect(f.insumos[0].aplicado).toBe(false);
      expect(f.insumos[0].dosisReal).toBe('');
    });

    it('sin insumos ni equipos autorizados no precarga ninguno (nada inventado)', () => {
      const f = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        servicio: { id: 'd1111111-1111-4000-8000-000000000009', tipo: 'DESRATIZACION' },
      });
      expect(f.insumos).toEqual([]);
      expect(f.equipos).toEqual([]);
      expect(f.equiposCatalogo).toBeUndefined();
    });

    it('precarga equipos autorizados asignados', () => {
      const f = formularioBase();
      expect(f.equipos).toContain(EQUIPOS_CATALOGO_SEMILLA[0].id);
    });

    it('precarga lotes, unidad y datos de la última visita con los equipos aún autorizados', () => {
      const [primero, segundo, anterior] = EQUIPOS_CATALOGO_SEMILLA;
      const lotesDisponibles = [{ lote: 'LOTE-A', cantidadDisponible: 12, unidadMedida: 'L' }];
      const f = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        servicio: {
          ...mockServicio,
          equiposAutorizados: [primero.id, segundo.id],
          insumosAutorizados: [{ insumoId: 'insumo-externo', unidadMedida: 'L', lotesDisponibles }],
          ultimaVisita: {
            fecha: '2026-10-03',
            areas: ' Almacén y patio ',
            metodos: [' Estaciones ', 'Estaciones', '', '  ', 'Inspección'],
            equipos: [anterior.id, segundo.id],
          },
        },
      });

      // DRT: «Aplicado» y el lote los toma el insumo del cebo de la visita (ver acta-prellenado).
      expect(f.insumos[0]).toMatchObject({ lotesDisponibles, unidad: 'l', aplicado: false, lote: '' });
      expect(f.areas).toBe('Almacén y patio');
      expect(f.metodos).toEqual(['Estaciones', 'Inspección']);
      expect(f.equipos).toEqual([segundo.id]);
      expect(f.equiposCatalogo?.map((equipo) => equipo.id)).toEqual([primero.id, segundo.id]);
      expect(f.prellenadoDesdeFecha).toBe('2026-10-03');
    });

    it('mantiene los equipos autorizados y el método genérico si la última visita no aporta opciones válidas', () => {
      const equiposAutorizados = EQUIPOS_CATALOGO_SEMILLA.slice(0, 2).map((equipo) => equipo.id);
      const f = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        servicio: {
          ...mockServicio,
          equiposAutorizados,
          ultimaVisita: { fecha: '2026-10-03', areas: '  ', metodos: [' '], equipos: [EQUIPOS_CATALOGO_SEMILLA[2].id] },
        },
      });
      expect(f.equipos).toEqual(equiposAutorizados);
      expect(f.metodos).toEqual(['Cebado']);
      expect(f.areas).toBeUndefined();
    });

    it('asigna métodos por defecto coherentes en servicios de limpieza (LRA/LTG/LTS/LAM)', () => {
      const metodo = (tipoServicio: 'LRA' | 'LTG' | 'LTS' | 'LAM') =>
        crearFormularioCampo({
          cliente: mockCliente,
          sede: mockSede,
          servicio: { ...mockServicio, tipo: tipoServicio, tipoServicio },
        }).metodos;
      expect(metodo('LRA')).toEqual(['Lavado y cepillado']);
      expect(metodo('LTG')).toEqual(['Extracción y limpieza manual']);
      expect(metodo('LTS')).toEqual(['Extracción y limpieza manual']);
      expect(metodo('LAM')).toEqual(['Lavado y cepillado']);
    });

    it('permite cerrar un servicio de limpieza sin insumos químicos asignados', () => {
      const f = {
        ...formularioCompleto(),
        tipoServicio: 'LTG' as const,
        detalleServicio: { tipo: 'LTG' as const, capacidadL: 100, epp: [], herramientas: [] },
        insumos: [],
      };
      expect(validarCierre(f)).toEqual({});
      expect(validarCamposCierre(f)).toEqual({});
    });

    it('prellena detalleServicio de DSS desde ultimaVisita sin capturas ni volumenSolucionL', () => {
      const f = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        servicio: {
          ...mockServicio,
          tipo: 'DESINSECTACION',
          tipoServicio: 'DSS',
          ultimaVisita: {
            fecha: '2026-11-20',
            areas: 'Cocina',
            metodos: ['Aspersión'],
            equipos: [],
            detalleServicio: {
              tipo: 'DSS',
              volumenSolucionL: 15,
              insectosObjetivo: ['Cucarachas'],
              insectoOtro: '',
              trampasLuz: [{ codigo: 'TL-01', ubicacion: 'Ingreso', estado: 'Instalada', capturas: 7 }],
              estacionesInsectos: [],
            },
          },
        },
      });
      expect(f.detalleServicio?.tipo).toBe('DSS');
      if (f.detalleServicio?.tipo === 'DSS') {
        expect(f.detalleServicio.volumenSolucionL).toBeUndefined();
        expect(f.detalleServicio.insectosObjetivo).toEqual(['Cucarachas']);
        expect(f.detalleServicio.trampasLuz).toHaveLength(1);
        expect(f.detalleServicio.trampasLuz[0]).toMatchObject({
          codigo: 'TL-01',
          ubicacion: 'Ingreso',
          estado: 'Instalada',
          capturas: undefined,
        });
      }
    });

    it('incluye al técnico en la lista de personal participante', () => {
      const f = formularioBase();
      expect(f.personal).toContain('Marco Ponce');
    });
  });

  describe('validarCierre (§4 - Validación por bloques)', () => {
    it('el cierre no envía los datos locales de la visita DRT (drtLocal)', () => {
      const f = { ...formularioCompleto(), drtLocal: { ceboVisita: { lote: 'L', segundoLote: false, lote2: '' }, ceboPropio: ['#1'], resultadosManual: [] } };
      const cerrado = cerrarFormulario(f, 'Marco Ponce', '2026-04-15T10:00:00.000Z');
      expect('drtLocal' in cerrado).toBe(false);
      expect(cerrado.estado).toBe('ENVIADO_A_REVISION');
    });

    it.each([['09:30', '10:00'], ['10:00', '10:00']])('no deja cerrar con término %s e inicio %s, salvo en DRT, que valida su propia acta', (horaFin, horaInicio) => {
      const f = { ...formularioCompleto(), tipoServicio: 'DSS' as const, horaInicio, horaFin };
      const mensaje = 'La hora de término debe ser posterior a la de inicio';
      expect(errorHorario(f)).toBe(mensaje);
      expect(validarCierre(f).personal).toBe(mensaje);
      expect(validarCamposCierre(f).horaFin).toBe(mensaje);
      expect(errorHorario({ ...f, horaFin: '10:01' })).toBeNull();
      expect(errorHorario({ ...f, horaFin: '' })).toBeNull();
      expect(errorHorario({ ...f, tipoServicio: 'DRT' })).toBeNull();
    });

    it('permite cerrar un formulario completo sin errores', () => {
      const errores = validarCierre(formularioCompleto());
      expect(errores).toEqual({});
    });

    it.each(['DSF', 'LRA', 'LTG', 'LTS', 'LAM'] as const)('permite cerrar %s sin nivel de infestación y exige el estado general', (tipoServicio) => {
      const detalleServicio = tipoServicio === 'DSF'
        ? { tipo: 'DSF' as const, objetivos: ['Virus'], objetivoOtro: '' }
        : tipoServicio === 'LRA'
          ? { tipo: 'LRA' as const, tipoReservorio: 'Cisterna', ubicacion: '', piso: '', capacidadM3: 1, epp: [], herramientas: [] }
          : tipoServicio === 'LTG'
            ? { tipo: 'LTG' as const, capacidadL: 1, epp: [], herramientas: [] }
            : undefined;
      const f = { ...formularioCompleto(), tipoServicio, detalleServicio, nivelInfestacion: '' };
      expect(validarCierre(f)).toEqual({});
      expect(validarCamposCierre(f)).toEqual({});

      const sinEstado = { ...f, estadoGeneral: '' };
      expect(validarCierre(sinEstado).diagnostico).toBe('Indique el estado general.');
      expect(validarCamposCierre(sinEstado)).toEqual({ 'diagnostico.estadoGeneral': 'Seleccione el estado general del área.' });
    });

    it.each(['DRT', 'DSS'] as const)('exige nivel de infestación al cerrar %s', (tipoServicio) => {
      const f = { ...formularioCompleto(), tipoServicio, nivelInfestacion: '' };
      expect(validarCierre(f).diagnostico).toBe('Indique el nivel de infestación.');
      expect(validarCamposCierre(f)['diagnostico.nivelInfestacion']).toBe('Seleccione el nivel de infestación.');
    });

    it('exige los campos personalizados obligatorios en el paso de su bloque (§4.5)', () => {
      const campo = { campoId: 'c1', bloque: 'METODOS' as const, etiqueta: 'Boquilla', tipo: 'TEXTO' as const, requerido: true, valor: null };
      const f = { ...formularioCompleto(), camposPersonalizados: [campo] };
      expect(validarCierre(f)).toEqual({ metodos: 'Complete: Boquilla.' });
      expect(validarCamposCierre(f)['personalizado.c1']).toBe('Este dato es obligatorio.');
      expect(validarCierre({ ...f, camposPersonalizados: [{ ...campo, valor: 'Cónica' }] })).toEqual({});
    });

    it('bloquea el cierre de un formulario recién abierto e indica los bloques faltantes', () => {
      const errores = validarCierre(formularioBase());
      expect(errores.insumos).toBeDefined();
      // Las condiciones ambientales son opcionales: vacías no bloquean el cierre.
      expect(errores.condiciones).toBeUndefined();
      expect(errores.diagnostico).toBeDefined();
      expect(errores.conformidad).toBeDefined();
    });

    it('exige al menos un técnico y un equipo', () => {
      const f = { ...formularioCompleto(), personal: [], equipos: [] };
      const errores = validarCierre(f);
      expect(errores.personal).toBeDefined();
      expect(errores.equipos).toBeDefined();
    });

    it('un servicio sin equipos autorizados no exige equipos para cerrar (no hay qué elegir)', () => {
      const base = formularioCompleto();
      const sinAutorizados = { ...base, equipos: [], equiposCatalogo: [] };
      expect(validarCierre(sinAutorizados).equipos).toBeUndefined();
      expect(validarCamposCierre(sinAutorizados).equipos).toBeUndefined();
      expect(sinEquiposAutorizados(sinAutorizados)).toBe(true);
      // Con equipos autorizados la regla sigue igual.
      expect(validarCierre({ ...base, equipos: [] }).equipos).toBeDefined();
      expect(validarCamposCierre({ ...base, equipos: [] }).equipos).toBeDefined();
    });

    it('exige lote, vencimiento, cantidad > 0 y zonas en los insumos aplicados', () => {
      const f = formularioCompleto();
      expect(validarCierre({ ...f, insumos: [{ ...f.insumos[0], lote: '' }] }).insumos).toBeDefined();
      expect(validarCierre({ ...f, insumos: [{ ...f.insumos[0], cantidad: '0' }] }).insumos).toBeDefined();
      expect(validarCierre({ ...f, insumos: [{ ...f.insumos[0], zonas: '' }] }).insumos).toBeDefined();
      expect(validarCierre({ ...f, insumos: [{ ...f.insumos[0], vencimiento: '' }] }).insumos).toBeDefined();
    });

    it('las condiciones ambientales vacías no bloquean el cierre; lo escrito debe estar en rango', () => {
      const f = formularioCompleto();
      expect(validarCierre({ ...f, temperatura: '', humedad: '', viento: '' }).condiciones).toBeUndefined();
      expect(validarCierre({ ...f, temperatura: '', humedad: '40', viento: '' }).condiciones).toBeUndefined();
    });

    it('valida rangos estrictos de condiciones ambientales', () => {
      const f = formularioCompleto();
      expect(validarCierre({ ...f, temperatura: '85' }).condiciones).toBeDefined(); // > 60 °C
      expect(validarCierre({ ...f, humedad: '150' }).condiciones).toBeDefined(); // > 100 %
      expect(validarCierre({ ...f, viento: '-5' }).condiciones).toBeDefined(); // < 0
    });

    it('acepta que el responsable no estuvo disponible sin requerir firma', () => {
      const f: FormularioCampo = {
        ...formularioCompleto(),
        responsableNoDisponible: true,
        firma: null,
        firmanteNombre: '',
        firmanteCargo: '',
      };
      expect(validarCierre(f).conformidad).toBeUndefined();
    });

    it('exige cargo y DNI de 8 dígitos de cada integrante del personal', () => {
      const f = formularioCompleto();
      expect(validarCierre(f).personal).toBeUndefined();
      const sinDni = { ...f, personalDetalle: [{ nombre: 'Marco Ponce', cargo: 'Técnico', dni: '1234' }] };
      expect(validarCierre(sinDni).personal).toMatch(/DNI/);
      expect(validarCamposCierre(sinDni)['personal.0.dni']).toMatch(/8 dígitos/);
      const sinCargo = { ...f, personalDetalle: [{ nombre: 'Marco Ponce', cargo: '', dni: '45678912' }] };
      expect(validarCierre(sinCargo).personal).toMatch(/cargo/);
      expect(validarCamposCierre(sinCargo)['personal.0.cargo']).toBeDefined();
      // Un borrador anterior (solo nombres) pide completar cargo y DNI.
      const { personalDetalle: _omitido, ...viejo } = f;
      expect(validarCierre(viejo as FormularioCampo).personal).toBeDefined();
    });

    it('exige la firma del técnico responsable aunque el responsable del cliente no estuviera', () => {
      const sinFirma = { ...formularioCompleto(), firmaTecnico: null };
      expect(validarCierre(sinFirma).conformidad).toMatch(/técnico responsable/);
      expect(validarCamposCierre(sinFirma)['conformidad.firmaTecnico']).toBeDefined();
      const clienteAusente = { ...sinFirma, responsableNoDisponible: true, firma: null, firmanteNombre: '', firmanteCargo: '' };
      expect(validarCierre(clienteAusente).conformidad).toMatch(/técnico responsable/);
    });

    it('la firma del supervisor es opcional, pero si se envía debe ser válida', () => {
      const f = formularioCompleto();
      expect(validarCierre({ ...f, firmaSupervisor: null }).conformidad).toBeUndefined();
      expect(validarCierre({ ...f, firmaSupervisor: FIRMA_VALIDA }).conformidad).toBeUndefined();
      expect(validarCierre({ ...f, firmaSupervisor: 'no-es-una-firma' }).conformidad).toMatch(/supervisor/);
      expect(validarCamposCierre({ ...f, firmaSupervisor: 'no-es-una-firma' })['conformidad.firmaSupervisor']).toBeDefined();
    });

    it('exige responder Sí o No a "¿Se entregó el certificado?" solo cuando el servicio emite certificado', () => {
      const sinResponder = { ...formularioCompleto(), certificadoEntregado: undefined };
      expect(validarCierre(sinResponder).conformidad).toMatch(/entregó el certificado/);
      expect(validarCamposCierre(sinResponder)['conformidad.certificadoEntregado']).toMatch(/Sí o No/);
      // "No" es una respuesta válida: la obligación es contestar, no entregar.
      const no = { ...formularioCompleto(), certificadoEntregado: false };
      expect(validarCierre(no).conformidad).toBeUndefined();
      expect(validarCamposCierre(no)['conformidad.certificadoEntregado']).toBeUndefined();
      const sinCertificado = { ...sinResponder, requiereCertificado: false };
      expect(validarCierre(sinCertificado).conformidad).toBeUndefined();
      expect(validarCamposCierre(sinCertificado)['conformidad.certificadoEntregado']).toBeUndefined();
    });

    it('el número y las fechas del certificado no se piden: los asigna el servidor (requisito 19)', () => {
      const f = { ...formularioCompleto(), certificadoNumero: '', certificadoEmision: '', certificadoVencimiento: '' };
      expect(validarCierre(f)).toEqual({});
    });
  });

  describe('guardado parcial y cierre (§8.2, §8.3)', () => {
    it('guarda parcialmente registrando usuario, fecha/hora y manteniéndose en BORRADOR', () => {
      const f = registrarGuardado(formularioBase(), 'm.ponce', '2026-11-03 09:15');
      expect(f.estado).toBe('BORRADOR');
      expect(f.guardados).toHaveLength(1);
      expect(f.guardados[0].accion).toBe('Guardado parcial');
      expect(f.guardados[0].usuario).toBe('m.ponce');
    });

    it('cierra el formulario y lo pasa a ENVIADO_A_REVISION', () => {
      const f = cerrarFormulario(formularioCompleto(), 'm.ponce', '2026-11-03 10:45');
      expect(f.estado).toBe('ENVIADO_A_REVISION');
      expect(f.guardados.some((g) => g.accion === 'Cierre de inspección')).toBe(true);
      expect(f.guardados.some((g) => g.accion === 'Enviado a revisión')).toBe(true);
    });

    it('lanza error al intentar cerrar un formulario con bloques incompletos', () => {
      expect(() => cerrarFormulario(formularioBase(), 'm.ponce', '2026-11-03 10:45')).toThrow(
        /no está completo/,
      );
    });
  });

  describe('aCerrarInspeccionPayload', () => {
    it('mapea los insumos y equipos al contrato estándar CerrarInspeccion', () => {
      const payload = aCerrarInspeccionPayload(formularioCompleto());
      expect(payload.consumos).toBeDefined();
      expect(payload.consumos?.length).toBe(1);
      expect(payload.consumos?.[0].insumoId).toBe(INSUMOS_CATALOGO_SEMILLA[1].id);
      expect(payload.consumos?.[0].lote).toBe('L-2026-09A');
      expect(payload.consumos?.[0].cantidadUtilizada).toBe(200);
      // GAF-108: el informe muestra vencimiento, unidad y zonas tal como se registraron en campo.
      expect(payload.consumos?.[0]).toMatchObject({ vencimiento: '2027-11-01', unidad: 'g', zonas: 'Perímetro exterior y garita 2' });
      expect(payload.equiposIds).toEqual([EQUIPOS_CATALOGO_SEMILLA[0].id]);
    });
  });

  describe('tipoDocumentoDe (§2)', () => {
    it('desratización (DRT) genera REPORTE; otros servicios generan INFORME', () => {
      expect(tipoDocumentoDe('DRT')).toBe('REPORTE');
      expect(tipoDocumentoDe('DSF')).toBe('INFORME');
      expect(tipoDocumentoDe('DSS')).toBe('INFORME');
    });
  });

  describe('correcciones de revisión PR #34 (F4, F5, F7, F9)', () => {
    it('clasifica servicios combinados DRT correctamente sin confundirlos con DSS (F4)', () => {
      expect(clasificarTipoServicio('DESINSECTACION Y DESRATIZACION (DRT)')).toBe('DRT');
      expect(clasificarTipoServicio('DESINSECTACION Y DESRATIZACION')).toBe('DRT');
      expect(clasificarTipoServicio('Desinsectación y Desratización')).toBe('DRT');
      expect(clasificarTipoServicio('CONTROL DE ROEDORES (MURINO)')).toBe('DRT');
      expect(clasificarTipoServicio('DESINSECTACION')).toBe('DSS');
      expect(clasificarTipoServicio('DESINFECCION AMBIENTAL')).toBe('DSF');
      // Si se especifica tipoServicio explícito, prevalece
      expect(clasificarTipoServicio('DESINSECTACION Y DESRATIZACION', 'DSS')).toBe('DSS');

      const fCombinado = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        servicio: {
          id: 'd1111111-1111-4000-8000-000000000001',
          tipo: 'DESINSECTACION Y DESRATIZACION',
        },
        tecnicoNombre: 'Marco Ponce',
      });
      expect(fCombinado.tipoServicio).toBe('DRT');
      expect(fCombinado.metodos).toContain('Cebado');
      expect(tipoDocumentoDe(fCombinado.tipoServicio)).toBe('REPORTE');
    });

    it('conserva metadatos de equipos autorizados fuera del catálogo semilla (F5)', () => {
      const equipoCustom = {
        id: 'e9999999-9999-4000-8000-000000000088',
        codigoInterno: 'EQ-CUSTOM-88',
        nombre: 'Cámara térmica FLIR',
        tipo: 'MEDICION',
      };
      const f = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        servicio: {
          id: 'd1111111-1111-4000-8000-000000000002',
          tipo: 'DESINFECCION AMBIENTAL',
          equiposAutorizados: [equipoCustom],
        },
      });
      expect(f.equipos).toEqual([equipoCustom.id]);
      expect(f.equiposCatalogo).toEqual([equipoCustom]);
    });

    it('genera un PNG real y rechaza firmas simuladas, SVG o corruptas en validarCierre (F7)', () => {
      expect(() => generarPngFirmaBase64([])).toThrow();
      expect(() => generarPngFirmaBase64([[{ x: 1, y: 1 }]])).toThrow();
      expect(esFirmaDataUriValida(FIRMA_VALIDA)).toBe(true);
      expect(FIRMA_VALIDA.startsWith('data:image/png;base64,iVBORw0KGgo')).toBe(true);

      for (const firma of [
        'data:image/png;base64,mockFirmaTrace-1700000000000',
        'data:image/svg+xml;base64,PHN2Zz48cGF0aC8+PC9zdmc+',
        'data:image/png;base64,AAAAAAAAAAAA',
      ]) {
        expect(esFirmaDataUriValida(firma)).toBe(false);
        expect(validarCierre({ ...formularioCompleto(), firma }).conformidad).toBeDefined();
      }
    });

    it('valida formato ISO calendario AAAA-MM-DD en vencimiento de insumos y fechas de certificado (F9)', () => {
      const f = formularioCompleto();

      // Vencimiento de insumo con formato inválido o fecha inexistente
      expect(
        validarCierre({ ...f, insumos: [{ ...f.insumos[0], vencimiento: 'abc' }] }).insumos,
      ).toBeDefined();
      expect(
        validarCierre({ ...f, insumos: [{ ...f.insumos[0], vencimiento: '30/06/2028' }] }).insumos,
      ).toBeDefined();
      expect(
        validarCierre({ ...f, insumos: [{ ...f.insumos[0], vencimiento: '2027-02-29' }] }).insumos,
      ).toBeDefined();

    });
  });

  describe('precarga de la segunda visita (§8.2, D3) y aplicación por defecto (D2a-8)', () => {
    const INSUMO = '55555555-5555-4555-8555-555555555555';
    const servicioDss = (extra: Record<string, unknown> = {}) => ({
      ...mockServicio,
      tipo: 'DESINSECTACION',
      tipoServicio: 'DSS' as const,
      insumosAutorizados: [{ insumoId: INSUMO, nombreComercial: 'Cipermetrina', unidadMedida: 'L' }],
      ...extra,
    });

    it('trae el contacto, el diagnóstico, las acciones, observaciones y recomendaciones de la última visita (editables)', () => {
      const f = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        servicio: servicioDss({
          ultimaVisita: {
            fecha: '2026-11-03',
            metodos: [],
            equipos: [],
            contacto: { nombre: 'Rosa Díaz', cargo: 'Jefa de almacén' },
            diagnostico: {
              estadoGeneral: 'Bueno',
              tipoInfestacion: 'Leve',
              hallazgos: ['Fisuras o hendiduras en paredes'],
              hallazgosDetalle: 'Fisura en muro norte',
              acciones: ['Sellado preventivo de accesos'],
              observaciones: ['Acceso normal a todas las zonas asignadas'],
              observacionesLibre: 'Sin novedad',
              recomendaciones: ['Evitar almacenamiento directo en el suelo'],
            },
          },
        }),
      });

      expect(f).toMatchObject({
        firmanteNombre: 'Rosa Díaz',
        firmanteCargo: 'Jefa de almacén',
        estadoGeneral: 'Bueno',
        tipoInfestacion: 'Leve',
        hallazgos: ['Fisuras o hendiduras en paredes'],
        hallazgosDetalle: 'Fisura en muro norte',
        acciones: ['Sellado preventivo de accesos'],
        observaciones: ['Acceso normal a todas las zonas asignadas'],
        observacionesLibre: 'Sin novedad',
        recomendaciones: ['Evitar almacenamiento directo en el suelo'],
        nivelInfestacion: '',
      });
      expect(f.firma).toBeNull();
    });

    it('en primera visita precarga contactoSede cuando no hay ultimaVisita, y prioriza ultimaVisita.contacto', () => {
      const primera = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        servicio: servicioDss({
          contactoSede: { nombre: 'María Sede', cargo: 'Jefa de Operaciones' },
          ultimaVisita: null,
        }),
      });
      expect(primera.firmanteNombre).toBe('María Sede');
      expect(primera.firmanteCargo).toBe('Jefa de Operaciones');

      const siguiente = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        servicio: servicioDss({
          contactoSede: { nombre: 'María Sede', cargo: 'Jefa de Operaciones' },
          ultimaVisita: {
            fecha: '2026-11-03',
            metodos: [],
            equipos: [],
            contacto: { nombre: 'Rosa Díaz', cargo: 'Jefa de almacén' },
          },
        }),
      });
      expect(siguiente.firmanteNombre).toBe('Rosa Díaz');
      expect(siguiente.firmanteCargo).toBe('Jefa de almacén');
    });

    it('con un solo insumo lo marca «Aplicado», con las zonas de las áreas atendidas y el lote único del inventario', () => {
      const f = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        fecha: '2026-12-01',
        servicio: servicioDss({
          insumosAutorizados: [{
            insumoId: INSUMO,
            nombreComercial: 'Cipermetrina',
            unidadMedida: 'L',
            lotesDisponibles: [{ lote: 'L-07', cantidadDisponible: 3, unidadMedida: 'L', fechaVencimiento: '2027-06-30' }],
          }],
          ultimaVisita: { fecha: '2026-11-03', areas: 'Cocina y almacén', metodos: [], equipos: [] },
        }),
      });
      expect(f.insumos[0]).toMatchObject({ aplicado: true, zonas: 'Cocina y almacén', lote: 'L-07', vencimiento: '2027-06-30', cantidad: '' });
    });

    it('con varios insumos no marca ninguno; un lote vencido no se elige solo y, entre varios, se propone el que vence primero', () => {
      const lotes = [
        { lote: 'L-01', cantidadDisponible: 3, unidadMedida: 'L', fechaVencimiento: '2026-11-30' },
      ];
      const f = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        fecha: '2026-12-01',
        servicio: servicioDss({
          insumosAutorizados: [
            { insumoId: INSUMO, unidadMedida: 'L', lotesDisponibles: lotes },
            { insumoId: '66666666-6666-4666-8666-666666666666', unidadMedida: 'L', lotesDisponibles: [
              { lote: 'A', cantidadDisponible: 1, unidadMedida: 'L', fechaVencimiento: '2028-01-31' }, { lote: 'B', cantidadDisponible: 1, unidadMedida: 'L', fechaVencimiento: '2027-01-31' },
            ] },
          ],
        }),
      });
      expect(f.insumos.map((i) => [i.aplicado, i.lote])).toEqual([[false, ''], [false, 'B']]);
    });

    it('sin inventario descargado propone el lote de la última visita; con inventario, manda el inventario', () => {
      const ultimaVisita = {
        fecha: '2026-11-03',
        metodos: [],
        equipos: [],
        insumos: [{ insumoId: INSUMO, lote: 'L-PREVIO', vencimiento: '2027-01-31' }],
      };
      const sinInventario = crearFormularioCampo({ cliente: mockCliente, sede: mockSede, fecha: '2026-12-01', servicio: servicioDss({ ultimaVisita }) });
      expect(sinInventario.insumos[0]).toMatchObject({ lote: 'L-PREVIO', vencimiento: '2027-01-31' });

      const agotado = crearFormularioCampo({
        cliente: mockCliente,
        sede: mockSede,
        fecha: '2026-12-01',
        servicio: servicioDss({
          ultimaVisita,
          insumosAutorizados: [{ insumoId: INSUMO, unidadMedida: 'L', lotesDisponibles: [
            { lote: 'L-1', cantidadDisponible: 1, unidadMedida: 'L' }, { lote: 'L-2', cantidadDisponible: 1, unidadMedida: 'L' },
          ] }],
        }),
      });
      expect(agotado.insumos[0].lote).toBe('L-1');
    });
  });

  describe('zonas tratadas que siguen a las áreas atendidas (D2a-8)', () => {
    const insumo = (zonas: string, aplicado = true) => ({
      insumoId: 'i', aplicado, lote: '', vencimiento: '', cantidad: '', unidad: '', zonas,
    });

    it('completa las zonas vacías de los insumos aplicados', () => {
      expect(completarZonasInsumos([insumo(''), insumo('', false), insumo('Patio')], ' Cocina ').map((i) => i.zonas))
        .toEqual(['Cocina', '', 'Patio']);
    });

    it('al cambiar las áreas, las zonas que eran las áreas anteriores se actualizan; las escritas a mano no', () => {
      const f = { ...crearFormularioCampo({ cliente: mockCliente, sede: mockSede, servicio: mockServicio }), areas: 'PLANTA_CALLAO' };
      const conInsumos = { ...f, insumos: [insumo('PLANTA_CALLAO'), insumo('Patio'), insumo('')] };
      const cambiado = cambiarAreasAtendidas(conInsumos, 'Cocina y almacén');
      expect(cambiado.areas).toBe('Cocina y almacén');
      expect(cambiado.insumos.map((i) => i.zonas)).toEqual(['Cocina y almacén', 'Patio', 'Cocina y almacén']);
    });
  });

  describe('«Sin aplicación en esta visita» (D2b)', () => {
    function sinNada(): FormularioCampo {
      const f = formularioCompleto();
      return { ...f, insumos: f.insumos.map((i) => ({ ...i, aplicado: false, lote: '', vencimiento: '', cantidad: '' })) };
    }

    it('sin insumo aplicado el cierre lo exige, salvo que se declare «Sin aplicación»', () => {
      expect(validarCierre(sinNada()).insumos).toBeDefined();
      expect(validarCamposCierre(sinNada()).insumos).toBeDefined();
      const declarado = marcarSinAplicacion(sinNada(), true);
      expect(validarCierre(declarado)).toEqual({});
      expect(validarCamposCierre(declarado)).toEqual({});
    });

    it('marcarla desmarca los insumos aplicados; desmarcarla no inventa nada', () => {
      const declarado = marcarSinAplicacion(formularioCompleto(), true);
      expect(declarado.sinAplicacion).toBe(true);
      expect(declarado.insumos.every((i) => !i.aplicado)).toBe(true);
      expect(marcarSinAplicacion(declarado, false)).toMatchObject({ sinAplicacion: false });
    });

    it('el cierre declara sin aplicación y no envía consumos; con un insumo aplicado no se puede cerrar así', () => {
      expect(aCerrarInspeccionPayload(marcarSinAplicacion(sinNada(), true))).toMatchObject({ consumos: [], sinAplicacion: true });
      expect(aCerrarInspeccionPayload(formularioCompleto())).not.toHaveProperty('sinAplicacion');
      const contradictorio = { ...formularioCompleto(), sinAplicacion: true };
      expect(validarCierre(contradictorio).insumos).toMatch(/Sin aplicación/);
    });
  });

  describe('coma decimal en los números escritos', () => {
    const conDecimales = () => {
      const base = crearFormularioCampo({
        cliente: { razonSocial: 'Cliente Demo' },
        sede: { nombre: 'Planta Norte' },
        servicio: {
          id: 's1', tipo: 'DESINSECTACION', tipoServicio: 'DSS',
          insumosAutorizados: [{ insumoId: 'insecticida', nombreComercial: 'Insecticida', unidadMedida: 'L' }],
        },
        fecha: '2026-12-28',
      });
      return {
        ...base,
        temperatura: '22,5', humedad: '65,4', viento: '10,2',
        insumos: base.insumos.map((i) => ({ ...i, aplicado: true, lote: 'L-1', vencimiento: '2027-06-30', cantidad: '2,5', zonas: 'Patio' })),
      };
    };

    it('acepta «2,5» como cantidad y como condición ambiental', () => {
      const f = conDecimales();
      expect(validarCierre(f).insumos).toBeUndefined();
      expect(validarCierre(f).condiciones).toBeUndefined();
      const campos = validarCamposCierre(f);
      expect(Object.keys(campos).filter((c) => c.startsWith('insumos') || c.startsWith('condiciones'))).toEqual([]);
      expect(validarCamposCierre({ ...f, temperatura: '60,5' })['condiciones.temperatura']).toBeDefined();
      expect(validarCamposCierre({ ...f, temperatura: '2,5,1' })['condiciones.temperatura']).toBeDefined();
    });

    it('el cierre descuenta 2.5', () => {
      expect(aCerrarInspeccionPayload(conDecimales()).consumos).toEqual([expect.objectContaining({ cantidadUtilizada: 2.5 })]);
    });

    it('al cerrar, el formulario que se envía lleva los números con punto', () => {
      expect(conNumerosNormalizados(conDecimales())).toMatchObject({
        temperatura: '22.5', humedad: '65.4', viento: '10.2', insumos: [{ cantidad: '2.5' }],
      });
      expect(conNumerosNormalizados({ ...conDecimales(), viento: 'Leve, norte' }).viento).toBe('Leve, norte');
    });
  });

  it('una lista vacía de lotes (sin stock) llega al formulario y no propone el lote agotado de la última visita', () => {
    const crear = (lotesDisponibles: [] | undefined) => crearFormularioCampo({
      cliente: { razonSocial: 'Cliente Demo' },
      sede: { nombre: 'Planta Norte' },
      servicio: {
        id: 's1', tipo: 'DESINSECTACION', tipoServicio: 'DSS',
        insumosAutorizados: [{ insumoId: 'insecticida', unidadMedida: 'L', ...(lotesDisponibles ? { lotesDisponibles } : {}) }],
        ultimaVisita: { fecha: '2026-11-01', metodos: [], equipos: [], insumos: [{ insumoId: 'insecticida', lote: 'L-AGOTADO' }] },
      },
      fecha: '2026-12-28',
    }).insumos[0];
    expect(crear([])).toMatchObject({ lotesDisponibles: [], lote: '' });
    expect(crear(undefined)).toMatchObject({ lote: 'L-AGOTADO' });
    expect(crear(undefined)).not.toHaveProperty('lotesDisponibles');
  });
});
