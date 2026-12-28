import { Inject, Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { CATALOGOS_PERSONALIZADOS, CatalogosPersonalizados, leerCatalogosPersonalizados } from '../../domain/catalogos-personalizados';
import { ConfiguracionSistema } from '../../domain/configuracion-sistema';
import { ConfiguracionCatalogosRepository, ConfiguracionRepository } from '../../domain/ports/configuracion.repository';

function leerParametros(parametros: Record<string, unknown>): Record<string, unknown> {
  return (typeof parametros === 'string' ? JSON.parse(parametros) : parametros) ?? {};
}

@Injectable()
export class KyselyConfiguracionRepository implements ConfiguracionRepository, ConfiguracionCatalogosRepository {
  constructor(
    @Inject(KYSELY_DATABASE)
    private readonly db: Kysely<GaferDatabase>,
  ) {}

  async obtener(): Promise<ConfiguracionSistema> {
    const row = await this.db
      .selectFrom('configuracion_sistema')
      .selectAll()
      .where('id', '=', 'global')
      .executeTakeFirst();

    if (!row) {
      return new ConfiguracionSistema();
    }

    const parametros = leerParametros(row.parametros);

    const directorNombre =
      row.director_nombre && row.director_nombre.trim() !== ''
        ? row.director_nombre.trim()
        : null;
    const directorCip =
      row.director_cip && row.director_cip.trim() !== ''
        ? row.director_cip.trim()
        : null;

    return new ConfiguracionSistema(
      row.id,
      directorNombre,
      directorCip,
      row.director_firma ?? null,
      row.resolucion_sanitaria ?? '',
      parametros,
      row.actualizado_por ?? null,
      row.updated_at,
    );
  }

  async guardar(config: ConfiguracionSistema): Promise<void> {
    const UUID_REGEX =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const actualizadoPor =
      config.actualizadoPor && UUID_REGEX.test(config.actualizadoPor)
        ? config.actualizadoPor
        : null;

    const parametros = { ...config.parametros };
    delete parametros[CATALOGOS_PERSONALIZADOS];
    const clave = CATALOGOS_PERSONALIZADOS;
    await this.db
      .insertInto('configuracion_sistema')
      .values({
        id: config.id,
        director_nombre: config.directorNombre ?? '',
        director_cip: config.directorCip ?? '',
        director_firma: config.directorFirma ?? null,
        resolucion_sanitaria: config.resolucionSanitaria ?? '',
        parametros: JSON.stringify(parametros),
        actualizado_por: actualizadoPor,
        updated_at: new Date() as any,
      })
      .onConflict((oc) =>
        oc.column('id').doUpdateSet({
          director_nombre: config.directorNombre ?? '',
          director_cip: config.directorCip ?? '',
          director_firma: config.directorFirma ?? null,
          resolucion_sanitaria: config.resolucionSanitaria ?? '',
          // Conserva el catálogo vigente aunque se haya guardado después de obtener la configuración.
          parametros: sql<string>`excluded.parametros || case
            when configuracion_sistema.parametros ? ${clave}::text
            then jsonb_build_object(${clave}::text, configuracion_sistema.parametros -> ${clave}::text)
            else '{}'::jsonb end`,
          actualizado_por: actualizadoPor,
          updated_at: new Date() as any,
        }),
      )
      .execute();
  }

  async actualizarCatalogosPersonalizados<T>(actualizar: (catalogos: CatalogosPersonalizados) => T): Promise<T> {
    return this.db.transaction().execute(async (trx) => {
      // El upsert bloquea la fila global incluso si aún no existe al comenzar la edición.
      const fila = await trx.insertInto('configuracion_sistema')
        .values({ id: 'global', director_firma: null, parametros: '{}', actualizado_por: null })
        .onConflict((oc) => oc.column('id').doUpdateSet({ id: 'global' }))
        .returning('parametros')
        .executeTakeFirstOrThrow();
      const parametros = leerParametros(fila.parametros);
      const catalogos = leerCatalogosPersonalizados(parametros);
      const resultado = actualizar(catalogos);

      await trx.updateTable('configuracion_sistema')
        .set({ parametros: JSON.stringify({ ...parametros, [CATALOGOS_PERSONALIZADOS]: catalogos }), updated_at: new Date() })
        .where('id', '=', 'global')
        .execute();
      return resultado;
    });
  }
}
