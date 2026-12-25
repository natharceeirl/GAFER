-- Si hay documentos sin número (en revisión u observados creados tras 026), SET NOT NULL falla y el rollback se
-- rechaza: no se inventan números para no romper la secuencia correlativa de los clientes.
ALTER TABLE documentos
    DROP CONSTRAINT IF EXISTS documentos_aprobado_con_numero,
    DROP CONSTRAINT IF EXISTS documentos_numero_y_codigo_juntos;

ALTER TABLE documentos ALTER COLUMN numero_correlativo SET NOT NULL;
ALTER TABLE documentos ALTER COLUMN codigo SET NOT NULL;
