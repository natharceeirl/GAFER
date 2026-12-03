-- 014_documento_versiones_pdf (GAF-51)
-- Decisión C4: solo el Administrador modifica un documento aprobado, reabriéndolo con motivo. El PDF que ya se emitió no
-- se borra ni se sobrescribe: queda como versión anterior, con su clave y su huella SHA-256 originales, y la nueva
-- aprobación emite otro PDF (otra clave, otra huella). El número y el código del documento no cambian.
-- Idempotente: el migrador reaplica todas las migraciones en orden (esta reemplaza la función de la 007).
--
--   * documentos.pdf_version: versión del PDF vigente; empieza en 1 y sube en cada reapertura con PDF emitido.
--   * documentos_versiones_pdf: PDF anteriores. Una fila no se modifica ni se borra.
--   * documentos_pdf_inmutable(): el PDF emitido sigue siendo inmutable; la única excepción es liberarlo al reabrir
--     (clave, huella y estado a NULL, versión mayor) y solo si ya quedó archivado con su misma clave y huella.

ALTER TABLE documentos ADD COLUMN IF NOT EXISTS pdf_version INTEGER NOT NULL DEFAULT 1
    CHECK (pdf_version >= 1);

CREATE TABLE IF NOT EXISTS documentos_versiones_pdf (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    documento_id UUID NOT NULL REFERENCES documentos(id) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK (version >= 1),
    storage_key TEXT NOT NULL,
    sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    generado_at TIMESTAMPTZ,
    aprobado_por_usuario VARCHAR(50),
    aprobado_por_rol VARCHAR(30),
    reemplazado_por_id UUID,
    reemplazado_por_usuario VARCHAR(50) NOT NULL,
    reemplazado_por_rol VARCHAR(30) NOT NULL,
    motivo TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_documentos_versiones_pdf UNIQUE (documento_id, version)
);

CREATE OR REPLACE FUNCTION documentos_versiones_pdf_inmutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Las versiones anteriores del PDF del documento % no se modifican ni se borran', OLD.documento_id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_documentos_versiones_pdf_inmutable ON documentos_versiones_pdf;
CREATE TRIGGER trg_documentos_versiones_pdf_inmutable
    BEFORE UPDATE OR DELETE ON documentos_versiones_pdf
    FOR EACH ROW EXECUTE FUNCTION documentos_versiones_pdf_inmutable();

CREATE OR REPLACE FUNCTION documentos_pdf_inmutable() RETURNS trigger AS $$
BEGIN
    IF OLD.pdf_estado = 'GENERADO'
       AND (NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256
            OR NEW.pdf_storage_key IS DISTINCT FROM OLD.pdf_storage_key) THEN
        -- GAF-51: reabrir libera el PDF vigente solo si ya quedó archivado como versión anterior.
        IF NEW.pdf_estado IS NULL AND NEW.pdf_sha256 IS NULL AND NEW.pdf_storage_key IS NULL
           AND NEW.pdf_version > OLD.pdf_version
           AND EXISTS (
               SELECT 1 FROM documentos_versiones_pdf v
               WHERE v.documento_id = OLD.id
                 AND v.version = OLD.pdf_version
                 AND v.sha256 = OLD.pdf_sha256
                 AND v.storage_key = OLD.pdf_storage_key
           ) THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'El PDF emitido del documento % es inmutable: no se puede cambiar su huella ni su archivo', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
