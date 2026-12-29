-- SEC-01: permite invalidar sesiones JWT emitidas antes de un cambio de clave o revocación manual.
ALTER TABLE personal
  ADD COLUMN IF NOT EXISTS sesion_valida_desde TIMESTAMPTZ;
