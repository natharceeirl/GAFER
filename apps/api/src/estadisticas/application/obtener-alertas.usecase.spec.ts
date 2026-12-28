import { ObtenerAlertasUseCase } from './obtener-alertas.usecase';
import type { AlertasRepository } from '../domain/ports/alertas.repository';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const AHORA = new Date('2026-12-03T15:00:00Z');

function repo(parcial: Partial<{ [K in keyof AlertasRepository]: Awaited<ReturnType<AlertasRepository[K]>> }> = {}) {
  const fake: jest.Mocked<AlertasRepository> = {
    parametrosSistema: jest.fn().mockResolvedValue(parcial.parametrosSistema ?? {}),
    certificados: jest.fn().mockResolvedValue(parcial.certificados ?? []),
    documentosEnRevision: jest.fn().mockResolvedValue(parcial.documentosEnRevision ?? []),
    solicitudesCorreccion: jest.fn().mockResolvedValue(parcial.solicitudesCorreccion ?? []),
    ultimosServicios: jest.fn().mockResolvedValue(parcial.ultimosServicios ?? []),
    planosConHistorial: jest.fn().mockResolvedValue(parcial.planosConHistorial ?? []),
    equiposConMantenimiento: jest.fn().mockResolvedValue(parcial.equiposConMantenimiento ?? []),
  };
  return fake;
}

describe('ObtenerAlertasUseCase (GAF-74)', () => {
  it('sin datos no hay alertas y usa 30 días de anticipación por defecto', async () => {
    expect(await new ObtenerAlertasUseCase(repo()).ejecutar(AHORA)).toEqual({ hoy: '2026-12-03', anticipacionCertificadoPorDefecto: 30, alertas: [] });
  });

  it('usa la anticipación del sistema y junta las categorías de la más grave a la más leve', async () => {
    const r = repo({
      parametrosSistema: { diasAnticipacionAlertaCertificado: 15 },
      certificados: [
        { servicioId: 's-lejos', tipoServicio: 'DRT', proyectoNombre: 'P', clienteId: CLIENTE, codigoCorto: 'QA001', vence: '2026-12-20', anticipacionCliente: undefined },
        { servicioId: 's-cerca', tipoServicio: 'DSF', proyectoNombre: 'P', clienteId: CLIENTE, codigoCorto: 'QA001', vence: '2026-12-10', anticipacionCliente: undefined },
        { servicioId: 's-vencido', tipoServicio: 'DSS', proyectoNombre: 'P', clienteId: CLIENTE, codigoCorto: 'QA001', vence: '2026-11-30', anticipacionCliente: undefined },
      ],
      ultimosServicios: [{ clienteId: CLIENTE, codigoCorto: 'QA001', ultimoServicio: '2026-01-10', alta: '2025-01-01' }],
      solicitudesCorreccion: [{
        documentoId: 'd1',
        codigo: 'INF-QA001-001-2026',
        clienteId: CLIENTE,
        codigoCorto: 'QA001',
        solicitadoPor: 'Inés López',
        motivo: 'Falta una observación.',
        solicitadaEn: AHORA,
        ultimaDevolucion: null,
      }],
    });

    const { anticipacionCertificadoPorDefecto, alertas } = await new ObtenerAlertasUseCase(r).ejecutar(AHORA);

    expect(anticipacionCertificadoPorDefecto).toBe(15);
    expect(alertas.map((a) => a.id)).toEqual([
      'CERTIFICADO_POR_VENCER:s-vencido',
      'CORRECCION_SOLICITADA:d1',
      'CERTIFICADO_POR_VENCER:s-cerca',
      `CLIENTE_SIN_SERVICIO:${CLIENTE}`,
    ]);
  });

  it('spec §7.5: suma el mantenimiento programado de equipos con la anticipación del sistema', async () => {
    const r = repo({
      parametrosSistema: { diasAnticipacionAlertaCertificado: 10 },
      equiposConMantenimiento: [
        { equipoId: 'eq-cerca', codigoInterno: 'EQ-1', nombre: 'Aspersora', proximoMantenimiento: '2026-12-10' },
        { equipoId: 'eq-lejos', codigoInterno: 'EQ-2', nombre: 'Nebulizadora', proximoMantenimiento: '2026-12-20' },
      ],
    });
    const { alertas } = await new ObtenerAlertasUseCase(r).ejecutar(AHORA);
    expect(alertas.map((a) => a.id)).toEqual(['EQUIPO_MANTENIMIENTO:eq-cerca']);
  });

  it('usa el día de Lima para incluir el límite de mantenimiento y distinguir hoy de vencido', async () => {
    const equipos = ['2026-12-02', '2026-12-03', '2027-01-02', '2027-01-03'].map((proximoMantenimiento, i) => ({
      equipoId: `eq-${i}`,
      codigoInterno: `EQ-${12 + i}`,
      nombre: 'Aspersora',
      proximoMantenimiento,
    }));

    const { hoy, alertas } = await new ObtenerAlertasUseCase(repo({ equiposConMantenimiento: equipos }))
      .ejecutar(new Date('2026-12-04T04:59:00Z'));

    expect(hoy).toBe('2026-12-03');
    expect(alertas.map(({ fecha, severidad }) => [fecha, severidad])).toEqual([
      ['2026-12-02', 'ALTA'],
      ['2026-12-03', 'MEDIA'],
      ['2027-01-02', 'MEDIA'],
    ]);
  });

  it('suma las alertas de inventario (stock bajo) leídas del módulo de Inventario', async () => {
    const insumoId = '44444444-4444-4444-8444-444444444444';
    const inventario = {
      alertas: jest.fn().mockResolvedValue({
        total: 1,
        items: [{ tipo: 'STOCK_BAJO', insumoId, nombreComercial: 'Producto Demo', unidadMedida: 'L', cantidadDisponible: 0, umbralMinimo: 2 }],
      }),
    };
    const r = repo({ ultimosServicios: [{ clienteId: CLIENTE, codigoCorto: 'QA001', ultimoServicio: '2026-01-10', alta: '2025-01-01' }] });

    const { alertas } = await new ObtenerAlertasUseCase(r, inventario).ejecutar(AHORA);

    expect(alertas.map((a) => [a.id, a.severidad])).toEqual([
      [`STOCK_BAJO:${insumoId}`, 'ALTA'],
      [`CLIENTE_SIN_SERVICIO:${CLIENTE}`, 'BAJA'],
    ]);
  });
});
