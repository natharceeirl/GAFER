/**
 * app.ts
 * Enciende la aplicación real en un puerto libre para probarla.
 *
 * Historial de versiones
 *   v1.0  2026-09-20  ahilacondo  Creación del archivo.
 *   v1.1  2026-09-20  ahilacondo  Cierra bien las conexiones al terminar.
 *   v1.2  2026-12-25  ihuayhuam   Cola y almacén de vistas previas (borrador) en memoria.
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely } from 'kysely';
import { Pool } from 'pg';
import { CargoPersonal } from '@gafer/contracts';
import { AppModule } from '../../src/app.module';
import { KYSELY_DATABASE } from '../../src/database/database.module';
import { GaferDatabase } from '../../src/database/types';
import { USUARIO_REPOSITORY, UsuarioRepository } from '../../src/auth/domain/ports/usuario.repository';
import { Usuario } from '../../src/auth/domain/usuario';
import { KyselyUsuarioRepository } from '../../src/auth/infrastructure/adapters/kysely-usuario.repository';
import { DomainExceptionFilter } from '../../src/shared/infrastructure/filters/domain-exception.filter';
import { ALMACEN_PDF, COLA_PDF, LECTOR_ANEXOS } from '../../src/documentos/domain/ports/pdf.ports';
import { AlmacenPdfMemory, ColaPdfMemory } from '../../src/documentos/infrastructure/pdf.memory';
import { ALMACEN_VISTA_PREVIA, COLA_VISTA_PREVIA } from '../../src/documentos/domain/ports/vista-previa.port';
import { AlmacenVistaPreviaMemory, ColaVistaPreviaMemory } from '../../src/documentos/infrastructure/vista-previa.memory';
import { ARCHIVO_ALMACENADO } from '../../src/shared/ports/archivo-almacenado.port';
import { ALMACEN_IMAGEN_PLANO } from '../../src/mapa-murino/domain/ports/almacen-imagen-plano';
import { AlmacenImagenPlanoMemory } from '../../src/mapa-murino/infrastructure/almacen-imagen-plano.memory';
import { TEST_DATABASE_URL } from './config';
import { CARGOS, IDS_TOKEN_PRUEBA, USUARIOS_SINTETICOS } from './auth';

export interface TestApp {
  app: INestApplication;
  /** Dirección del servidor de pruebas */
  baseUrl: string;
  /** Conexión directa a la base de pruebas */
  db: Pool;
  /** Cola y almacenamiento del PDF en memoria: las pruebas HTTP no necesitan Redis ni MinIO. */
  cola: ColaPdfMemory;
  almacen: AlmacenPdfMemory;
  /** Cola y almacén de las vistas previas (borrador) del PDF en memoria. */
  colaVistaPrevia: ColaVistaPreviaMemory;
  almacenVistaPrevia: AlmacenVistaPreviaMemory;
  /** Imágenes de los planos en memoria (GAF-101): `guardar` hace lo que haría el PUT del navegador. */
  imagenesPlano: AlmacenImagenPlanoMemory;
  close(): Promise<void>;
}

/** Enciende la aplicación con la misma configuración que main.ts, en un puerto libre. */
export async function createTestApp(): Promise<TestApp> {
  // Evitar que el rate limit por IP (SEC-03) bloquee decenas de logins desde 127.0.0.1 en las suites e2e.
  process.env.AUTH_LOGIN_IP_MAX_INTENTOS ??= '0';
  const cola = new ColaPdfMemory();
  const almacen = new AlmacenPdfMemory();
  const colaVistaPrevia = new ColaVistaPreviaMemory();
  const almacenVistaPrevia = new AlmacenVistaPreviaMemory();
  const imagenesPlano = new AlmacenImagenPlanoMemory();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(COLA_PDF)
    .useValue(cola)
    .overrideProvider(ALMACEN_PDF)
    .useValue(almacen)
    .overrideProvider(COLA_VISTA_PREVIA)
    .useValue(colaVistaPrevia)
    .overrideProvider(ALMACEN_VISTA_PREVIA)
    .useValue(almacenVistaPrevia)
    // GAF-39: la llegada de fotos y firmas se comprueba en el mismo almacenamiento en memoria.
    .overrideProvider(ARCHIVO_ALMACENADO)
    .useValue(almacen)
    // GAF-63: el PDF del reporte de roedores lee la imagen de cada plano del mismo almacenamiento en memoria.
    .overrideProvider(LECTOR_ANEXOS)
    .useValue(almacen)
    .overrideProvider(ALMACEN_IMAGEN_PLANO)
    .useValue(imagenesPlano)
    .overrideProvider(USUARIO_REPOSITORY)
    .useFactory({
      inject: [KYSELY_DATABASE],
      factory: (db: Kysely<GaferDatabase>): UsuarioRepository => {
        const real = new KyselyUsuarioRepository(db);
        const sinteticos = new Map<string, Usuario>(
          CARGOS.map((cargo: CargoPersonal) => [
            IDS_TOKEN_PRUEBA[cargo],
            new Usuario(IDS_TOKEN_PRUEBA[cargo], '00000000', 'Prueba', cargo, cargo, '999999999', `${cargo}.PRUEBA`, null, 'ACTIVO'),
          ]),
        );
        return {
          buscarPorUsuario: (u: string) => real.buscarPorUsuario(u),
          buscarPorId: async (id: string) => {
            const realUser = await real.buscarPorId(id);
            return realUser ?? sinteticos.get(id) ?? USUARIOS_SINTETICOS.get(id) ?? null;
          },
        };
      },
    })
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });

  app.setGlobalPrefix('api', { exclude: ['docs', 'docs-json'] });
  app.useGlobalFilters(new DomainExceptionFilter());

  await app.listen(0, '127.0.0.1');
  const baseUrl = await app.getUrl();
  const db = new Pool({ connectionString: TEST_DATABASE_URL });

  return {
    app,
    baseUrl,
    db,
    cola,
    almacen,
    colaVistaPrevia,
    almacenVistaPrevia,
    imagenesPlano,
    async close() {
      await db.end();
      // Cierra las conexiones a la base para que Jest termine sin esperar.
      const kysely = app.get<Kysely<unknown>>(KYSELY_DATABASE);
      await app.close();
      await kysely.destroy();
    },
  };
}
