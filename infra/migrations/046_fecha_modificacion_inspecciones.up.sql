-- 046_fecha_modificacion_inspecciones
-- inspecciones.updated_at también cambia al cerrar desde la app, con el mismo disparador de la 045: si el cambio ya trae
-- su propia fecha (observar o cerrar desde la web), la respeta. Requiere la 045.
-- Idempotente: el migrador reaplica todas en orden.

DROP TRIGGER IF EXISTS trg_inspecciones_updated_at ON inspecciones;
CREATE TRIGGER trg_inspecciones_updated_at BEFORE UPDATE ON inspecciones
    FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
    EXECUTE FUNCTION registrar_fecha_modificacion();
