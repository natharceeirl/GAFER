import type { Kysely } from 'kysely';
import type { GaferDatabase } from '../../database/types';
import type { ColaPdfPort } from '../domain/ports/pdf.ports';

interface OpcionesReencolado {
  db: Kysely<GaferDatabase>;
  cola: ColaPdfPort;
  minutos?: number;
  dryRun?: boolean;
  ahora?: Date;
}

export async function reencolarPdfsEstancados({
  db, cola, minutos = 15, dryRun = false, ahora = new Date(),
}: OpcionesReencolado) {
  const limite = new Date(ahora.getTime() - minutos * 60_000);
  if (!Number.isSafeInteger(minutos) || minutos <= 0 || Number.isNaN(limite.getTime())) {
    throw new RangeError('El umbral de recuperación debe ser un número entero positivo de minutos válido.');
  }

  // pdf_estado NULL indica que nadie solicitó el PDF. El worker solo procesa solicitudes existentes.
  const documentos = await db
    .selectFrom('documentos')
    .select('id')
    .where('estado', 'in', ['APROBADO', 'ENVIADO'])
    .where('pdf_estado', 'in', ['PENDIENTE', 'ERROR', 'GENERANDO'])
    .where('pdf_storage_key', 'is', null)
    .where('updated_at', '<', limite)
    .execute();

  const resultado = { candidatos: documentos.length, encolados: 0, fallidos: [] as string[] };
  if (dryRun) return resultado;

  for (const { id } of documentos) {
    try {
      await cola.encolar(id);
      resultado.encolados += 1;
    } catch {
      resultado.fallidos.push(id);
    }
  }
  return resultado;
}
