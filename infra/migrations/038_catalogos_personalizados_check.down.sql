-- Restaura las listas fijas originales de insumos.presentacion y equipos.tipo.
-- Nota: antes de revertir, no debe haber registros con códigos personalizados.

ALTER TABLE insumos DROP CONSTRAINT IF EXISTS chk_insumos_presentacion_formato;
ALTER TABLE insumos
  ADD CONSTRAINT insumos_presentacion_check CHECK (presentacion IN ('LIQUIDO', 'POLVO', 'BLOQUE', 'SOBRE', 'GEL', 'OTRO'));

ALTER TABLE equipos DROP CONSTRAINT IF EXISTS chk_equipos_tipo_formato;
ALTER TABLE equipos
  ADD CONSTRAINT equipos_tipo_check CHECK (tipo IN ('FUMIGACION', 'NEBULIZACION', 'ASPERSION', 'LIMPIEZA', 'MEDICION', 'PROTECCION', 'OTRO'));
