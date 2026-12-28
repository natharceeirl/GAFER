import { describe, it, expect } from 'vitest';
import {
  ActaServicioDrtSchema,
  ActividadDrtSchema,
  TipoCeboDrtSchema,
  TipoTrampaDrtSchema,
  EspecieRoedorDrtSchema,
  ItemEstacionPlanillaSchema,
} from './drt';
import { EstadoEstacionPlanillaSchema } from './inspeccion';

describe('Contrato ActaServicioDrt (GAF-103)', () => {
  it('valida un acta completa con las 8 secciones oficiales', () => {
    const dataValida = {
      servicioId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
      clienteRazonSocial: 'ALMACENES CENTRALES S.A.C.',
      sedeDireccion: 'Av. Industrial 456, Callao',
      fecha: '2026-11-03',
      areaTratadaM2: 1250.5,
      horaInicio: '08:30',
      horaTermino: '11:45',
      actividad: 'MONITOREO',
      tipoCebo: 'BLOQUE_10G',
      cebosInstalados: 50,
      cebosConsumidos: 12,
      cebosRepuestos: 12,
      tipoTrampa: 'MECANICA',
      trampasInstaladas: 20,
      trampasActivadas: 3,
      roedoresDetectados: ['R_NORVEGICUS', 'MUS_MUSCULUS'],
      resultadosRecomendaciones: 'Se evidencia actividad leve en perímetro norte.',
      observacionesCliente: 'Conforme con el cambio de cebos.',
      firmas: {
        personalResponsableNombre: 'Juan Perez',
        personalResponsableCargo: 'Técnico Aplicador',
        clienteConformidadNombre: 'Carlos Gomez',
        clienteConformidadCargo: 'Jefe de Planta',
        fecha: '2026-11-03',
        firmaDigitalBase64: 'data:image/png;base64,mock',
      },
      planillaEstaciones: [
        { numero: 1, estado: 'SIN_ACTIVIDAD' },
        { numero: 2, estado: 'CON_CONSUMO', consumoGramos: 10, repuestoGramos: 10 },
        { numero: 3, estado: 'SIN_ACCESO', observaciones: 'Puerta con candado' },
        { numero: 4, estado: 'EXTRAVIADA', observaciones: 'Cebadera destruida por montacarga' },
      ],
    };

    const resultado = ActaServicioDrtSchema.safeParse(dataValida);
    expect(resultado.success).toBe(true);
  });

  describe('nada se completa por defecto y las reglas entre campos se cumplen', () => {
    const completa = {
      servicioId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
      clienteRazonSocial: 'CLIENTE PRUEBA',
      sedeDireccion: 'Calle 123',
      fecha: '2026-11-03',
      areaTratadaM2: 100,
      horaInicio: '09:00',
      horaTermino: '10:00',
      actividad: 'EVALUACION',
      tipoCebo: 'NINGUNO',
      cebosInstalados: 0,
      cebosConsumidos: 0,
      cebosRepuestos: 0,
      tipoTrampa: 'NINGUNA',
      trampasInstaladas: 0,
      trampasActivadas: 0,
      firmas: {
        personalResponsableNombre: 'Tecnico',
        personalResponsableCargo: 'Operador',
        clienteConformidadNombre: 'Cliente',
        clienteConformidadCargo: 'Supervisor',
        fecha: '2026-11-03',
        firmaDigitalBase64: 'data:image/svg+xml;base64,PHN2Zz48cGF0aCBkPSJNIDAgMCBMIDEwIDEwIi8+PC9zdmc+',
      },
    };

    it('acepta un acta completa; solo observaciones, roedores y planilla pueden quedar vacías', () => {
      expect(ActaServicioDrtSchema.safeParse(completa).success).toBe(true);
    });

    it.each(['cebosInstalados', 'cebosConsumidos', 'cebosRepuestos', 'trampasInstaladas', 'trampasActivadas'])(
      'rechaza el acta si falta %s (no se convierte en 0)',
      (campo) => {
        const { [campo]: _omitido, ...sinCampo } = completa as Record<string, unknown>;
        const r = ActaServicioDrtSchema.safeParse(sinCampo);
        expect(r.success).toBe(false);
        if (!r.success) expect(r.error.issues.some((i) => i.path[0] === campo)).toBe(true);
      },
    );

    it('permite omitir o dejar nulo areaTratadaM2 (opcional en campo, Bloque 14/20)', () => {
      const { areaTratadaM2: _omitido, ...sinArea } = completa as Record<string, unknown>;
      expect(ActaServicioDrtSchema.safeParse(sinArea).success).toBe(true);
      expect(ActaServicioDrtSchema.safeParse({ ...sinArea, areaTratadaM2: null }).success).toBe(true);
    });

    it('rechaza una hora de término igual o anterior a la de inicio', () => {
      expect(ActaServicioDrtSchema.safeParse({ ...completa, horaTermino: '09:00' }).success).toBe(false);
      expect(ActaServicioDrtSchema.safeParse({ ...completa, horaTermino: '08:00' }).success).toBe(false);
    });

    it('rechaza cebos consumidos por encima de los instalados más los repuestos', () => {
      expect(ActaServicioDrtSchema.safeParse({ ...completa, cebosInstalados: 5, cebosConsumidos: 6 }).success).toBe(false);
      expect(ActaServicioDrtSchema.safeParse({ ...completa, cebosInstalados: 5, cebosRepuestos: 1, cebosConsumidos: 6 }).success).toBe(true);
    });

    it('rechaza más trampas activadas que instaladas', () => {
      expect(ActaServicioDrtSchema.safeParse({ ...completa, trampasInstaladas: 2, trampasActivadas: 3 }).success).toBe(false);
    });

    it('acepta el mismo número en planos distintos y rechaza el repetido en el mismo plano', () => {
      const P1 = '11111111-1111-4111-8111-111111111111';
      const P2 = '22222222-2222-4222-8222-222222222222';
      const ok = [
        { numero: 1, estado: 'SIN_ACTIVIDAD', planoId: P1 },
        { numero: 1, estado: 'CON_CONSUMO', planoId: P2 },
      ];
      expect(ActaServicioDrtSchema.safeParse({ ...completa, planillaEstaciones: ok }).success).toBe(true);
      const repetido = [...ok, { numero: 1, estado: 'SIN_ACTIVIDAD', planoId: P1 }];
      const r = ActaServicioDrtSchema.safeParse({ ...completa, planillaEstaciones: repetido });
      expect(r.success).toBe(false);
      if (!r.success) expect(r.error.issues[0].message).toBe('La estación 1 está repetida en el plano');
    });

    it('rechaza números de estación repetidos en la planilla', () => {
      const planillaEstaciones = [
        { numero: 1, estado: 'SIN_ACTIVIDAD' },
        { numero: 1, estado: 'CON_CONSUMO' },
      ];
      expect(ActaServicioDrtSchema.safeParse({ ...completa, planillaEstaciones }).success).toBe(false);
    });
  });

  it('exige nombre, cargo y firma del cliente cuando responsableNoDisponible es false (F6)', () => {
    const baseActa = {
      servicioId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
      clienteRazonSocial: 'CLIENTE PRUEBA',
      sedeDireccion: 'Calle 123',
      fecha: '2026-11-03',
      horaInicio: '09:00',
      horaTermino: '10:00',
      actividad: 'MONITOREO' as const,
      tipoCebo: 'BLOQUE_10G' as const,
      tipoTrampa: 'MECANICA' as const,
      areaTratadaM2: 100,
      cebosInstalados: 0,
      cebosConsumidos: 0,
      cebosRepuestos: 0,
      trampasInstaladas: 0,
      trampasActivadas: 0,
      fotos: [],
    };

    const sinConformidad = ActaServicioDrtSchema.safeParse({
      ...baseActa,
      firmas: {
        personalResponsableNombre: 'Tecnico',
        personalResponsableCargo: 'Operador',
        fecha: '2026-11-03',
        responsableNoDisponible: false,
      },
    });
    expect(sinConformidad.success).toBe(false);
    if (!sinConformidad.success) {
      const rutas = sinConformidad.error.issues.map((i) => i.path.join('.'));
      expect(rutas).toContain('firmas.clienteConformidadNombre');
      expect(rutas).toContain('firmas.clienteConformidadCargo');
      expect(rutas).toContain('firmas.firmaDigitalBase64');
    }

    const conArchivoFirma = ActaServicioDrtSchema.safeParse({
      ...baseActa,
      firmas: {
        personalResponsableNombre: 'Tecnico',
        personalResponsableCargo: 'Operador',
        clienteConformidadNombre: 'Carlos Gomez',
        clienteConformidadCargo: 'Jefe de Planta',
        fecha: '2026-11-03',
        responsableNoDisponible: false,
        firmaArchivoId: '11111111-2222-4333-8444-555555555555',
        firmaRutaLocalRelativa: 'inspections/INS_1/signatures/SIG_1.png',
      },
    });
    expect(conArchivoFirma.success).toBe(true);

    const responsableAusente = ActaServicioDrtSchema.safeParse({
      ...baseActa,
      firmas: {
        personalResponsableNombre: 'Tecnico',
        personalResponsableCargo: 'Operador',
        fecha: '2026-11-03',
        responsableNoDisponible: true,
        motivoNoDisponible: 'Sede sin supervisor en turno nocturno',
      },
    });
    expect(responsableAusente.success).toBe(true);
  });

  it('rechaza estados de estación no soportados o números no enteros/positivos en ItemEstacionPlanillaSchema', () => {
    expect(
      ItemEstacionPlanillaSchema.safeParse({ numero: 1, estado: 'DESCONOCIDO' }).success,
    ).toBe(false);
    expect(
      ItemEstacionPlanillaSchema.safeParse({ numero: -5, estado: 'SIN_ACTIVIDAD' }).success,
    ).toBe(false);
    expect(
      ItemEstacionPlanillaSchema.safeParse({ numero: 0, estado: 'SIN_ACTIVIDAD' }).success,
    ).toBe(false);
    expect(
      ItemEstacionPlanillaSchema.safeParse({ numero: 1.5, estado: 'SIN_ACTIVIDAD' }).success,
    ).toBe(false);
    expect(
      ItemEstacionPlanillaSchema.safeParse({
        numero: 1,
        estado: 'CON_CONSUMO',
        consumoGramos: -10,
        repuestoGramos: 5,
      }).success,
    ).toBe(false);
    expect(
      ItemEstacionPlanillaSchema.safeParse({
        numero: 1,
        estado: 'CON_CONSUMO',
        consumoGramos: 10,
        repuestoGramos: -5,
      }).success,
    ).toBe(false);
  });

  it('rechaza servicioId que no cumpla formato UUID', () => {
    const baseValida = {
      clienteRazonSocial: 'CLIENTE PRUEBA',
      sedeDireccion: 'Calle 123',
      fecha: '2026-11-03',
      horaInicio: '09:00',
      horaTermino: '10:00',
      actividad: 'EVALUACION' as const,
      tipoCebo: 'NINGUNO' as const,
      tipoTrampa: 'NINGUNA' as const,
      firmas: {
        personalResponsableNombre: 'Tecnico',
        personalResponsableCargo: 'Operador',
        clienteConformidadNombre: 'Cliente',
        clienteConformidadCargo: 'Supervisor',
        fecha: '2026-11-03',
        firmaDigitalBase64: 'data:image/svg+xml;base64,PHN2Zz48cGF0aCBkPSJNIDAgMCBMIDEwIDEwIi8+PC9zdmc+',
      },
    };

    expect(
      ActaServicioDrtSchema.safeParse({
        ...baseValida,
        servicioId: 's1111111-1111-4000-8000-000000000001',
      }).success,
    ).toBe(false);
    expect(
      ActaServicioDrtSchema.safeParse({
        ...baseValida,
        servicioId: 'contingencia-b1a2c3d4',
      }).success,
    ).toBe(false);
  });

  it('valida los enums oficiales de actividad, cebos, trampas y especies', () => {
    expect(ActividadDrtSchema.options).toEqual(['EVALUACION', 'INSTALACION', 'MONITOREO', 'EMERGENCIA']);
    expect(TipoCeboDrtSchema.options).toContain('BLOQUE_5G');
    expect(TipoTrampaDrtSchema.options).toContain('PEGATINA');
    expect(EspecieRoedorDrtSchema.options).toEqual(['R_RATTUS', 'R_NORVEGICUS', 'MUS_MUSCULUS']);
    expect(EstadoEstacionPlanillaSchema.options).toContain('SIN_ACCESO');
    expect(EstadoEstacionPlanillaSchema.options).toContain('EXTRAVIADA');
  });

  it('GAF-102: la estación de la planilla lleva el tipo de dispositivo que elige el técnico (opcional)', () => {
    const item = { numero: 1, estado: 'SIN_ACTIVIDAD' };
    expect(ItemEstacionPlanillaSchema.safeParse({ ...item, tipoDispositivo: 'TRAMPA_CAPTURA' }).success).toBe(true);
    expect(ItemEstacionPlanillaSchema.safeParse(item).success).toBe(true);
    expect(ItemEstacionPlanillaSchema.safeParse({ ...item, tipoDispositivo: 'TRAMPA_SIN_ESPECIFICAR' }).success).toBe(false);
  });
});
