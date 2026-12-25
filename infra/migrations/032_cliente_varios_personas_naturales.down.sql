-- Reversa de 032_cliente_varios_personas_naturales. El cliente VARIOS no se borra: puede tener sedes y documentos.
DROP INDEX IF EXISTS uq_proyectos_cliente_dni_persona;
ALTER TABLE proyectos DROP CONSTRAINT IF EXISTS chk_proyectos_dni_persona;
ALTER TABLE proyectos DROP COLUMN IF EXISTS dni_persona;
