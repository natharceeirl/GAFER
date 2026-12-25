-- 027_correcciones_contenido_informe
-- Spec §4, §8.3: antes de aprobar, el Administrador o el Supervisor complementa o corrige el contenido del informe.
-- Lo registrado en campo (snapshot de la inspección y auditoría de la sincronización) no se modifica: las correcciones
-- se guardan aquí, por sección, y se aplican encima al armar la revisión y el PDF. `version` es el control de
-- concurrencia optimista (un guardado basado en una versión vieja se rechaza). El detalle de cada cambio (valor anterior
-- y nuevo) queda en auditoria_eventos (CORREGIR_CONTENIDO), que es inmutable (017).
-- Numerada 027 para no chocar con otra migración 026 en curso.
-- Idempotente: el migrador reaplica todas las migraciones en orden.

CREATE TABLE IF NOT EXISTS documentos_contenido_corregido (
    documento_id UUID PRIMARY KEY REFERENCES documentos(id),
    correcciones JSONB NOT NULL DEFAULT '{}'::jsonb,
    version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
    actualizado_por_usuario TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Defensa en la base: el contenido de un informe aprobado, enviado o anulado no se corrige (ni con SQL directo); se
-- modifica reabriéndolo (GAF-51), lo que lo devuelve a OBSERVADO.
CREATE OR REPLACE FUNCTION documentos_contenido_corregido_editable() RETURNS trigger AS $$
DECLARE
    estado_documento TEXT;
BEGIN
    SELECT estado INTO estado_documento FROM documentos WHERE id = COALESCE(NEW.documento_id, OLD.documento_id);
    IF estado_documento IS NOT NULL AND estado_documento NOT IN ('CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO') THEN
        RAISE EXCEPTION 'El contenido del documento % no se puede corregir en el estado %',
            COALESCE(NEW.documento_id, OLD.documento_id), estado_documento
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_documentos_contenido_corregido_editable ON documentos_contenido_corregido;
CREATE TRIGGER trg_documentos_contenido_corregido_editable
    BEFORE INSERT OR UPDATE OR DELETE ON documentos_contenido_corregido
    FOR EACH ROW EXECUTE FUNCTION documentos_contenido_corregido_editable();
