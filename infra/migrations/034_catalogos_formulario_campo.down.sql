DROP TABLE IF EXISTS catalogos_etiquetas;
DELETE FROM catalogos_texto
WHERE id IN ('metodos-aplicacion', 'estados-generales', 'niveles-infestacion', 'tipos-infestacion', 'causas-malas-condiciones');
ALTER TABLE catalogos_texto DROP COLUMN IF EXISTS vinculos;
