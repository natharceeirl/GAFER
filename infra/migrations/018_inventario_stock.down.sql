-- Reversa de 018_inventario_stock. Borrar las tablas también borra sus triggers e índices.
DROP TABLE IF EXISTS inventario_consumos_pendientes;
DROP TABLE IF EXISTS inventario_umbrales;
DROP TABLE IF EXISTS inventario_movimientos;
DROP FUNCTION IF EXISTS inventario_movimientos_inmutable();
