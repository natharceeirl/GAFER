-- Las filas anteriores conservan el contador durante 24 horas desde la migración.
ALTER TABLE auth_intentos_login
    ADD COLUMN IF NOT EXISTS ultimo_intento_en TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_auth_intentos_login_ultimo_intento
    ON auth_intentos_login (ultimo_intento_en);
