import type { Kysely, Transaction } from 'kysely';
import type { CorreccionRegistrada } from '@gafer/contracts';
import type { GaferDatabase } from '../../../database/types';
import type { AuditoriaService } from '../../../shared/auditoria/auditoria.service';
import type { DiferenciaContenido } from '../../domain/correccion-contenido';
import type { ActorDocumento, EstadoDocumento } from '../../domain/documento';
import type { AutorizacionCorreccion } from '../../domain/ports/correccion-contenido.port';

/** Columnas JSONB: el driver las entrega ya interpretadas, pero se aceptan también como texto. */
export function jsonDe<T>(valor: unknown, porDefecto: T): T {
  if (typeof valor === 'string') {
    try {
      return (JSON.parse(valor) ?? porDefecto) as T;
    } catch {
      return porDefecto;
    }
  }
  return (valor ?? porDefecto) as T;
}

export interface RegistroDiferencias {
  actor: ActorDocumento;
  diferencias: DiferenciaContenido[];
  version: number;
  estadoDocumento: EstadoDocumento;
  autorizadoPor: AutorizacionCorreccion | null;
}

/**
 * Un evento inmutable de auditoría (017) por cambio, en orden y en la transacción del guardado: quién, cuándo, el
 * campo, su valor anterior y nuevo, el original, la versión que deja y quién autorizó si el documento se reabrió.
 */
export async function registrarDiferencias(
  auditoria: AuditoriaService,
  accion: string,
  documentoId: string,
  registro: RegistroDiferencias,
  transaccion?: Transaction<GaferDatabase>,
): Promise<void> {
  const { actor, autorizadoPor } = registro;
  for (const { campo, anterior, nuevo, original } of registro.diferencias) {
    await auditoria.registrarEvento({
      actorId: actor.id,
      actorUsuario: actor.usuario,
      actorRol: actor.rol,
      modulo: 'DOCUMENTOS',
      accion,
      entidad: 'documento',
      entidadId: documentoId,
      payloadAnterior: { campo, valor: anterior },
      payloadNuevo: { campo, valor: nuevo },
      detalles: {
        campo,
        valorOriginal: original,
        version: registro.version,
        estadoDocumento: registro.estadoDocumento,
        autorizadoPor,
      },
    }, transaccion);
  }
}

/** Eventos de una acción sobre el documento, del más reciente al más antiguo. */
export async function historialDeDiferencias(db: Kysely<GaferDatabase>, accion: string, documentoId: string): Promise<CorreccionRegistrada[]> {
  const filas = await db
    .selectFrom('auditoria_eventos')
    .select(['actor_usuario', 'actor_rol', 'payload_anterior', 'payload_nuevo', 'detalles', 'created_at'])
    .where('entidad', '=', 'documento')
    .where('entidad_id', '=', documentoId)
    .where('accion', '=', accion)
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc')
    .limit(500)
    .execute();
  return filas.map((f) => {
    const anterior = jsonDe<{ campo?: string; valor?: unknown }>(f.payload_anterior, {});
    const nuevo = jsonDe<{ campo?: string; valor?: unknown }>(f.payload_nuevo, {});
    const detalles = jsonDe<{ campo?: string; autorizadoPor?: { usuario?: string; rol?: string } | null }>(f.detalles, {});
    const autorizo = detalles.autorizadoPor;
    return {
      campo: nuevo.campo ?? detalles.campo ?? '',
      anterior: anterior.valor ?? null,
      nuevo: nuevo.valor ?? null,
      actorUsuario: f.actor_usuario,
      actorRol: f.actor_rol,
      fecha: new Date(f.created_at).toISOString(),
      autorizadoPor: autorizo?.usuario && autorizo.rol ? { usuario: autorizo.usuario, rol: autorizo.rol } : null,
    };
  });
}
