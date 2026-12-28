-- Relaja las restricciones CHECK fijas de insumos.presentacion y equipos.tipo
-- para admitir códigos personalizados configurados en Etiquetas de códigos (P-8).

ALTER TABLE insumos DROP CONSTRAINT IF EXISTS insumos_presentacion_check;
ALTER TABLE insumos DROP CONSTRAINT IF EXISTS chk_insumos_presentacion_formato;
ALTER TABLE insumos
  ADD CONSTRAINT chk_insumos_presentacion_formato CHECK (presentacion ~ '^[A-Z0-9_]{2,50}$');

ALTER TABLE equipos DROP CONSTRAINT IF EXISTS equipos_tipo_check;
ALTER TABLE equipos DROP CONSTRAINT IF EXISTS chk_equipos_tipo_formato;
ALTER TABLE equipos
  ADD CONSTRAINT chk_equipos_tipo_formato CHECK (tipo ~ '^[A-Z0-9_]{2,50}$');
