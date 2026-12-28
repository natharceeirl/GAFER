import { Kysely, sql } from 'kysely';
import { EquipoAgenda, InsumoAgenda, UltimaVisitaServicio } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';

interface FilaServicio {
  insumos_autorizados: string[];
  equipos_autorizados: string[];
  dosis_referencial: Record<string, string>;
}

/**
 * Insumos, lotes disponibles y equipos autorizados de varios servicios, cargados en lote.
 * La dosis es la del servicio si la tiene; si no, la estándar del insumo.
 */
export async function cargarCatalogoServicios(db: Kysely<GaferDatabase>, filas: FilaServicio[]) {
  const idsInsumo = [...new Set(filas.flatMap((f) => f.insumos_autorizados))];
  const idsEquipo = [...new Set(filas.flatMap((f) => f.equipos_autorizados))];
  const insumos = idsInsumo.length
    ? await db.selectFrom('insumos').select(['id', 'nombre_comercial', 'principio_activo', 'dosis_estandar', 'unidad_medida', 'registro_digesa', 'concentracion']).where('id', 'in', idsInsumo).execute()
    : [];
  const equipos = idsEquipo.length
    ? await db.selectFrom('equipos').select(['id', 'nombre', 'codigo_interno', 'tipo']).where('id', 'in', idsEquipo).execute()
    : [];
  const lotesFilas = idsInsumo.length
    ? await db
        .selectFrom('inventario_movimientos')
        .select([
          'insumo_id',
          sql<string>`btrim(lote)`.as('lote'),
          sql<string>`sum(cantidad)`.as('saldo'),
          sql<string | null>`to_char(max(fecha_vencimiento), 'YYYY-MM-DD')`.as('fecha_vencimiento'),
        ])
        .where('insumo_id', 'in', idsInsumo)
        .where(sql<boolean>`lote is not null and btrim(lote) <> ''`)
        .groupBy(['insumo_id', sql`btrim(lote)`])
        .having(sql<boolean>`sum(cantidad) > 0`)
        .orderBy(sql`max(created_at) desc`)
        .execute()
    : [];
  const lotesPorInsumo = new Map<string, typeof lotesFilas>();
  for (const fila of lotesFilas) {
    const lotes = lotesPorInsumo.get(fila.insumo_id);
    if (lotes) lotes.push(fila);
    else lotesPorInsumo.set(fila.insumo_id, [fila]);
  }

  return (f: FilaServicio): { insumosAutorizados: InsumoAgenda[]; equiposAutorizados: EquipoAgenda[] } => ({
    insumosAutorizados: f.insumos_autorizados.flatMap((id) => {
      const i = insumos.find((x) => x.id === id);
      const lotes = lotesPorInsumo.get(id);
      return i
        ? [
            {
              insumoId: i.id,
              nombreComercial: i.nombre_comercial,
              principioActivo: i.principio_activo,
              dosisReferencial: f.dosis_referencial[id] ?? i.dosis_estandar,
              unidadMedida: i.unidad_medida,
              // Para mostrarlos en la tarjeta del insumo sin conexión (requisito 9).
              ...(i.registro_digesa ? { registroDigesa: i.registro_digesa } : {}),
              ...(i.concentracion ? { concentracion: i.concentracion } : {}),
              ...(lotes
                ? {
                    lotesDisponibles: lotes.map((fila) => ({
                      lote: fila.lote,
                      cantidadDisponible: Number(fila.saldo),
                      unidadMedida: i.unidad_medida,
                      ...(fila.fecha_vencimiento ? { fechaVencimiento: fila.fecha_vencimiento } : {}),
                    })),
                  }
                : {}),
            },
          ]
        : [];
    }),
    equiposAutorizados: f.equipos_autorizados.flatMap((id) => {
      const e = equipos.find((x) => x.id === id);
      return e ? [{ id: e.id, nombre: e.nombre, codigoInterno: e.codigo_interno, tipo: e.tipo }] : [];
    }),
  });
}

function aObjeto(v: unknown): Record<string, unknown> {
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return {};
    }
  }
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function esUuid(v: unknown): v is string {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function listaTextos(v: unknown): string[] {
  return Array.isArray(v)
    ? [...new Set(v.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean))]
    : [];
}

function dispositivosSinCapturas(v: unknown): Array<{ codigo: string; ubicacion: string; estado: string }> {
  if (!Array.isArray(v)) return [];
  return v.flatMap((raw) => {
    const d = aObjeto(raw);
    const codigo = typeof d.codigo === 'string' ? d.codigo.trim() : '';
    const ubicacion = typeof d.ubicacion === 'string' ? d.ubicacion.trim() : '';
    const estado = typeof d.estado === 'string' ? d.estado.trim() : '';
    return codigo || ubicacion || estado ? [{ codigo, ubicacion, estado }] : [];
  });
}

function detalleServicioDesdePayloadPrevio(raw: unknown): Record<string, unknown> | undefined {
  const d = aObjeto(raw);
  const tipo = d.tipo;
  if (tipo === 'DSS') {
    const trampasLuz = dispositivosSinCapturas(d.trampasLuz);
    const estacionesInsectos = dispositivosSinCapturas(d.estacionesInsectos);
    return {
      tipo: 'DSS',
      insectosObjetivo: listaTextos(d.insectosObjetivo),
      insectoOtro: typeof d.insectoOtro === 'string' ? d.insectoOtro.trim() : '',
      trampasLuz,
      estacionesInsectos,
    };
  }
  if (tipo === 'DSF') {
    return {
      tipo: 'DSF',
      objetivos: listaTextos(d.objetivos),
      objetivoOtro: typeof d.objetivoOtro === 'string' ? d.objetivoOtro.trim() : '',
    };
  }
  if (tipo === 'LRA') {
    return {
      tipo: 'LRA',
      tipoReservorio: typeof d.tipoReservorio === 'string' ? d.tipoReservorio.trim() : '',
      ubicacion: typeof d.ubicacion === 'string' ? d.ubicacion.trim() : '',
      piso: typeof d.piso === 'string' ? d.piso.trim() : '',
      ...(typeof d.capacidadM3 === 'number' && Number.isFinite(d.capacidadM3) ? { capacidadM3: d.capacidadM3 } : {}),
      epp: listaTextos(d.epp),
      herramientas: listaTextos(d.herramientas),
    };
  }
  if (tipo === 'LTG') {
    return {
      tipo: 'LTG',
      ...(typeof d.capacidadL === 'number' && Number.isFinite(d.capacidadL) ? { capacidadL: d.capacidadL } : {}),
      epp: listaTextos(d.epp),
      herramientas: listaTextos(d.herramientas),
    };
  }
  return undefined;
}

export async function cargarUltimaVisitaServicios(
  db: Kysely<GaferDatabase>,
  servicioIds: string[],
  equiposAutorizadosPorServicio?: Map<string, Set<string>>,
): Promise<Map<string, UltimaVisitaServicio>> {
  const ids = [...new Set(servicioIds)];
  if (ids.length === 0) return new Map();

  const inspecciones = await db
    .selectFrom('inspecciones')
    .distinctOn('servicio_id')
    .select(['id', 'servicio_id', sql<string>`to_char(fecha_ejecucion, 'YYYY-MM-DD')`.as('fecha'), 'snapshot_catalogos'])
    .where('servicio_id', 'in', ids)
    .where('estado', 'in', ['CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO'])
    .orderBy('servicio_id')
    .orderBy('fecha_ejecucion', 'desc')
    .orderBy('created_at', 'desc')
    .execute();
  if (inspecciones.length === 0) return new Map();

  const registros = await db
    .selectFrom('inspecciones_auditoria')
    .distinctOn('inspeccion_id')
    .select(['inspeccion_id', 'payload_nuevo'])
    .where('inspeccion_id', 'in', inspecciones.map((i) => i.id))
    .where('accion', '=', 'REGISTRO_SERVICIO_CAMPO')
    .orderBy('inspeccion_id')
    .orderBy('server_received_at', 'desc')
    .orderBy('id', 'desc')
    .execute();
  const payloadPorInspeccion = new Map(registros.map((r) => [r.inspeccion_id, r.payload_nuevo]));
  const ultimasVisitas = new Map<string, UltimaVisitaServicio>();

  for (const inspeccion of inspecciones) {
    const payload = aObjeto(payloadPorInspeccion.get(inspeccion.id));
    const areas = typeof payload.areas === 'string' ? payload.areas.trim() : '';
    const metodos = Array.isArray(payload.metodos)
      ? [...new Set(payload.metodos
          .filter((metodo: unknown): metodo is string => typeof metodo === 'string')
          .map((metodo) => metodo.trim())
          .filter(Boolean))]
      : [];

    const snapshot = aObjeto(inspeccion.snapshot_catalogos);
    let equipos = Array.isArray(snapshot.equipos)
      ? snapshot.equipos
          .map((item: unknown) => {
            if (typeof item === 'string') return item;
            const { equipoId, id } = aObjeto(item);
            return esUuid(equipoId) ? equipoId : id;
          })
          .filter(esUuid)
      : [];
    if (equipos.length === 0 && Array.isArray(payload.equipos)) {
      equipos = payload.equipos.filter(esUuid);
    }
    const autorizados = equiposAutorizadosPorServicio?.get(inspeccion.servicio_id);
    const detalleServicio = detalleServicioDesdePayloadPrevio(payload.detalleServicio);
    ultimasVisitas.set(inspeccion.servicio_id, {
      fecha: inspeccion.fecha,
      ...(areas ? { areas } : {}),
      metodos,
      equipos: [...new Set(equipos)].filter((id) => !autorizados || autorizados.has(id)),
      ...(detalleServicio ? { detalleServicio } : {}),
    });
  }

  return ultimasVisitas;
}
