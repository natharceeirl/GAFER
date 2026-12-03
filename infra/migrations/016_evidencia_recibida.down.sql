-- 016_evidencia_recibida (reversa)
DROP INDEX IF EXISTS idx_inspecciones_evidencias_storage_key;
ALTER TABLE inspecciones_evidencias DROP COLUMN IF EXISTS recibida_en;
