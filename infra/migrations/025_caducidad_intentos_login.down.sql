DROP INDEX IF EXISTS idx_auth_intentos_login_ultimo_intento;
ALTER TABLE IF EXISTS auth_intentos_login DROP COLUMN IF EXISTS ultimo_intento_en;
