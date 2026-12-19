ALTER TABLE documentos
    DROP CONSTRAINT IF EXISTS documentos_estado_check,
    ADD CONSTRAINT documentos_estado_check
        CHECK (estado IN ('BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO', 'ENVIADO', 'ANULADO')),
    ADD COLUMN IF NOT EXISTS informe_certificado_id UUID REFERENCES documentos(id);

ALTER TABLE documentos_transiciones
    DROP CONSTRAINT IF EXISTS documentos_transiciones_estado_anterior_check,
    DROP CONSTRAINT IF EXISTS documentos_transiciones_estado_nuevo_check,
    ADD CONSTRAINT documentos_transiciones_estado_anterior_check
        CHECK (estado_anterior IN ('BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO', 'ENVIADO', 'ANULADO')),
    ADD CONSTRAINT documentos_transiciones_estado_nuevo_check
        CHECK (estado_nuevo IN ('BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO', 'ENVIADO', 'ANULADO'));

-- El índice necesita el informe de origen y el estado en la misma tabla. El estado sigue siendo el del documento.
UPDATE documentos d
   SET informe_certificado_id = c.informe_id
  FROM certificados_saneamiento c
 WHERE d.id = c.documento_id AND d.informe_certificado_id IS DISTINCT FROM c.informe_id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_documentos_certificado_informe_no_anulado
    ON documentos (informe_certificado_id)
    WHERE informe_certificado_id IS NOT NULL AND estado <> 'ANULADO';

CREATE OR REPLACE FUNCTION vincular_documento_certificado() RETURNS trigger AS $$
BEGIN
    UPDATE documentos SET informe_certificado_id = NEW.informe_id WHERE id = NEW.documento_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_vincular_documento_certificado ON certificados_saneamiento;
CREATE TRIGGER trg_vincular_documento_certificado
    AFTER INSERT ON certificados_saneamiento
    FOR EACH ROW EXECUTE FUNCTION vincular_documento_certificado();

ALTER TABLE certificados_saneamiento DROP CONSTRAINT IF EXISTS uq_certificados_saneamiento_informe;
