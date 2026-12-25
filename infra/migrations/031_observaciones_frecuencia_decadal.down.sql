-- Reversa de 031_observaciones_frecuencia_decadal. Falla si quedan servicios con frecuencia DECADAL: cámbielos antes.
ALTER TABLE servicios_contratados DROP CONSTRAINT IF EXISTS servicios_contratados_frecuencia_check;
ALTER TABLE servicios_contratados ADD CONSTRAINT servicios_contratados_frecuencia_check
    CHECK (frecuencia IN ('DIARIA', 'SEMANAL', 'QUINCENAL', 'MENSUAL', 'BIMESTRAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL', 'PUNTUAL'));
ALTER TABLE equipos DROP COLUMN IF EXISTS observaciones;
ALTER TABLE servicios_contratados DROP COLUMN IF EXISTS observaciones;
