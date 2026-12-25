-- Reversa de 033_motivo_catalogo_reapertura.
ALTER TABLE documentos_transiciones DROP COLUMN IF EXISTS motivo_catalogo;
