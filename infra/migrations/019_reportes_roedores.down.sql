-- Reversa de 019_reportes_roedores. Borrar la tabla también borra su trigger y su índice.
DROP TABLE IF EXISTS reportes_roedores;
DROP FUNCTION IF EXISTS reportes_roedores_inmutable();
