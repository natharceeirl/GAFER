-- 043_proveedores
-- Catálogo de proveedores de insumos (Mantenimiento › Proveedores). Las entradas de inventario y los insumos siguen
-- guardando el nombre como texto: un movimiento conserva el nombre con que se registró aunque el proveedor cambie.
-- Idempotente: el migrador reaplica todas las migraciones en orden. Por eso la semilla solo corre al crear la tabla:
-- si corriera siempre, volvería a crear los proveedores que luego se renombraron.

DO $$
BEGIN
    IF to_regclass('proveedores') IS NULL THEN
        CREATE TABLE proveedores (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            razon_social VARCHAR(150) NOT NULL CHECK (btrim(razon_social) <> ''),
            ruc VARCHAR(11),
            contacto_nombre VARCHAR(150),
            contacto_telefono VARCHAR(50),
            contacto_correo VARCHAR(150),
            estado VARCHAR(10) NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'INACTIVO')),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE UNIQUE INDEX uq_proveedores_razon_social ON proveedores (lower(razon_social));

        -- Un proveedor por nombre, sin distinguir mayúsculas ni espacios; queda la escritura más usada.
        INSERT INTO proveedores (razon_social)
        SELECT DISTINCT ON (lower(nombre)) nombre
          FROM (
              SELECT nombre, COUNT(*) AS usos
                FROM (
                    SELECT btrim(regexp_replace(proveedor, '\s+', ' ', 'g')) AS nombre FROM inventario_movimientos
                    UNION ALL
                    SELECT btrim(regexp_replace(proveedor, '\s+', ' ', 'g')) FROM insumos
                ) AS registrados
               WHERE nombre <> ''
               GROUP BY nombre
          ) AS nombres
         ORDER BY lower(nombre), usos DESC, nombre;
    END IF;
END $$;
