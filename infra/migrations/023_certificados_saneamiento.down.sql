-- Reversa de 023_certificados_saneamiento. Borrar la tabla también borra su trigger y su índice.
DROP TABLE IF EXISTS certificados_saneamiento;
DROP FUNCTION IF EXISTS certificados_saneamiento_inmutable();
