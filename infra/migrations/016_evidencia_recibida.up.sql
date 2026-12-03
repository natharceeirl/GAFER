-- 016_evidencia_recibida (GAF-39, decisión C15)
-- Las fotos y firmas se suben aparte de los datos: la sincronización puede registrar una evidencia antes de que su
-- archivo llegue al almacenamiento. Mientras no llega, la evidencia está pendiente (recibida_en NULL); cuando el
-- servidor comprueba que el archivo existe (al confirmarlo el teléfono o al consultar el documento), guarda la fecha.
-- Una evidencia recibida no vuelve a pendiente. Las evidencias anteriores a esta migración quedan pendientes hasta la
-- primera comprobación, que las marca si su archivo está.
-- Idempotente: el migrador vuelve a aplicar todas las migraciones.

ALTER TABLE inspecciones_evidencias ADD COLUMN IF NOT EXISTS recibida_en TIMESTAMPTZ;

-- Confirmar por clave (POST /mantenimiento/storage/evidencias/confirmar) y autorizar la resubida de una pendiente.
CREATE INDEX IF NOT EXISTS idx_inspecciones_evidencias_storage_key ON inspecciones_evidencias(storage_key);
