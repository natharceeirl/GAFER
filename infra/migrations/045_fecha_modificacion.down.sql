-- Revierte 045_fecha_modificacion: quita los disparadores. Las fechas ya escritas se conservan.
DO $$
DECLARE
    tabla TEXT;
BEGIN
    FOREACH tabla IN ARRAY ARRAY['clientes', 'proyectos', 'servicios_contratados', 'insumos', 'equipos', 'personal'] LOOP
        IF to_regclass(tabla) IS NOT NULL THEN
            EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', 'trg_' || tabla || '_updated_at', tabla);
        END IF;
    END LOOP;
END $$;

DROP FUNCTION IF EXISTS registrar_fecha_modificacion();
