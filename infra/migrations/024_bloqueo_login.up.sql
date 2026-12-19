-- 024: intentos de inicio de sesión por nombre de usuario normalizado.
-- No tiene clave foránea: los nombres inexistentes reciben el mismo bloqueo.
CREATE TABLE IF NOT EXISTS auth_intentos_login (
    usuario_hash VARCHAR(64) PRIMARY KEY,
    fallos INTEGER NOT NULL DEFAULT 0,
    bloqueado_hasta TIMESTAMPTZ
);
