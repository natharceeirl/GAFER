-- 036_codigo_corto_y_areas_opcionales
-- El código corto admite hasta 20 caracteres y guiones. Las áreas contratadas se pueden omitir.
-- Idempotente: el migrador reaplica todas las migraciones en orden.

ALTER TABLE clientes ALTER COLUMN codigo_corto TYPE VARCHAR(20);
ALTER TABLE clientes DROP CONSTRAINT IF EXISTS chk_codigo_corto_format;
ALTER TABLE clientes ADD CONSTRAINT chk_codigo_corto_format CHECK (codigo_corto ~ '^[A-Z0-9_-]{3,20}$');

ALTER TABLE servicios_contratados ALTER COLUMN area_total_m2 DROP NOT NULL;
ALTER TABLE servicios_contratados ALTER COLUMN area_tratar_m2 DROP NOT NULL;

ALTER TABLE servicios_contratados
    DROP CONSTRAINT IF EXISTS servicios_contratados_area_total_m2_check,
    DROP CONSTRAINT IF EXISTS servicios_contratados_area_tratar_m2_check,
    DROP CONSTRAINT IF EXISTS servicios_contratados_check,
    DROP CONSTRAINT IF EXISTS chk_servicio_area_total_pos,
    DROP CONSTRAINT IF EXISTS chk_servicio_area_tratar_pos,
    DROP CONSTRAINT IF EXISTS chk_servicio_area_tratar_le_total;

ALTER TABLE servicios_contratados
    ADD CONSTRAINT chk_servicio_area_total_pos CHECK (area_total_m2 IS NULL OR area_total_m2 > 0),
    ADD CONSTRAINT chk_servicio_area_tratar_pos CHECK (area_tratar_m2 IS NULL OR area_tratar_m2 > 0),
    ADD CONSTRAINT chk_servicio_area_tratar_le_total
        CHECK (area_total_m2 IS NULL OR area_tratar_m2 IS NULL OR area_tratar_m2 <= area_total_m2);
