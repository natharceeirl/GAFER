-- Reversa de 017_auditoria_inmutable.
DROP INDEX IF EXISTS idx_auditoria_eventos_rol;
DROP INDEX IF EXISTS idx_auditoria_eventos_accion;
DROP TRIGGER IF EXISTS trg_auditoria_eventos_inmutable ON auditoria_eventos;
DROP FUNCTION IF EXISTS auditoria_eventos_inmutable();
