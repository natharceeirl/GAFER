-- Reversa de 036_reportes_roedores_versiones. Borrar la tabla también borra sus triggers.
DROP TABLE IF EXISTS reportes_roedores_versiones;
DROP FUNCTION IF EXISTS reportes_roedores_versiones_inmutable();
DROP FUNCTION IF EXISTS reportes_roedores_versiones_solo_en_revision();
