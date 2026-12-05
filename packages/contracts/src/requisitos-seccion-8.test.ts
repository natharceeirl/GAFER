import { describe, expect, it } from 'vitest';
import { ActaServicioDrtSchema, FirmaConformidadDrtSchema, TipoCeboDrtSchema } from './drt';
import { CerrarInspeccionSchema, PersonalCierreSchema } from './inspeccion';
import { InsumoAgendaSchema } from './visita';

const firmas = {
  personalResponsableNombre: 'Técnico',
  personalResponsableCargo: 'Operador',
  clienteConformidadNombre: 'Contacto',
  clienteConformidadCargo: 'Jefe',
  fecha: '2026-11-03',
  firmaDigitalBase64: 'data:image/png;base64,mock',
};

const acta = {
  servicioId: 'a1b2c3d4-e5f6-4a8b-9c0d-1e2f3a4b5c6d',
  clienteRazonSocial: 'CLIENTE PRUEBA',
  sedeDireccion: 'Calle 123',
  fecha: '2026-11-03',
  areaTratadaM2: 100,
  horaInicio: '09:00',
  horaTermino: '10:00',
  actividad: 'MONITOREO',
  tipoCebo: 'BLOQUE_10G',
  cebosInstalados: 10,
  cebosConsumidos: 2,
  cebosRepuestos: 2,
  tipoTrampa: 'NINGUNA',
  trampasInstaladas: 0,
  trampasActivadas: 0,
  firmas,
};

describe('Firma del cliente con fecha y hora (requisito 18)', () => {
  it('acepta firmadoEn como fecha-hora ISO', () => {
    expect(FirmaConformidadDrtSchema.safeParse({ ...firmas, firmadoEn: '2026-11-03T15:20:00.000Z' }).success).toBe(true);
  });

  it('rechaza un firmadoEn que no es fecha-hora', () => {
    expect(FirmaConformidadDrtSchema.safeParse({ ...firmas, firmadoEn: '03/11/2026' }).success).toBe(false);
  });

  it('una firma sin firmadoEn (teléfonos ya instalados) sigue siendo válida', () => {
    expect(FirmaConformidadDrtSchema.safeParse(firmas).success).toBe(true);
  });
});

describe('Cebo: lotes, componente activo y "otro" (requisito 10)', () => {
  it('acepta hasta dos lotes con su vencimiento y el componente activo', () => {
    const r = ActaServicioDrtSchema.safeParse({
      ...acta,
      componenteActivo: 'Principio demo',
      lotes: [{ lote: 'L-1', vencimiento: '2027-05-01' }, { lote: 'L-2' }],
    });
    expect(r.success).toBe(true);
  });

  it('rechaza más de dos lotes y lotes sin número', () => {
    expect(ActaServicioDrtSchema.safeParse({ ...acta, lotes: [{ lote: 'a' }, { lote: 'b' }, { lote: 'c' }] }).success).toBe(false);
    expect(ActaServicioDrtSchema.safeParse({ ...acta, lotes: [{ lote: ' ' }] }).success).toBe(false);
  });

  it('acepta el tipo de cebo OTRO con su descripción', () => {
    expect(TipoCeboDrtSchema.safeParse('OTRO').success).toBe(true);
    expect(ActaServicioDrtSchema.safeParse({ ...acta, tipoCebo: 'OTRO', tipoCeboOtro: 'Gel raticida' }).success).toBe(true);
  });

  it('un acta antigua sin lotes ni componente activo sigue siendo válida', () => {
    expect(ActaServicioDrtSchema.safeParse(acta).success).toBe(true);
  });
});

describe('Roedores capturados por especie (requisito 10)', () => {
  it('acepta la cantidad por especie además de la lista de especies', () => {
    const r = ActaServicioDrtSchema.safeParse({
      ...acta,
      roedoresDetectados: ['MUS_MUSCULUS'],
      capturasPorEspecie: [{ especie: 'MUS_MUSCULUS', cantidad: 3 }],
    });
    expect(r.success).toBe(true);
  });

  it('rechaza cantidades negativas o especies repetidas', () => {
    expect(ActaServicioDrtSchema.safeParse({ ...acta, capturasPorEspecie: [{ especie: 'MUS_MUSCULUS', cantidad: -1 }] }).success).toBe(false);
    expect(
      ActaServicioDrtSchema.safeParse({
        ...acta,
        capturasPorEspecie: [
          { especie: 'R_RATTUS', cantidad: 1 },
          { especie: 'R_RATTUS', cantidad: 2 },
        ],
      }).success,
    ).toBe(false);
  });
});

describe('Áreas atendidas en la cabecera (requisitos 5-7)', () => {
  it('el acta acepta las áreas como texto opcional', () => {
    expect(ActaServicioDrtSchema.safeParse({ ...acta, areas: 'Almacén, cocina' }).success).toBe(true);
  });
});

describe('Personal del cierre con cargo, DNI y rol (requisitos 17 y 21)', () => {
  it('acepta el detalle del personal', () => {
    const r = CerrarInspeccionSchema.safeParse({
      personalDetalle: [
        { nombre: 'Persona Uno', cargo: 'Técnico', dni: '12345678', rol: 'OPERADOR_TECNICO' },
        { nombre: 'Persona Dos', cargo: 'Supervisor de campo', rol: 'SUPERVISOR_CAMPO' },
      ],
    });
    expect(r.success).toBe(true);
  });

  it('rechaza un DNI que no tiene 8 dígitos o un rol desconocido', () => {
    expect(PersonalCierreSchema.safeParse({ nombre: 'A', cargo: 'Técnico', dni: '123', rol: 'OPERADOR_TECNICO' }).success).toBe(false);
    expect(PersonalCierreSchema.safeParse({ nombre: 'A', cargo: 'Técnico', rol: 'JEFE' }).success).toBe(false);
  });

  it('un cierre sin detalle de personal sigue siendo válido', () => {
    expect(CerrarInspeccionSchema.safeParse({ consumos: [] }).success).toBe(true);
  });
});

describe('Insumo de la agenda con registro DIGESA y concentración (requisito 9)', () => {
  const insumo = {
    insumoId: 'a1b2c3d4-e5f6-4a8b-9c0d-1e2f3a4b5c6d',
    nombreComercial: 'Producto demo',
    principioActivo: 'Principio demo',
    dosisReferencial: '10 ml/L',
    unidadMedida: 'L',
  };

  it('acepta registro DIGESA y concentración', () => {
    const r = InsumoAgendaSchema.parse({ ...insumo, registroDigesa: 'RD-0001', concentracion: '25 %' });
    expect(r).toMatchObject({ registroDigesa: 'RD-0001', concentracion: '25 %' });
  });

  it('una agenda guardada antes (sin esos datos) sigue siendo válida', () => {
    expect(InsumoAgendaSchema.safeParse(insumo).success).toBe(true);
  });
});
