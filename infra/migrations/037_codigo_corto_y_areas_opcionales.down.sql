-- Reversa de 037_codigo_corto_y_areas_opcionales.
-- Falla si quedan áreas nulas o códigos incompatibles con el formato anterior.

ALTER TABLE clientes DROP CONSTRAINT IF EXISTS chk_codigo_corto_format;
ALTER TABLE clientes ADD CONSTRAINT chk_codigo_corto_format CHECK (codigo_corto ~ '^[A-Z0-9_]{3,10}$');
ALTER TABLE clientes ALTER COLUMN codigo_corto TYPE VARCHAR(10);

ALTER TABLE servicios_contratados
    ALTER COLUMN area_total_m2 SET NOT NULL,
    ALTER COLUMN area_tratar_m2 SET NOT NULL,
    DROP CONSTRAINT IF EXISTS chk_servicio_area_total_pos,
    DROP CONSTRAINT IF EXISTS chk_servicio_area_tratar_pos,
    DROP CONSTRAINT IF EXISTS chk_servicio_area_tratar_le_total,
    DROP CONSTRAINT IF EXISTS servicios_contratados_area_total_m2_check,
    DROP CONSTRAINT IF EXISTS servicios_contratados_check;

ALTER TABLE servicios_contratados
    ADD CONSTRAINT servicios_contratados_area_total_m2_check CHECK (area_total_m2 > 0),
    ADD CONSTRAINT servicios_contratados_check CHECK (area_tratar_m2 > 0 AND area_tratar_m2 <= area_total_m2);
