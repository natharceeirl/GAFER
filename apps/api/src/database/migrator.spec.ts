import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createDatabasePool, createKyselyDatabase } from './connection';
import { leerMigraciones } from './migrator';

describe('Database Migration and Schema Configuration (T2.1)', () => {
  it('should find 001_initial_schema.up.sql and contain all 11 core tables and schema elements', () => {
    const upPath = path.resolve(__dirname, '../../../../infra/migrations/001_initial_schema.up.sql');
    expect(fs.existsSync(upPath)).toBe(true);

    const content = fs.readFileSync(upPath, 'utf-8');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS clientes');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS proyectos');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS servicios_contratados');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS insumos');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS equipos');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS personal');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS visitas');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS inspecciones');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS inspecciones_auditoria');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS correlativos');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS documentos');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS catalogos_texto');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS configuracion_sistema');
    expect(content).toContain('CREATE TABLE IF NOT EXISTS auditoria_eventos');
    expect(content).toContain('fn_siguiente_correlativo');
    expect(content).toContain('snapshot_catalogos JSONB');
    expect(content).toContain('chk_ruc_format');
  });

  it('should find 001_initial_schema.down.sql and drop tables in reverse dependency order', () => {
    const downPath = path.resolve(__dirname, '../../../../infra/migrations/001_initial_schema.down.sql');
    expect(fs.existsSync(downPath)).toBe(true);

    const content = fs.readFileSync(downPath, 'utf-8');
    expect(content).toContain('DROP TABLE IF EXISTS auditoria_eventos CASCADE;');
    expect(content).toContain('DROP TABLE IF EXISTS configuracion_sistema CASCADE;');
    expect(content).toContain('DROP TABLE IF EXISTS catalogos_texto CASCADE;');
    expect(content).toContain('DROP TABLE IF EXISTS documentos CASCADE;');
    expect(content).toContain('DROP TABLE IF EXISTS correlativos CASCADE;');
    expect(content).toContain('DROP TABLE IF EXISTS inspecciones_auditoria CASCADE;');
    expect(content).toContain('DROP TABLE IF EXISTS visitas CASCADE;');
    expect(content).toContain('DROP TABLE IF EXISTS clientes CASCADE;');
  });

  it('should create database pool and Kysely instance with expected config', () => {
    const pool = createDatabasePool();
    expect(pool).toBeDefined();

    const db = createKyselyDatabase(pool);
    expect(db).toBeDefined();

    // Clean up pool
    pool.end();
  });

  describe('Lectura de migraciones numeradas', () => {
    let directorio: string;

    beforeEach(() => {
      directorio = fs.mkdtempSync(path.join(os.tmpdir(), 'gafer-migraciones-'));
      for (const archivo of [
        '002_segunda.up.sql',
        '001_primera.up.sql',
        '001_primera.down.sql',
        '002_segunda.down.sql',
        'LEEME.txt',
      ]) {
        fs.writeFileSync(path.join(directorio, archivo), `-- ${archivo}`);
      }
    });

    afterEach(() => {
      fs.rmSync(directorio, { recursive: true, force: true });
    });

    it('aplica todas las migraciones UP en orden numérico', async () => {
      const migraciones = await leerMigraciones('up', directorio);
      expect(migraciones.map((m) => m.nombre)).toEqual(['001_primera.up.sql', '002_segunda.up.sql']);
    });

    it('revierte las migraciones DOWN en orden inverso', async () => {
      const migraciones = await leerMigraciones('down', directorio);
      expect(migraciones.map((m) => m.nombre)).toEqual(['002_segunda.down.sql', '001_primera.down.sql']);
    });
  });

  it('el repositorio trae 002 y 003 con sus columnas y reversas', async () => {
    const up = await leerMigraciones('up');
    const down = await leerMigraciones('down');
    expect(up.map((m) => m.nombre).slice(0, 3)).toEqual([
      '001_initial_schema.up.sql',
      '002_personal_clave_hash.up.sql',
      '003_montos_opcionales.up.sql',
    ]);
    expect(down.map((m) => m.nombre).slice(-3)).toEqual([
      '003_montos_opcionales.down.sql',
      '002_personal_clave_hash.down.sql',
      '001_initial_schema.down.sql',
    ]);
    const subida = up.find((m) => m.nombre === '002_personal_clave_hash.up.sql');
    const bajada = down.find((m) => m.nombre === '002_personal_clave_hash.down.sql');
    expect(subida?.sql).toContain('ADD COLUMN IF NOT EXISTS clave_hash');
    expect(bajada?.sql).toContain('DROP COLUMN IF EXISTS clave_hash');
    const montos = up.find((m) => m.nombre === '003_montos_opcionales.up.sql');
    const montosDown = down.find((m) => m.nombre === '003_montos_opcionales.down.sql');
    expect(montos?.sql).toContain('monto');
    expect(montos?.sql).toContain('CHECK (monto IS NULL OR monto >= 0)');
    expect(montos?.sql).toContain('CHECK (monto_presupuestado IS NULL OR monto_presupuestado >= 0)');
    expect(montos?.sql).toContain('CHECK ((monto IS NULL) = (moneda IS NULL))');
    expect(montos?.sql).toContain('CHECK ((monto_presupuestado IS NULL) = (moneda IS NULL))');
    expect(montosDown?.sql).toContain('DROP COLUMN IF EXISTS monto');
    expect(montosDown?.sql).toContain('DROP CONSTRAINT IF EXISTS chk_servicios_contratados_monto_no_negativo');
    expect(montosDown?.sql).toContain('DROP CONSTRAINT IF EXISTS chk_proyectos_monto_presupuestado_no_negativo');
  });

  it('el repositorio trae 004 (estado de trabajo del servicio, GAF-99) y su reversa después de 003 y 002', async () => {
    const up = (await leerMigraciones('up')).map((m) => m.nombre);
    const down = (await leerMigraciones('down')).map((m) => m.nombre);
    expect(up.slice(0, 3)).toEqual(['001_initial_schema.up.sql', '002_personal_clave_hash.up.sql', '003_montos_opcionales.up.sql']);
    expect(up).toContain('004_servicio_estado_trabajo.up.sql');
    expect(up.indexOf('004_servicio_estado_trabajo.up.sql')).toBeGreaterThan(up.indexOf('003_montos_opcionales.up.sql'));
    expect(down.indexOf('004_servicio_estado_trabajo.down.sql')).toBeLessThan(down.indexOf('003_montos_opcionales.down.sql'));
    expect(down.indexOf('005_documentos.down.sql')).toBeLessThan(down.indexOf('004_servicio_estado_trabajo.down.sql'));
    expect(down.slice(-2)).toEqual(['002_personal_clave_hash.down.sql', '001_initial_schema.down.sql']);
  });

  it('lee migraciones con huecos en la numeración (por ejemplo, 003 en otra rama sin integrar)', async () => {
    const directorio = fs.mkdtempSync(path.join(os.tmpdir(), 'gafer-huecos-'));
    try {
      for (const archivo of ['001_a.up.sql', '004_d.up.sql', '002_b.up.sql', '004_d.down.sql', '001_a.down.sql', '002_b.down.sql']) {
        fs.writeFileSync(path.join(directorio, archivo), `-- ${archivo}`);
      }
      expect((await leerMigraciones('up', directorio)).map((m) => m.nombre)).toEqual(['001_a.up.sql', '002_b.up.sql', '004_d.up.sql']);
      expect((await leerMigraciones('down', directorio)).map((m) => m.nombre)).toEqual(['004_d.down.sql', '002_b.down.sql', '001_a.down.sql']);
    } finally {
      fs.rmSync(directorio, { recursive: true, force: true });
    }
  });

  it('004 es idempotente: crea la columna solo si falta, migra los valores de la versión anterior y deja un CHECK con los valores nuevos', async () => {
    const up = (await leerMigraciones('up')).find((m) => m.nombre === '004_servicio_estado_trabajo.up.sql');
    const down = (await leerMigraciones('down')).find((m) => m.nombre === '004_servicio_estado_trabajo.down.sql');
    expect(up?.sql).toContain('estado_trabajo');
    expect(up?.sql).toContain("CHECK (estado_trabajo IN ('PROGRAMADO', 'EJECUTADO', 'CONCLUIDO', 'CANCELADO'))");
    expect(up?.sql).toMatch(/IF NOT EXISTS/);
    expect(up?.sql).toContain('DROP CONSTRAINT IF EXISTS chk_servicios_estado_trabajo');
    expect(up?.sql).toContain("estado_trabajo = 'PROGRAMADO' WHERE estado_trabajo = 'PENDIENTE'");
    expect(up?.sql).toContain("estado_trabajo = 'EJECUTADO' WHERE estado_trabajo = 'EN_CURSO'");
    expect(up?.sql).toContain("estado_trabajo = 'CONCLUIDO' WHERE estado_trabajo = 'COMPLETADO'");
    expect(down?.sql).toContain('DROP COLUMN IF EXISTS estado_trabajo');
  });

  it('005 crea el historial de transiciones y el contador global de certificados de forma idempotente', async () => {
    const up = (await leerMigraciones('up')).find((m) => m.nombre === '005_documentos.up.sql')!;
    const down = (await leerMigraciones('down')).find((m) => m.nombre === '005_documentos.down.sql')!;
    expect(up.sql).toContain('CREATE TABLE IF NOT EXISTS documentos_transiciones');
    expect(up.sql).toContain('CREATE TABLE IF NOT EXISTS correlativos_globales');
    expect(up.sql).toContain('CREATE OR REPLACE FUNCTION fn_siguiente_correlativo_global');
    expect(up.sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS uq_documentos_certificado_correlativo');
    expect(down.sql).toContain('DROP TABLE IF EXISTS documentos_transiciones');
    expect(down.sql).toContain('DROP TABLE IF EXISTS correlativos_globales');
  });

  it('014 guarda las versiones anteriores del PDF de forma idempotente y solo deja liberar un PDF ya archivado (GAF-51)', async () => {
    const up = (await leerMigraciones('up')).find((m) => m.nombre === '014_documento_versiones_pdf.up.sql')!;
    const down = (await leerMigraciones('down')).find((m) => m.nombre === '014_documento_versiones_pdf.down.sql')!;
    expect(up.sql).toContain('CREATE TABLE IF NOT EXISTS documentos_versiones_pdf');
    expect(up.sql).toContain('ADD COLUMN IF NOT EXISTS pdf_version');
    expect(up.sql).toContain('CREATE OR REPLACE FUNCTION documentos_pdf_inmutable');
    expect(up.sql).toContain('DROP TRIGGER IF EXISTS trg_documentos_versiones_pdf_inmutable');
    expect(down.sql).toContain('DROP TABLE IF EXISTS documentos_versiones_pdf');
    expect(down.sql).toContain('DROP COLUMN IF EXISTS pdf_version');
  });

  it('015 versiona la imagen del plano y sus ubicaciones de forma idempotente (GAF-101)', async () => {
    const up = (await leerMigraciones('up')).find((m) => m.nombre === '015_plano_imagen.up.sql')!;
    const down = (await leerMigraciones('down')).find((m) => m.nombre === '015_plano_imagen.down.sql')!;
    expect(up.sql).toContain('CREATE TABLE IF NOT EXISTS planos_imagenes');
    expect(up.sql).toContain('CREATE TABLE IF NOT EXISTS planos_imagen_ubicaciones');
    expect(up.sql).toContain('DROP TRIGGER IF EXISTS trg_planos_imagenes_inmutable');
    expect(up.sql).toContain('DROP TRIGGER IF EXISTS trg_ubicacion_sobre_imagen_vigente');
    expect(down.sql).toContain('DROP TABLE IF EXISTS planos_imagen_ubicaciones');
    expect(down.sql).toContain('DROP TABLE IF EXISTS planos_imagenes');
  });

  it('020 deja un director por defecto neutro y solo reemplaza filas que conservan el nombre anterior', async () => {
    const up = (await leerMigraciones('up')).find((m) => m.nombre === '020_director_por_defecto_neutro.up.sql')!;
    const down = (await leerMigraciones('down')).find((m) => m.nombre === '020_director_por_defecto_neutro.down.sql')!;
    expect(up.sql).toContain("ALTER COLUMN director_nombre SET DEFAULT 'Ing. Director Demo'");
    expect(up.sql).toMatch(
      /UPDATE configuracion_sistema\s+SET director_nombre = 'Ing\. Director Demo'\s+WHERE director_nombre = 'Ing\. Carlos Medina Ruiz'/,
    );
    expect(down.sql).toContain("ALTER COLUMN director_nombre SET DEFAULT ''");
    expect(down.sql).not.toContain('UPDATE');
  });

  it('021 marca el origen de la visita y admite una sola atención en sede por servicio y día (GAF-114)', async () => {
    const up = (await leerMigraciones('up')).find((m) => m.nombre === '021_visita_atencion_en_sede.up.sql')!;
    const down = (await leerMigraciones('down')).find((m) => m.nombre === '021_visita_atencion_en_sede.down.sql')!;
    expect(up.sql).toContain("ADD COLUMN IF NOT EXISTS origen VARCHAR(20) NOT NULL DEFAULT 'PROGRAMADA'");
    expect(up.sql).toContain("CHECK (origen IN ('PROGRAMADA', 'ATENCION_EN_SEDE'))");
    expect(up.sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS idx_visitas_atencion_en_sede_unica\s+ON visitas \(servicio_id, fecha\) WHERE origen = 'ATENCION_EN_SEDE'/);
    expect(down.sql).toContain('DROP COLUMN IF EXISTS origen');
  });

  it('023 vincula cada certificado con su informe (uno por informe) y congela sus datos sin permitir cambiarlos', async () => {
    const up = (await leerMigraciones('up')).find((m) => m.nombre === '023_certificados_saneamiento.up.sql')!;
    const down = (await leerMigraciones('down')).find((m) => m.nombre === '023_certificados_saneamiento.down.sql')!;
    expect(up.sql).toContain('CREATE TABLE IF NOT EXISTS certificados_saneamiento');
    expect(up.sql).toContain('CONSTRAINT uq_certificados_saneamiento_informe UNIQUE (informe_id)');
    expect(up.sql).toContain('CHECK (vigente_hasta = fecha_servicio + vigencia_dias)');
    expect(up.sql).toContain('DROP TRIGGER IF EXISTS trg_certificados_saneamiento_inmutable');
    expect(down.sql).toContain('DROP TABLE IF EXISTS certificados_saneamiento');
  });

  it('022 agrega el tipo de dispositivo y completa las estaciones existentes desde su forma, sin tocar visitas (GAF-102)', async () => {
    const up = (await leerMigraciones('up')).find((m) => m.nombre === '022_mapa_tipo_dispositivo.up.sql')!;
    const down = (await leerMigraciones('down')).find((m) => m.nombre === '022_mapa_tipo_dispositivo.down.sql')!;
    expect(up.sql).toContain('ALTER TABLE mapa_estaciones ADD COLUMN IF NOT EXISTS tipo_dispositivo');
    expect(up.sql).toContain('ALTER TABLE mapa_visita_estaciones ADD COLUMN IF NOT EXISTS tipo_dispositivo');
    // círculo → cebo raticida; cuadrado → trampa sin especificar, y solo donde todavía falta (reaplicable).
    expect(up.sql).toMatch(
      /UPDATE mapa_estaciones\s+SET tipo_dispositivo = CASE tipo_estacion WHEN 'CEBO_RATICIDA' THEN 'CEBO_RATICIDA' ELSE 'TRAMPA_SIN_ESPECIFICAR' END\s+WHERE tipo_dispositivo IS NULL/,
    );
    // Las visitas en revisión son inmutables: la migración no las reescribe.
    expect(up.sql).not.toMatch(/UPDATE mapa_visita_estaciones/);
    expect(up.sql).toContain("IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mapa_estaciones_tipo_dispositivo_check')");
    expect(down.sql).toContain('DROP COLUMN IF EXISTS tipo_dispositivo');
  });
});
