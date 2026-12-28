import {
  CompiledQuery,
  DatabaseConnection,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  QueryResult,
} from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { cargarCatalogoServicios, cargarUltimaVisitaServicios } from './catalogo-servicio';

function crearKyselyMock(...resultados: unknown[][]) {
  const consultas: CompiledQuery[] = [];
  const conexion: DatabaseConnection = {
    async executeQuery<R>(consulta: CompiledQuery): Promise<QueryResult<R>> {
      const filas = resultados[consultas.length];
      consultas.push(consulta);
      if (!filas) throw new Error(`Consulta inesperada: ${consulta.sql}`);
      return { rows: filas as R[] };
    },
    async *streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
      return;
    },
  };
  const driver = new DummyDriver();
  jest.spyOn(driver, 'acquireConnection').mockResolvedValue(conexion);
  const db = new Kysely<GaferDatabase>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (db) => new PostgresIntrospector(db),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  return { db, consultas };
}

describe('cargarCatalogoServicios', () => {
  it('agrupa los lotes con saldo positivo e incluye el vencimiento cuando está registrado', async () => {
    const insumo = {
      id: 'insumo-1',
      nombre_comercial: 'Insumo',
      principio_activo: 'Principio activo',
      dosis_estandar: '5 ml/L',
      unidad_medida: 'L',
      registro_digesa: null,
      concentracion: null,
    };
    const fila = {
      insumos_autorizados: ['insumo-1', 'insumo-2'],
      equipos_autorizados: [],
      dosis_referencial: {},
    };
    const { db, consultas } = crearKyselyMock(
      [insumo, { ...insumo, id: 'insumo-2' }],
      [
        { insumo_id: 'insumo-1', lote: 'L-02', saldo: '2.50', fecha_vencimiento: '2027-02-28' },
        { insumo_id: 'insumo-1', lote: 'L-01', saldo: '1.25', fecha_vencimiento: null },
      ],
    );

    const catalogoDe = await cargarCatalogoServicios(db, [fila, fila]);
    const [conLotes, sinLotes] = catalogoDe(fila).insumosAutorizados;

    expect(conLotes.lotesDisponibles).toEqual([
      { lote: 'L-02', cantidadDisponible: 2.5, unidadMedida: 'L', fechaVencimiento: '2027-02-28' },
      { lote: 'L-01', cantidadDisponible: 1.25, unidadMedida: 'L' },
    ]);
    expect(sinLotes).not.toHaveProperty('lotesDisponibles');
    expect(consultas).toHaveLength(2);
    expect(consultas[1].sql).toContain('from "inventario_movimientos"');
    expect(consultas[1].sql).toContain(`to_char(max(fecha_vencimiento), 'YYYY-MM-DD') as "fecha_vencimiento"`);
    expect(consultas[1].sql).toContain("lote is not null and btrim(lote) <> ''");
    expect(consultas[1].sql).toContain('group by "insumo_id", btrim(lote) having sum(cantidad) > 0 order by max(created_at) desc');
    expect(consultas[1].parameters).toEqual(fila.insumos_autorizados);
  });

  it('omite la consulta de lotes cuando no hay insumos autorizados', async () => {
    const { db, consultas } = crearKyselyMock();
    const fila = { insumos_autorizados: [], equipos_autorizados: [], dosis_referencial: {} };

    const catalogoDe = await cargarCatalogoServicios(db, [fila]);

    expect(catalogoDe(fila)).toEqual({ insumosAutorizados: [], equiposAutorizados: [] });
    expect(consultas).toEqual([]);
  });
});

describe('cargarUltimaVisitaServicios', () => {
  it('devuelve un mapa vacío sin consultar cuando no hay servicios', async () => {
    const { db, consultas } = crearKyselyMock();

    expect(await cargarUltimaVisitaServicios(db, [])).toEqual(new Map());
    expect(consultas).toEqual([]);
  });

  it('omite la auditoría cuando no hay inspecciones cerradas', async () => {
    const { db, consultas } = crearKyselyMock([]);

    expect(await cargarUltimaVisitaServicios(db, ['servicio-1'])).toEqual(new Map());
    expect(consultas).toHaveLength(1);
  });

  it('lee registros de campo de varios servicios y prioriza equipos autorizados del snapshot', async () => {
    const equipo1 = '11111111-1111-4111-8111-111111111111';
    const equipo2 = '22222222-2222-4222-8222-222222222222';
    const equipo3 = '33333333-3333-4333-8333-333333333333';
    const { db, consultas } = crearKyselyMock(
      [
        {
          id: 'inspeccion-1',
          servicio_id: 'servicio-1',
          fecha: '2026-10-03',
          snapshot_catalogos: {
            equipos: [{ equipoId: equipo1 }, { equipoId: equipo1 }, { equipoId: 'invalido', id: equipo2 }, equipo3],
          },
        },
        {
          id: 'inspeccion-2',
          servicio_id: 'servicio-2',
          fecha: '2026-10-05',
          snapshot_catalogos: '{"equipos":[{"equipoId":"invalido"}]}',
        },
        {
          id: 'inspeccion-3',
          servicio_id: 'servicio-3',
          fecha: '2026-10-07',
          snapshot_catalogos: { equipos: [equipo2] },
        },
      ],
      [
        {
          inspeccion_id: 'inspeccion-1',
          payload_nuevo: { areas: '  Almacén  ', metodos: [' Aspersión', 'Aspersión ', '', null], equipos: [equipo3] },
        },
        {
          inspeccion_id: 'inspeccion-2',
          payload_nuevo: JSON.stringify({ areas: ' Patio ', metodos: ['Nebulización '], equipos: [equipo3, equipo3, 'invalido'] }),
        },
        { inspeccion_id: 'inspeccion-3', payload_nuevo: '{json inválido' },
      ],
    );
    const autorizados = new Map([['servicio-1', new Set([equipo1, equipo2])], ['servicio-3', new Set<string>()]]);

    const resultado = await cargarUltimaVisitaServicios(db, ['servicio-1', 'servicio-1', 'servicio-2', 'servicio-3'], autorizados);

    expect(resultado).toEqual(new Map([
      ['servicio-1', { fecha: '2026-10-03', areas: 'Almacén', metodos: ['Aspersión'], equipos: [equipo1, equipo2] }],
      ['servicio-2', { fecha: '2026-10-05', areas: 'Patio', metodos: ['Nebulización'], equipos: [equipo3] }],
      ['servicio-3', { fecha: '2026-10-07', metodos: [], equipos: [] }],
    ]));
    expect(consultas).toHaveLength(2);
    expect(consultas[0].sql).toContain('distinct on ("servicio_id")');
    expect(consultas[0].sql).toContain('order by "servicio_id", "fecha_ejecucion" desc, "created_at" desc');
    expect(consultas[0].parameters).toEqual(['servicio-1', 'servicio-2', 'servicio-3', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO']);
    expect(consultas[1].sql).toContain('distinct on ("inspeccion_id")');
    expect(consultas[1].sql).toContain('order by "inspeccion_id", "server_received_at" desc, "id" desc');
    expect(consultas[1].parameters).toEqual(['inspeccion-1', 'inspeccion-2', 'inspeccion-3', 'REGISTRO_SERVICIO_CAMPO']);
  });

  it('conserva detalleServicio estático de DSS sin capturas ni volumen de solución', async () => {
    const { db } = crearKyselyMock(
      [{ id: 'insp-dss', servicio_id: 'srv-dss', fecha: '2026-11-20', snapshot_catalogos: {} }],
      [
        {
          inspeccion_id: 'insp-dss',
          payload_nuevo: {
            areas: 'Cocina',
            metodos: ['Aspersión'],
            detalleServicio: {
              tipo: 'DSS',
              volumenSolucionL: 20,
              insectosObjetivo: ['Cucarachas', 'Otros'],
              insectoOtro: 'Pulgas',
              trampasLuz: [{ id: 'tmp-1', codigo: 'TL-01', ubicacion: 'Ingreso', estado: 'Instalada', capturas: 9 }],
              estacionesInsectos: [{ id: 'tmp-2', codigo: 'EI-01', ubicacion: 'Almacén', estado: 'Con mantenimiento', capturas: 3 }],
            },
          },
        },
      ],
    );

    const resultado = await cargarUltimaVisitaServicios(db, ['srv-dss']);

    expect(resultado.get('srv-dss')).toEqual({
      fecha: '2026-11-20',
      areas: 'Cocina',
      metodos: ['Aspersión'],
      equipos: [],
      detalleServicio: {
        tipo: 'DSS',
        insectosObjetivo: ['Cucarachas', 'Otros'],
        insectoOtro: 'Pulgas',
        trampasLuz: [{ codigo: 'TL-01', ubicacion: 'Ingreso', estado: 'Instalada' }],
        estacionesInsectos: [{ codigo: 'EI-01', ubicacion: 'Almacén', estado: 'Con mantenimiento' }],
      },
    });
  });
});
