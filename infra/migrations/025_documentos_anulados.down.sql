-- Si se usaron anulaciones, los CHECK anteriores rechazan el rollback para preservar el historial.
ALTER TABLE documentos
    DROP CONSTRAINT IF EXISTS documentos_estado_check,
    ADD CONSTRAINT documentos_estado_check
        CHECK (estado IN ('BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO', 'ENVIADO'));

ALTER TABLE documentos_transiciones
    DROP CONSTRAINT IF EXISTS documentos_transiciones_estado_anterior_check,
    DROP CONSTRAINT IF EXISTS documentos_transiciones_estado_nuevo_check,
    ADD CONSTRAINT documentos_transiciones_estado_anterior_check
        CHECK (estado_anterior IN ('BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO', 'ENVIADO')),
    ADD CONSTRAINT documentos_transiciones_estado_nuevo_check
        CHECK (estado_nuevo IN ('BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO', 'ENVIADO'));

ALTER TABLE certificados_saneamiento
    DROP CONSTRAINT IF EXISTS uq_certificados_saneamiento_informe,
    ADD CONSTRAINT uq_certificados_saneamiento_informe UNIQUE (informe_id);

DROP TRIGGER IF EXISTS trg_vincular_documento_certificado ON certificados_saneamiento;
DROP FUNCTION IF EXISTS vincular_documento_certificado();
DROP INDEX IF EXISTS uq_documentos_certificado_informe_no_anulado;
ALTER TABLE documentos DROP COLUMN IF EXISTS informe_certificado_id;
