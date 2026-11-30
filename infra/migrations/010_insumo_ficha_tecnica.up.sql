-- 010_insumo_ficha_tecnica
-- Datos de la ficha técnica y del registro sanitario del insumo. Todo es opcional: los insumos ya
-- registrados siguen siendo válidos sin estos datos.
-- Idempotente: el migrador reaplica todas las migraciones en cada ejecución.
--
--   * Cada formulación con registro DIGESA propio es un insumo distinto (fila propia): un mismo nombre
--     comercial puede tener, por ejemplo, una versión EC y otra en polvo con registros diferentes.
--   * fecha_vencimiento_registro: la autorización sanitaria vale tres años desde su notificación.
--   * categoria_toxicologica: clasificación de peligro de la OMS (Ia, Ib, II, III, U).
--   * ingredientes_activos: lista JSON de { nombre, concentracion }.
--   * presentaciones_comerciales: lista JSON de textos (envases autorizados, por ejemplo "1 L").

ALTER TABLE insumos ADD COLUMN IF NOT EXISTS resolucion_registro VARCHAR(150);
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS fecha_vencimiento_registro DATE;
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS categoria_toxicologica VARCHAR(5);
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS antidoto TEXT;
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS periodo_reingreso VARCHAR(150);
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS ingredientes_activos JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS formulacion VARCHAR(150);
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS grupo_quimico VARCHAR(150);
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS modo_accion TEXT;
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS clase_uso VARCHAR(250);
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS titular_registro VARCHAR(150);
ALTER TABLE insumos ADD COLUMN IF NOT EXISTS presentaciones_comerciales JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'insumos_categoria_toxicologica_check') THEN
        ALTER TABLE insumos ADD CONSTRAINT insumos_categoria_toxicologica_check
            CHECK (categoria_toxicologica IS NULL OR categoria_toxicologica IN ('IA', 'IB', 'II', 'III', 'U'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'insumos_ingredientes_activos_check') THEN
        ALTER TABLE insumos ADD CONSTRAINT insumos_ingredientes_activos_check
            CHECK (jsonb_typeof(ingredientes_activos) = 'array');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'insumos_presentaciones_comerciales_check') THEN
        ALTER TABLE insumos ADD CONSTRAINT insumos_presentaciones_comerciales_check
            CHECK (jsonb_typeof(presentaciones_comerciales) = 'array');
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_insumos_fecha_vencimiento_registro ON insumos(fecha_vencimiento_registro);
