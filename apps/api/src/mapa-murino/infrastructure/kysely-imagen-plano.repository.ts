import { Inject, Injectable } from '@nestjs/common';
import type { PosicionEnImagen, UbicacionEnImagen } from '@gafer/contracts';
import { Kysely, sql } from 'kysely';
import { KYSELY_DATABASE } from '../../database/database.module';
import { GaferDatabase } from '../../database/types';
import { ImagenPlanoRepository, NuevaImagenPlano, VersionImagenPlano } from '../domain/ports/imagen-plano.repository';
import { ConflictoMapaError } from '../domain/registro-visita';

/** Traduce las restricciones de la migración 015 a errores de dominio con mensaje claro. */
function traducirError(error: unknown): unknown {
  switch ((error as { constraint?: string })?.constraint) {
    case 'uq_planos_imagenes_storage_key':
      return new ConflictoMapaError('Esa imagen ya se registró en el plano: suba el archivo otra vez');
    case 'planos_imagen_ubicacion_vigente':
      return new ConflictoMapaError('La imagen del plano se reemplazó mientras tanto: vuelva a cargar el plano');
    default:
      return error;
  }
}

@Injectable()
export class KyselyImagenPlanoRepository implements ImagenPlanoRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async versiones(planoId: string): Promise<VersionImagenPlano[]> {
    return this.leerVersiones(this.db, planoId);
  }

  async agregarVersion(planoId: string, nueva: NuevaImagenPlano): Promise<VersionImagenPlano> {
    try {
      return await this.db.transaction().execute(async (trx) => {
        // Serializa los reemplazos del mismo plano: dos subidas a la vez no toman el mismo número de versión.
        await trx.selectFrom('planos').select('id').where('id', '=', planoId).forNoKeyUpdate().executeTakeFirstOrThrow();
        const previas = await this.leerVersiones(trx, planoId);
        const version = (previas[previas.length - 1]?.version ?? 0) + 1;
        await trx
          .insertInto('planos_imagenes')
          .values({
            plano_id: planoId,
            version,
            storage_key: nueva.storageKey,
            content_type: nueva.contentType,
            tamano_bytes: nueva.tamanoBytes,
            vigente_desde: nueva.vigenteDesde,
            subida_por: nueva.subidaPor,
          })
          .execute();
        return {
          planoId,
          version,
          storageKey: nueva.storageKey,
          contentType: nueva.contentType,
          tamanoBytes: nueva.tamanoBytes,
          vigenteDesde: nueva.vigenteDesde,
        };
      });
    } catch (error) {
      throw traducirError(error);
    }
  }

  async ubicaciones(planoId: string, version: number): Promise<UbicacionEnImagen[]> {
    const filas = await this.db
      .selectFrom('planos_imagen_ubicaciones as u')
      .innerJoin('mapa_estaciones as me', 'me.id', 'u.estacion_id')
      .select(['u.estacion_id', 'u.x', 'u.y'])
      .where('u.plano_id', '=', planoId)
      .where('u.version', '=', version)
      .orderBy('me.numero')
      .execute();
    return filas.map((f) => ({ estacionId: f.estacion_id, posicion: { x: f.x, y: f.y } }));
  }

  async ubicarEnVigente(planoId: string, estacionId: string, posicion: PosicionEnImagen): Promise<number> {
    try {
      return await this.db.transaction().execute(async (trx) => {
        // Mismo bloqueo que un reemplazo: la versión vigente no cambia mientras se escribe la ubicación.
        await trx.selectFrom('planos').select('id').where('id', '=', planoId).forNoKeyUpdate().executeTakeFirstOrThrow();
        const vigente = await trx
          .selectFrom('planos_imagenes')
          .select((eb) => eb.fn.max('version').as('version'))
          .where('plano_id', '=', planoId)
          .executeTakeFirst();
        const version = vigente?.version ?? null;
        if (version === null) throw new ConflictoMapaError('El plano no tiene imagen: súbala antes de ubicar estaciones');
        await trx
          .insertInto('planos_imagen_ubicaciones')
          .values({ plano_id: planoId, version, estacion_id: estacionId, x: posicion.x, y: posicion.y })
          .onConflict((oc) =>
            oc.columns(['plano_id', 'version', 'estacion_id']).doUpdateSet({ x: posicion.x, y: posicion.y, updated_at: sql`NOW()` }),
          )
          .execute();
        return version;
      });
    } catch (error) {
      throw traducirError(error);
    }
  }

  async estacionDelPlano(planoId: string, estacionId: string): Promise<boolean> {
    const fila = await this.db
      .selectFrom('mapa_estaciones')
      .select('id')
      .where('id', '=', estacionId)
      .where('plano_id', '=', planoId)
      .executeTakeFirst();
    return fila !== undefined;
  }

  private async leerVersiones(ex: Kysely<GaferDatabase>, planoId: string): Promise<VersionImagenPlano[]> {
    const filas = await ex
      .selectFrom('planos_imagenes')
      .select([
        'plano_id',
        'version',
        'storage_key',
        'content_type',
        'tamano_bytes',
        sql<string>`to_char(vigente_desde, 'YYYY-MM-DD')`.as('vigente_desde'),
      ])
      .where('plano_id', '=', planoId)
      .orderBy('version')
      .execute();
    return filas.map((f) => ({
      planoId: f.plano_id,
      version: f.version,
      storageKey: f.storage_key,
      contentType: f.content_type,
      tamanoBytes: f.tamano_bytes,
      vigenteDesde: f.vigente_desde,
    }));
  }
}
