-- Revierte 046_fecha_modificacion_inspecciones: quita el disparador. Las fechas ya escritas se conservan.
DO $$
BEGIN
    IF to_regclass('inspecciones') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS trg_inspecciones_updated_at ON inspecciones;
    END IF;
END $$;
