-- Fecha de vencimiento opcional del lote en el kardex de inventario (Bloque 18).
ALTER TABLE inventario_movimientos
  ADD COLUMN IF NOT EXISTS fecha_vencimiento DATE NULL;
