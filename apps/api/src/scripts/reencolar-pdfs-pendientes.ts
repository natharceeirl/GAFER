import { parseArgs } from 'node:util';
import { createKyselyDatabase } from '../database/connection';
import { reencolarPdfsEstancados } from '../documentos/application/reencolar-pdfs-estancados';
import { ColaPdfBullmq } from '../documentos/infrastructure/adapters/cola-pdf-bullmq';

async function main(): Promise<void> {
  let dryRun: boolean;
  let minutos: number;
  try {
    const { values } = parseArgs({
      options: { 'dry-run': { type: 'boolean' }, minutos: { type: 'string', default: '15' } },
    });
    dryRun = values['dry-run'] ?? false;
    minutos = Number(values.minutos);
    if (!/^\d+$/.test(values.minutos) || !Number.isSafeInteger(minutos) || minutos <= 0) {
      throw new RangeError();
    }
  } catch {
    console.error('Uso: reencolar-pdfs-pendientes [--dry-run] [--minutos <entero positivo>]');
    process.exitCode = 1;
    return;
  }

  const db = createKyselyDatabase();
  const cola = new ColaPdfBullmq();
  try {
    const { candidatos, encolados, fallidos } = await reencolarPdfsEstancados({ db, cola, minutos, dryRun });
    const modo = dryRun ? 'Simulación' : 'Reencolado';
    console.log(`${modo} (umbral ${minutos} min). Candidatos: ${candidatos}. Encolados: ${encolados}. Fallidos: ${fallidos.length}.`);
    if (fallidos.length > 0) {
      console.error(`Documentos pendientes de reintento: ${fallidos.join(', ')}`);
      process.exitCode = 1;
    }
  } finally {
    await Promise.all([db.destroy(), cola.onModuleDestroy()]);
  }
}

if (require.main === module) {
  void main().catch(() => {
    console.error('No se pudo completar la recuperación de PDF. Revisa la configuración y la disponibilidad de PostgreSQL y Redis.');
    process.exitCode = 1;
  });
}
