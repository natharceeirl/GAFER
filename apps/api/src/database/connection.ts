import { Logger } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool, PoolConfig, types } from 'pg';
import * as dotenv from 'dotenv';
import { GaferDatabase } from './types';

// Cargar variables de entorno locales de apps/api
dotenv.config();

// Mapear columnas DATE de PostgreSQL (OID 1082) directamente a strings 'YYYY-MM-DD' en lugar de objetos Date
types.setTypeParser(1082, (val: string) => val);

const logger = new Logger('BaseDeDatos');

export function createDatabasePool(): Pool {
  const pool = new Pool(configuracionPool());
  // Si PostgreSQL corta una conexión inactiva (reinicio, mantenimiento), pg lo avisa con 'error' en el pool y Node
  // termina el proceso si nadie lo escucha. El pool descarta esa conexión y abre otra en la siguiente consulta.
  // Solo se registra el mensaje: el error trae el cliente de pg, con datos de la conexión.
  pool.on('error', (error) => logger.error(`Se perdió una conexión inactiva con la base de datos: ${error.message}`));
  return pool;
}

function configuracionPool(): PoolConfig {
  if (process.env.DATABASE_URL) {
    return { connectionString: process.env.DATABASE_URL };
  }

  return {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    user: process.env.POSTGRES_USER || 'gafer',
    password: process.env.POSTGRES_PASSWORD || 'gafer',
    database: process.env.POSTGRES_DB || 'gafer',
  };
}

export function createKyselyDatabase(pool?: Pool): Kysely<GaferDatabase> {
  const activePool = pool || createDatabasePool();
  return new Kysely<GaferDatabase>({
    dialect: new PostgresDialect({
      pool: activePool,
    }),
  });
}
