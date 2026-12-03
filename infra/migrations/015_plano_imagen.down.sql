-- Reversa de 015_plano_imagen. Borrar las tablas también borra sus triggers.
DROP TABLE IF EXISTS planos_imagen_ubicaciones;
DROP TABLE IF EXISTS planos_imagenes;
DROP FUNCTION IF EXISTS fn_ubicacion_sobre_imagen_vigente();
DROP FUNCTION IF EXISTS fn_planos_imagenes_inmutable();
