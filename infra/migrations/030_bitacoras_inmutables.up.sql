-- 030_bitacoras_inmutables
-- Spec §8.4: el log no puede ser modificado ni eliminado por ningún usuario. La migración 017 protegió
-- auditoria_eventos; aquí se protegen las otras dos bitácoras: la de inspecciones (inspecciones_auditoria) y el
-- historial de transiciones de documentos (documentos_transiciones). Se puede insertar; todo UPDATE o DELETE, incluso
-- el borrado en cascada desde la inspección o el documento, se rechaza. TRUNCATE (solo usado por las pruebas sobre
-- bases *_test) no dispara triggers de fila y sigue disponible.
-- Idempotente: el migrador reaplica todas las migraciones en orden.

CREATE OR REPLACE FUNCTION bitacora_solo_insercion() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'El registro % de % no se modifica ni se borra', OLD.id, TG_TABLE_NAME
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inspecciones_auditoria_inmutable ON inspecciones_auditoria;
CREATE TRIGGER trg_inspecciones_auditoria_inmutable
    BEFORE UPDATE OR DELETE ON inspecciones_auditoria
    FOR EACH ROW EXECUTE FUNCTION bitacora_solo_insercion();

DROP TRIGGER IF EXISTS trg_documentos_transiciones_inmutable ON documentos_transiciones;
CREATE TRIGGER trg_documentos_transiciones_inmutable
    BEFORE UPDATE OR DELETE ON documentos_transiciones
    FOR EACH ROW EXECUTE FUNCTION bitacora_solo_insercion();
