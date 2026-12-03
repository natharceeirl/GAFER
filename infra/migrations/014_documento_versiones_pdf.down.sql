-- Reversa de 014_documento_versiones_pdf: vuelve a la regla de la 007 (el PDF emitido nunca se libera).
CREATE OR REPLACE FUNCTION documentos_pdf_inmutable() RETURNS trigger AS $$
BEGIN
    IF OLD.pdf_estado = 'GENERADO'
       AND (NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256
            OR NEW.pdf_storage_key IS DISTINCT FROM OLD.pdf_storage_key) THEN
        RAISE EXCEPTION 'El PDF emitido del documento % es inmutable: no se puede cambiar su huella ni su archivo', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Borrar la tabla también borra su trigger.
DROP TABLE IF EXISTS documentos_versiones_pdf;
DROP FUNCTION IF EXISTS documentos_versiones_pdf_inmutable();
ALTER TABLE documentos DROP COLUMN IF EXISTS pdf_version;
