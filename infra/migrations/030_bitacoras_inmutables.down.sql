-- Reversa de 030_bitacoras_inmutables.
DROP TRIGGER IF EXISTS trg_documentos_transiciones_inmutable ON documentos_transiciones;
DROP TRIGGER IF EXISTS trg_inspecciones_auditoria_inmutable ON inspecciones_auditoria;
DROP FUNCTION IF EXISTS bitacora_solo_insercion();
