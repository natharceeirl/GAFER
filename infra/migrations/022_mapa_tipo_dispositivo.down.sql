-- Reversa de 022_mapa_tipo_dispositivo. La forma (tipo_estacion) siempre se mantuvo, así que el mapa vuelve a
-- dibujarse como antes; se pierde el tipo de dispositivo elegido en cada visita.
ALTER TABLE IF EXISTS mapa_visita_estaciones DROP CONSTRAINT IF EXISTS mapa_visita_estaciones_tipo_dispositivo_check;
ALTER TABLE IF EXISTS mapa_visita_estaciones DROP COLUMN IF EXISTS tipo_dispositivo;
DROP TRIGGER IF EXISTS trg_tipo_dispositivo_desde_forma ON mapa_estaciones;
DROP FUNCTION IF EXISTS fn_tipo_dispositivo_desde_forma();
ALTER TABLE IF EXISTS mapa_estaciones DROP CONSTRAINT IF EXISTS mapa_estaciones_tipo_dispositivo_check;
ALTER TABLE IF EXISTS mapa_estaciones DROP COLUMN IF EXISTS tipo_dispositivo;
