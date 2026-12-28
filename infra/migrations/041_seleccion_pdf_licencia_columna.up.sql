-- 041_seleccion_pdf_licencia_columna
-- La exclusión de la licencia sanitaria del PDF del informe se guardaba como clave reservada
-- ("incluirLicenciaSanitaria") dentro de documentos_seleccion_pdf.anexos_excluidos, cuyas demás claves son UUID de
-- insumos. Pasa a su propia columna. La clave antigua no se borra (el código la sigue leyendo como respaldo) y la
-- columna se completa desde ella. La selección de un informe aprobado no cambia (029): el traspaso desactiva el
-- disparador solo mientras copia el valor, que no altera lo que el PDF ya imprime.
-- Numerada 041 para no chocar con otra migración 040 en curso.
-- Idempotente: el migrador reaplica todas las migraciones en orden.

ALTER TABLE documentos_seleccion_pdf
    ADD COLUMN IF NOT EXISTS incluir_licencia_sanitaria BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM documentos_seleccion_pdf
         WHERE incluir_licencia_sanitaria AND anexos_excluidos->'incluirLicenciaSanitaria' = 'false'::jsonb
    ) THEN
        ALTER TABLE documentos_seleccion_pdf DISABLE TRIGGER trg_documentos_seleccion_pdf_editable;
        UPDATE documentos_seleccion_pdf
           SET incluir_licencia_sanitaria = FALSE
         WHERE incluir_licencia_sanitaria AND anexos_excluidos->'incluirLicenciaSanitaria' = 'false'::jsonb;
        ALTER TABLE documentos_seleccion_pdf ENABLE TRIGGER trg_documentos_seleccion_pdf_editable;
    END IF;
END $$;
