import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { InspeccionDeEvidencia, InspeccionEvidenciaPort } from '../../domain/ports/inspeccion-evidencia.port';

@Injectable()
export class KyselyInspeccionEvidencia implements InspeccionEvidenciaPort {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async buscar(inspeccionId: string): Promise<InspeccionDeEvidencia | null> {
    const fila = await this.db
      .selectFrom('inspecciones')
      .select(['estado', 'tecnicos_participantes'])
      .where('id', '=', inspeccionId)
      .executeTakeFirst();
    if (!fila) return null;
    const tecnicos = (
      typeof fila.tecnicos_participantes === 'string'
        ? JSON.parse(fila.tecnicos_participantes)
        : (fila.tecnicos_participantes ?? [])
    ) as Array<{ id?: unknown }>;
    return {
      estado: fila.estado,
      participantes: tecnicos.map((t) => String(t?.id ?? '')).filter((id) => id !== ''),
    };
  }

  async buscarEvidencia(clave: string): Promise<{ recibida: boolean } | null> {
    const fila = await this.db
      .selectFrom('inspecciones_evidencias')
      .select('recibida_en')
      .where('storage_key', '=', clave)
      .executeTakeFirst();
    return fila ? { recibida: fila.recibida_en !== null } : null;
  }

  async marcarRecibida(clave: string): Promise<boolean> {
    // Solo las pendientes cambian: una evidencia recibida conserva la fecha de la primera comprobación.
    await this.db
      .updateTable('inspecciones_evidencias')
      .set({ recibida_en: new Date() })
      .where('storage_key', '=', clave)
      .where('recibida_en', 'is', null)
      .execute();
    return (await this.buscarEvidencia(clave)) !== null;
  }
}
