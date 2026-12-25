-- 029_seleccion_pdf_informe
-- Spec §4, §6.1, §9: antes de aprobar, el Administrador o el Supervisor elige qué anexos de la biblioteca de cada
-- insumo se adjuntan al PDF del informe (ficha técnica, MSDS, resolución) y hasta 20 fotografías, en el orden en que se
-- imprimen. Sin fila, el PDF lleva todos los anexos disponibles y las primeras 20 fotografías por orden de captura.
-- `anexos_excluidos`: por id de insumo, los anexos disponibles que no se adjuntan. `fotos`: ids de las evidencias
-- elegidas, en orden; NULL = orden de captura. `version` es el control de concurrencia optimista, como en 027. El
-- detalle de cada cambio (valor anterior y nuevo) queda en auditoria_eventos (SELECCIONAR_CONTENIDO_PDF), inmutable (017).
-- Numerada 029 para no chocar con otra migración 028 en curso.
-- Idempotente: el migrador reaplica todas las migraciones en orden.

CREATE TABLE IF NOT EXISTS documentos_seleccion_pdf (
    documento_id UUID PRIMARY KEY REFERENCES documentos(id),
    anexos_excluidos JSONB NOT NULL DEFAULT '{}'::jsonb,
    fotos JSONB,
    version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
    actualizado_por_usuario TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT documentos_seleccion_pdf_fotos_lista CHECK (
        fotos IS NULL OR (jsonb_typeof(fotos) = 'array' AND jsonb_array_length(fotos) <= 20)
    )
);

-- Defensa en la base: la selección de un informe aprobado, enviado o anulado no cambia (ni con SQL directo); se
-- modifica reabriéndolo (GAF-51), lo que lo devuelve a OBSERVADO.
CREATE OR REPLACE FUNCTION documentos_seleccion_pdf_editable() RETURNS trigger AS $$
DECLARE
    estado_documento TEXT;
BEGIN
    SELECT estado INTO estado_documento FROM documentos WHERE id = COALESCE(NEW.documento_id, OLD.documento_id);
    IF estado_documento IS NOT NULL AND estado_documento NOT IN ('CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO') THEN
        RAISE EXCEPTION 'La selección del PDF del documento % no se puede cambiar en el estado %',
            COALESCE(NEW.documento_id, OLD.documento_id), estado_documento
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_documentos_seleccion_pdf_editable ON documentos_seleccion_pdf;
CREATE TRIGGER trg_documentos_seleccion_pdf_editable
    BEFORE INSERT OR UPDATE OR DELETE ON documentos_seleccion_pdf
    FOR EACH ROW EXECUTE FUNCTION documentos_seleccion_pdf_editable();
