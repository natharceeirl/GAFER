-- 031_observaciones_frecuencia_decadal
-- Spec §7.3: "Observaciones del servicio" del servicio contratado (el técnico las ve en la app).
-- Spec §7.5: "Observaciones" del equipo.
-- Spec §2 / §7.3: visitas de monitoreo cada 10 días → frecuencia DECADAL.
-- Idempotente: el migrador reaplica todas las migraciones en orden.

ALTER TABLE servicios_contratados ADD COLUMN IF NOT EXISTS observaciones TEXT;
ALTER TABLE equipos ADD COLUMN IF NOT EXISTS observaciones TEXT;

ALTER TABLE servicios_contratados DROP CONSTRAINT IF EXISTS servicios_contratados_frecuencia_check;
ALTER TABLE servicios_contratados ADD CONSTRAINT servicios_contratados_frecuencia_check
    CHECK (frecuencia IN ('DIARIA', 'SEMANAL', 'DECADAL', 'QUINCENAL', 'MENSUAL', 'BIMESTRAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL', 'PUNTUAL'));
