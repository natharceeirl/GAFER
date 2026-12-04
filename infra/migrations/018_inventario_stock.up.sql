-- 018_inventario_stock (GAF-78, GAF-79, GAF-80)
-- Inventario de insumos como kardex: el stock de un insumo es la suma de sus movimientos, en la unidad de medida del
-- insumo. Los movimientos solo se agregan (no se modifican ni se borran); una corrección es otro movimiento.
-- Idempotente: el migrador reaplica todas las migraciones en orden.
--
--   * inventario_movimientos: ENTRADA (compra registrada por el Administrador, con lote y proveedor), CONSUMO
--     (descuento al cerrar una inspección), AJUSTE_CONSUMO (diferencia al volver a cerrar una inspección observada) y
--     AJUSTE (corrección manual, reservado). La cantidad lleva signo: positiva suma, negativa descuenta.
--   * inventario_umbrales: umbral mínimo por insumo; la alerta de stock bajo se calcula contra él.
--   * inventario_consumos_pendientes: consumos de una inspección cuya unidad no se puede convertir a la del insumo. No
--     descuentan stock y quedan para ajuste manual; cada cierre de la inspección los vuelve a calcular.
--   * El stock puede quedar negativo: el cierre de un servicio nunca se bloquea por falta de stock.

CREATE TABLE IF NOT EXISTS inventario_movimientos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Sin clave foránea a insumos, como el snapshot de la inspección: el kardex es historia y no depende del catálogo.
    insumo_id UUID NOT NULL,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ENTRADA', 'CONSUMO', 'AJUSTE_CONSUMO', 'AJUSTE')),
    cantidad NUMERIC(14, 3) NOT NULL CHECK (cantidad <> 0),
    unidad VARCHAR(20) NOT NULL CHECK (unidad IN ('ML', 'L', 'G', 'KG', 'SOBRE', 'BLOQUE', 'UNIDAD')),
    cantidad_registrada NUMERIC(14, 3),
    unidad_registrada VARCHAR(20),
    lote VARCHAR(60),
    proveedor VARCHAR(150),
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    inspeccion_id UUID REFERENCES inspecciones(id) ON DELETE RESTRICT,
    actor_id UUID,
    actor_usuario VARCHAR(50),
    actor_rol VARCHAR(30),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_inventario_entrada CHECK (
        tipo <> 'ENTRADA' OR (cantidad > 0 AND lote IS NOT NULL AND proveedor IS NOT NULL AND inspeccion_id IS NULL)
    ),
    CONSTRAINT chk_inventario_consumo CHECK (tipo NOT IN ('CONSUMO', 'AJUSTE_CONSUMO') OR inspeccion_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_inventario_movimientos_insumo ON inventario_movimientos(insumo_id, created_at);
CREATE INDEX IF NOT EXISTS idx_inventario_movimientos_inspeccion ON inventario_movimientos(inspeccion_id)
    WHERE inspeccion_id IS NOT NULL;

CREATE OR REPLACE FUNCTION inventario_movimientos_inmutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Los movimientos de inventario no se modifican ni se borran (movimiento %)', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inventario_movimientos_inmutable ON inventario_movimientos;
CREATE TRIGGER trg_inventario_movimientos_inmutable
    BEFORE UPDATE OR DELETE ON inventario_movimientos
    FOR EACH ROW EXECUTE FUNCTION inventario_movimientos_inmutable();

CREATE TABLE IF NOT EXISTS inventario_umbrales (
    insumo_id UUID PRIMARY KEY REFERENCES insumos(id) ON DELETE CASCADE,
    umbral_minimo NUMERIC(14, 3) NOT NULL CHECK (umbral_minimo >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventario_consumos_pendientes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    inspeccion_id UUID NOT NULL REFERENCES inspecciones(id) ON DELETE CASCADE,
    insumo_id UUID NOT NULL,
    lote VARCHAR(60),
    cantidad_registrada NUMERIC(14, 3) NOT NULL,
    unidad_registrada VARCHAR(20),
    motivo TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventario_pendientes_inspeccion ON inventario_consumos_pendientes(inspeccion_id);
