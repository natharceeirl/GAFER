import { parseArgs } from 'node:util';
import { Kysely, sql } from 'kysely';
import type { GaferDatabase } from '../database/types';

interface OpcionesCorrelativo {
  db: Kysely<GaferDatabase>;
  tipo: string;
  anio: number;
  ultimo: number;
  dryRun?: boolean;
  clienteId?: string;
}

type EstadoInicializacion = 'aplicado' | 'sin-cambios' | 'insertaria' | 'avanzaria';

export async function inicializarCorrelativo({
  db, tipo, anio, ultimo, dryRun = false, clienteId = '',
}: OpcionesCorrelativo): Promise<EstadoInicializacion> {
  if (tipo !== 'INFORME' && tipo !== 'REPORTE' && tipo !== 'CERTIFICADO') {
    throw new Error('El tipo debe ser INFORME, REPORTE o CERTIFICADO.');
  }
  // El año figura en el código documental. La secuencia vigente continúa entre años.
  if (!Number.isInteger(anio) || anio < 1000 || anio > 9999) {
    throw new Error('El año debe ser un entero de cuatro dígitos.');
  }
  if (!Number.isInteger(ultimo) || ultimo < 0 || ultimo > 2_147_483_647) {
    throw new Error('El último número debe ser un entero entre 0 y 2147483647.');
  }
  if (tipo === 'CERTIFICADO') {
    if (clienteId) throw new Error('El correlativo de CERTIFICADO es global. Omita --cliente-id.');
  } else if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(clienteId)) {
    throw new Error('Indique un UUID de cliente válido con --cliente-id para INFORME o REPORTE.');
  }

  const operar = async (ejecutor: Kysely<GaferDatabase>): Promise<EstadoInicializacion> => {
    if (!dryRun) {
      // El filtro se aplica con la fila bloqueada, incluso si la numeración normal avanzó en paralelo.
      const guardado = tipo === 'CERTIFICADO'
        ? await ejecutor.insertInto('correlativos_globales')
          .values({ tipo, ultimo_numero: ultimo })
          .onConflict((oc) => oc.column('tipo')
            .doUpdateSet((eb) => ({ ultimo_numero: eb.ref('excluded.ultimo_numero'), updated_at: sql<Date>`now()` }))
            .whereRef('correlativos_globales.ultimo_numero', '<', 'excluded.ultimo_numero'))
          .returning('ultimo_numero')
          .executeTakeFirst()
        : await ejecutor.insertInto('correlativos')
          .values({ cliente_id: clienteId, tipo, ultimo_numero: ultimo })
          .onConflict((oc) => oc.columns(['cliente_id', 'tipo'])
            .doUpdateSet((eb) => ({ ultimo_numero: eb.ref('excluded.ultimo_numero'), updated_at: sql<Date>`now()` }))
            .whereRef('correlativos.ultimo_numero', '<', 'excluded.ultimo_numero'))
          .returning('ultimo_numero')
          .executeTakeFirst();
      if (guardado) return 'aplicado';
    }

    // Tras un conflicto, se lee el valor con el bloqueo del UPSERT todavía activo.
    const actual = tipo === 'CERTIFICADO'
      ? await ejecutor.selectFrom('correlativos_globales').select('ultimo_numero')
        .where('tipo', '=', tipo).executeTakeFirst()
      : await ejecutor.selectFrom('correlativos').select('ultimo_numero')
        .where('cliente_id', '=', clienteId).where('tipo', '=', tipo).executeTakeFirst();
    if (actual && ultimo < actual.ultimo_numero) {
      throw new Error(`No se puede reducir el correlativo de ${actual.ultimo_numero} a ${ultimo}.`);
    }
    if (actual?.ultimo_numero === ultimo) return 'sin-cambios';
    if (!dryRun) throw new Error('No se pudo confirmar el correlativo.');
    if (actual) return 'avanzaria';
    if (tipo !== 'CERTIFICADO') {
      const cliente = await ejecutor.selectFrom('clientes').select('id').where('id', '=', clienteId).executeTakeFirst();
      if (!cliente) throw new Error('No se encontró el cliente indicado.');
    }
    return 'insertaria';
  };

  return dryRun ? operar(db) : db.transaction().execute(operar);
}

function enteroDeOpcion(valor: string | undefined): number {
  return valor && /^\d+$/.test(valor) ? Number(valor) : NaN;
}

// pnpm --filter @gafer/api exec ts-node src/scripts/inicializar-correlativos.ts --tipo CERTIFICADO --anio 2026 --ultimo 150 --dry-run
async function ejecutarCli(): Promise<void> {
  const { values } = parseArgs({
    options: {
      tipo: { type: 'string' },
      anio: { type: 'string' },
      ultimo: { type: 'string' },
      'dry-run': { type: 'boolean' },
      'cliente-id': { type: 'string' },
    },
  });
  const { createKyselyDatabase } = await import('../database/connection');
  const db = createKyselyDatabase();
  try {
    const estado = await inicializarCorrelativo({
      db,
      tipo: values.tipo ?? '',
      anio: enteroDeOpcion(values.anio),
      ultimo: enteroDeOpcion(values.ultimo),
      dryRun: values['dry-run'],
      clienteId: values['cliente-id'],
    });
    const mensajes: Record<EstadoInicializacion, string> = {
      aplicado: 'Correlativo guardado',
      'sin-cambios': 'El correlativo ya tiene ese valor',
      insertaria: 'Se insertaría el correlativo',
      avanzaria: 'Se avanzaría el correlativo',
    };
    const cliente = values['cliente-id'] ? `, cliente ${values['cliente-id']}` : '';
    const modo = values['dry-run'] ? '[Simulación] ' : '';
    console.log(`${modo}${mensajes[estado]} (${values.tipo}${cliente}, año ${values.anio}, último ${values.ultimo}).`);
  } finally {
    await db.destroy();
  }
}

if (require.main === module) {
  ejecutarCli().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'No se pudo inicializar el correlativo.');
    process.exitCode = 1;
  });
}
