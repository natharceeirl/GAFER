-- 020: director por defecto con nombre neutro.
-- 001 sembró 'Ing. Carlos Medina Ruiz' como director; 001 ya está aplicada, así que no se edita.
-- Idempotente: el DEFAULT se puede reasignar y el UPDATE solo toca filas que conservan el valor anterior.
ALTER TABLE configuracion_sistema ALTER COLUMN director_nombre SET DEFAULT 'Ing. Director Demo';

UPDATE configuracion_sistema
SET director_nombre = 'Ing. Director Demo'
WHERE director_nombre = 'Ing. Carlos Medina Ruiz';
