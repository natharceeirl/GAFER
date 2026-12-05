import { Kysely } from 'kysely';
import { EquipoAgenda, InsumoAgenda } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';

interface FilaServicio {
  insumos_autorizados: string[];
  equipos_autorizados: string[];
  dosis_referencial: Record<string, string>;
}

/**
 * Insumos y equipos autorizados de varios servicios, resueltos en dos consultas (no una por servicio).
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

  return (f: FilaServicio): { insumosAutorizados: InsumoAgenda[]; equiposAutorizados: EquipoAgenda[] } => ({
    insumosAutorizados: f.insumos_autorizados.flatMap((id) => {
      const i = insumos.find((x) => x.id === id);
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
