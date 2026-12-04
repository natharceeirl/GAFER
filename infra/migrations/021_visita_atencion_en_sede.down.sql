-- Reversa de 021_visita_atencion_en_sede. Las visitas de atención ya creadas se conservan como visitas comunes.
DROP INDEX IF EXISTS idx_visitas_atencion_en_sede_unica;
ALTER TABLE IF EXISTS visitas DROP CONSTRAINT IF EXISTS visitas_origen_check;
ALTER TABLE IF EXISTS visitas DROP COLUMN IF EXISTS origen;
