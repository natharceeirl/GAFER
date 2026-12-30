import 'reflect-metadata';
import { config } from 'dotenv';

config();

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { AppModule } from './app.module';
import { exigirModoOperacion } from './mantenimiento/domain/configuracion-sistema';
import { DomainExceptionFilter } from './shared/infrastructure/filters/domain-exception.filter';
import { opcionesCors, servidoresOpenApi } from './shared/infrastructure/http/configuracion-http';

/** Tamaño máximo del cuerpo JSON (lote de sincronización con firma y datos de campo). */
const LIMITE_CUERPO_JSON = '5mb';

async function bootstrap() {
  // Antes de abrir conexiones: sin modo de operación válido no se atiende ninguna petición.
  exigirModoOperacion();
  const app = await NestFactory.create(AppModule);
  const expressApp = app as NestExpressApplication;
  expressApp.disable('x-powered-by');

  // Confiar en el proxy inverso (Traefik/Caddy) para que req.ip refleje la IP real del cliente sin confiar
  // en cabeceras X-Forwarded-For enviadas directamente por clientes externos (SEC-03).
  const trustProxyRaw = process.env.TRUST_PROXY?.trim();
  const trustProxy =
    trustProxyRaw === undefined || trustProxyRaw === ''
      ? process.env.NODE_ENV === 'production'
        ? 1
        : false
      : /^\d+$/.test(trustProxyRaw)
        ? Number(trustProxyRaw)
        : trustProxyRaw === 'true';
  expressApp.set('trust proxy', trustProxy);

  // Cabeceras HTTP básicas de seguridad (SEC-02). HSTS se establece en el proxy TLS (Traefik/Caddy).
  expressApp.use((_req: unknown, res: { setHeader: (k: string, v: string) => void }, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // El lote de sincronización del móvil lleva la firma del cliente como data URL dentro del acta de campo: el límite
  // por defecto de Express (100 kb) lo rechazaba con 500 y el servicio quedaba sin enviar para siempre.
  expressApp.useBodyParser('json', { limit: LIMITE_CUERPO_JSON });

  // CORS: abierto por defecto (desarrollo); en producción se limita con CORS_ORIGINS. La app móvil nativa no envía Origin.
  app.enableCors(opcionesCors(process.env.CORS_ORIGINS));

  // Prefijo global de la API REST (/api), preservando /docs y /docs-json en la raíz
  app.setGlobalPrefix('api', {
    exclude: ['docs', 'docs-json'],
  });

  // Filtro Global de Excepciones de Dominio (mapea invariantes de negocio a HTTP 400/404/409)
  app.useGlobalFilters(new DomainExceptionFilter());

  // La validación de payloads (esquemas zod de @gafer/contracts) se registra como APP_PIPE en AppModule

  // Especificación OpenAPI 3.0 con Swagger
  const swaggerBuilder = new DocumentBuilder()
    .setTitle('GAFER Saneamiento Ambiental — Core API')
    .setDescription(
      `### Sistema de Gestión de Operaciones de Campo y Certificación Ambiental (v6)

Este backend implementa la **Fase 1: Mantenimiento y Operaciones** conforme a la especificación técnica GAFER v6:
- **Mantenimiento**: Catálogos maestros de Clientes, Sedes (Proyectos), Servicios Contratados, Insumos químicos (DIGESA), Equipos operativos y Personal técnico.
- **Operaciones**: Flujo de inspecciones de campo con congelamiento de catálogos en JSONB (**Regla de Inmutabilidad Contractual — Sección 13**).
- **Almacenamiento S3**: Integración con MinIO para carga y descarga de fichas técnicas y hojas MSDS mediante URLs prefirmadas.
- **Arquitectura**: Arquitectura Hexagonal con Kysely + PostgreSQL 16 y validación estricta en el transporte.`,
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .setContact(
      'Equipo de Ingeniería GAFER',
      'https://gafer.pe',
      'soporte@gafer.pe',
    )
    .addTag(
      'Mantenimiento',
      '[FASE 1] Catálogos maestros: Clientes, Sedes, Servicios, Insumos, Equipos, Personal y MinIO S3.',
    )
    .addTag(
      'Operaciones',
      '[FASE 1] Inspecciones de campo, registro de consumos y snapshot inmutable Sección 13.',
    )
    .addTag(
      'Fase 2 - Documentos',
      '[FASE 2 - EN DESARROLLO] Generación y máquina de estados de documentos y certificados.',
    )
    .addTag(
      'Fase 3 - Mapa Murino',
      '[FASE 3 - EN DESARROLLO] Monitoreo de trampas y estaciones murinas.',
    )
    .addTag(
      'Fase 4 - Estadísticas',
      '[FASE 4 - EN DESARROLLO] Resumen operativo y métricas para expedientes de clientes.',
    )
    .addTag(
      'Fase 5 - Inventario',
      '[FASE 5 - EN DESARROLLO] Kardex y control de consumo físico de insumos.',
    );
  // Sin URL fija: por defecto el mismo origen que sirve /docs (funciona en local y detrás de un proxy).
  for (const servidor of servidoresOpenApi(process.env.OPENAPI_SERVER_URL)) {
    swaggerBuilder.addServer(servidor.url, servidor.descripcion);
  }
  const swaggerConfig = swaggerBuilder.build();

  const exponerDocs =
    process.env.NODE_ENV !== 'production' || process.env.ENABLE_API_DOCS === 'true';
  if (exponerDocs) {
    // cleanupOpenApiDoc completa el documento con los esquemas que salen de los DTO de zod
    const document = cleanupOpenApiDoc(SwaggerModule.createDocument(app, swaggerConfig));

    // Endpoint para exponer el OpenAPI en formato JSON crudo
    app.getHttpAdapter().get('/docs-json', (_req, res) => {
      res.json(document);
    });

    // Montar interfaz interactiva de Scalar en /docs
    app.use(
      '/docs',
      apiReference({
        content: document,
        theme: 'purple',
      }),
    );
  }

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  console.log(`[GAFER-API] Servidor corriendo en http://localhost:${port}`);
  if (exponerDocs) {
    console.log(
      `[GAFER-API] Documentación interactiva Scalar en http://localhost:${port}/docs`,
    );
    console.log(
      `[GAFER-API] Especificación OpenAPI JSON en http://localhost:${port}/docs-json`,
    );
  }
}
bootstrap();
