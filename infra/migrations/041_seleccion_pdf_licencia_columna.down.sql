-- Devuelve la exclusión de la licencia a la clave reservada del JSONB antes de quitar la columna.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_name = 'documentos_seleccion_pdf' AND column_name = 'incluir_licencia_sanitaria'
    ) THEN
        ALTER TABLE documentos_seleccion_pdf DISABLE TRIGGER trg_documentos_seleccion_pdf_editable;
        UPDATE documentos_seleccion_pdf
           SET anexos_excluidos = anexos_excluidos || '{"incluirLicenciaSanitaria": false}'::jsonb
         WHERE NOT incluir_licencia_sanitaria;
        ALTER TABLE documentos_seleccion_pdf ENABLE TRIGGER trg_documentos_seleccion_pdf_editable;
        ALTER TABLE documentos_seleccion_pdf DROP COLUMN incluir_licencia_sanitaria;
    END IF;
END $$;
