-- 026_numeracion_al_aprobar
-- Spec §2 y §9: el número correlativo (y con él el código TIPO-CLIENTE-N°-AÑO) se asigna al APROBAR el documento,
-- no al crearlo. Mientras está en revisión u observado, número y código son NULL.
-- Idempotente: el migrador reaplica todas las migraciones en cada ejecución.
--
-- No toca filas: los documentos ya numerados (historial anterior a este cambio) conservan su número y su código.
-- Las restricciones UNIQUE de 001 (código; cliente + tipo + número) admiten varios NULL.

ALTER TABLE documentos ALTER COLUMN codigo DROP NOT NULL;
ALTER TABLE documentos ALTER COLUMN numero_correlativo DROP NOT NULL;

-- Número y código van juntos, y un documento aprobado o enviado siempre los tiene.
ALTER TABLE documentos
    DROP CONSTRAINT IF EXISTS documentos_numero_y_codigo_juntos,
    ADD CONSTRAINT documentos_numero_y_codigo_juntos CHECK ((codigo IS NULL) = (numero_correlativo IS NULL)),
    DROP CONSTRAINT IF EXISTS documentos_aprobado_con_numero,
    ADD CONSTRAINT documentos_aprobado_con_numero CHECK (estado NOT IN ('APROBADO', 'ENVIADO') OR numero_correlativo IS NOT NULL);
