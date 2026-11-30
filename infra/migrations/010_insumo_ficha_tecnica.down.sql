-- Reversa de 010_insumo_ficha_tecnica
DROP INDEX IF EXISTS idx_insumos_fecha_vencimiento_registro;
ALTER TABLE insumos DROP CONSTRAINT IF EXISTS insumos_presentaciones_comerciales_check;
ALTER TABLE insumos DROP CONSTRAINT IF EXISTS insumos_ingredientes_activos_check;
ALTER TABLE insumos DROP CONSTRAINT IF EXISTS insumos_categoria_toxicologica_check;
ALTER TABLE insumos DROP COLUMN IF EXISTS presentaciones_comerciales;
ALTER TABLE insumos DROP COLUMN IF EXISTS titular_registro;
ALTER TABLE insumos DROP COLUMN IF EXISTS clase_uso;
ALTER TABLE insumos DROP COLUMN IF EXISTS modo_accion;
ALTER TABLE insumos DROP COLUMN IF EXISTS grupo_quimico;
ALTER TABLE insumos DROP COLUMN IF EXISTS formulacion;
ALTER TABLE insumos DROP COLUMN IF EXISTS ingredientes_activos;
ALTER TABLE insumos DROP COLUMN IF EXISTS periodo_reingreso;
ALTER TABLE insumos DROP COLUMN IF EXISTS antidoto;
ALTER TABLE insumos DROP COLUMN IF EXISTS categoria_toxicologica;
ALTER TABLE insumos DROP COLUMN IF EXISTS fecha_vencimiento_registro;
ALTER TABLE insumos DROP COLUMN IF EXISTS resolucion_registro;
