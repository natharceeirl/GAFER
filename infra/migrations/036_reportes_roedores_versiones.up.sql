-- 036_reportes_roedores_versiones
-- Spec §4: el Administrador o el Supervisor corrige el reporte de roedores antes de aprobarlo. Si se corrigió el mapa
-- murino de la visita, el reporte se "regenera": se vuelven a congelar sus datos con el mapa actual, en el MISMO documento
-- (sin anularlo ni crear otro, y sin tocar su numeración, que se asigna al aprobar).
--
-- La fila de `reportes_roedores` (019) sigue siendo inmutable: no se actualiza. Cada regeneración inserta aquí una nueva
-- versión (2, 3, ...) y el reporte vigente es la versión más alta; si no hay ninguna, la de 019 (versión 1). Así se
-- conserva cada congelado anterior como historia. Una versión tampoco se modifica ni se borra, y solo se agrega mientras
-- el documento está en revisión u observado: un reporte aprobado o enviado queda fijo (hay que reabrirlo primero).
-- Idempotente: el migrador reaplica todas en orden.

CREATE TABLE IF NOT EXISTS reportes_roedores_versiones (
    documento_id UUID NOT NULL REFERENCES reportes_roedores(documento_id) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK (version >= 2),
    datos JSONB NOT NULL CHECK (jsonb_typeof(datos) = 'object'),
    actor_id UUID REFERENCES personal(id),
    actor_usuario VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (documento_id, version)
);

CREATE OR REPLACE FUNCTION reportes_roedores_versiones_inmutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Las versiones congeladas del reporte de roedores % no se modifican ni se borran', OLD.documento_id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_reportes_roedores_versiones_inmutable ON reportes_roedores_versiones;
CREATE TRIGGER trg_reportes_roedores_versiones_inmutable
    BEFORE UPDATE OR DELETE ON reportes_roedores_versiones
    FOR EACH ROW EXECUTE FUNCTION reportes_roedores_versiones_inmutable();

-- Solo se regenera un reporte que aún no se aprobó: la base lo exige además de la aplicación.
CREATE OR REPLACE FUNCTION reportes_roedores_versiones_solo_en_revision() RETURNS trigger AS $$
DECLARE
    estado_documento TEXT;
BEGIN
    SELECT estado INTO estado_documento FROM documentos WHERE id = NEW.documento_id;
    IF estado_documento IS NULL OR estado_documento NOT IN ('ENVIADO_A_REVISION', 'OBSERVADO') THEN
        RAISE EXCEPTION 'El reporte de roedores % solo se regenera en revisión u observado (estado: %)', NEW.documento_id, estado_documento
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_reportes_roedores_versiones_solo_en_revision ON reportes_roedores_versiones;
CREATE TRIGGER trg_reportes_roedores_versiones_solo_en_revision
    BEFORE INSERT ON reportes_roedores_versiones
    FOR EACH ROW EXECUTE FUNCTION reportes_roedores_versiones_solo_en_revision();
