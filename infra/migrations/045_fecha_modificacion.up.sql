-- 045_fecha_modificacion
-- updated_at de los registros de Mantenimiento cambia con cada edición. Antes conservaba la fecha de creación porque la
-- aplicación no la escribía. Un solo disparador compartido: si la fila cambia y nadie escribió updated_at, pone la fecha
-- actual; si el cambio ya trae su propia fecha, la respeta. Guardar sin cambios no la mueve.
-- Idempotente: el migrador reaplica todas en orden.

CREATE OR REPLACE FUNCTION registrar_fecha_modificacion() RETURNS trigger AS $$
BEGIN
    IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
        NEW.updated_at := NOW();
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    tabla TEXT;
BEGIN
    FOREACH tabla IN ARRAY ARRAY['clientes', 'proyectos', 'servicios_contratados', 'insumos', 'equipos', 'personal'] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', 'trg_' || tabla || '_updated_at', tabla);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) '
            'EXECUTE FUNCTION registrar_fecha_modificacion()',
            'trg_' || tabla || '_updated_at', tabla
        );
    END LOOP;
END $$;
