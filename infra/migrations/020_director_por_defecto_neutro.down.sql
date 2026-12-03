-- Reversa de 020_director_por_defecto_neutro: restaura el DEFAULT original de 001 ('').
-- No revierte datos: el nombre anterior del director ('Ing. Carlos Medina Ruiz') no se vuelve a escribir.
ALTER TABLE IF EXISTS configuracion_sistema ALTER COLUMN director_nombre SET DEFAULT '';
