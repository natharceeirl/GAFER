-- 015_plano_imagen (GAF-101)
-- Imagen de fondo de un plano (plano dibujado en Office o captura satelital) y estaciones ubicadas sobre ella.
-- Idempotente: el migrador reaplica todas las migraciones en cada ejecución.
--
--   * planos_imagenes: versiones de la imagen del plano. Reemplazarla agrega una versión con otra clave: el archivo
--     anterior nunca se sobrescribe y una versión guardada no se modifica ni se borra. La vigente es la de número mayor.
--     vigente_desde es el día (Lima) en que se subió: una visita se ve con la última versión subida hasta su fecha
--     (las visitas anteriores a la primera imagen, con la primera). Así una visita pasada se sigue viendo igual (GAF-62).
--   * planos_imagen_ubicaciones: dónde quedó cada estación sobre una versión, relativo a la imagen (0 a 1). Solo la
--     versión vigente admite cambios: las anteriores quedan congeladas.
-- Lo registrado en las visitas (mapa_visita_estaciones, posición de la app sobre la cuadrícula) no cambia.

CREATE TABLE IF NOT EXISTS planos_imagenes (
    plano_id UUID NOT NULL REFERENCES planos(id) ON DELETE RESTRICT,
    version INTEGER NOT NULL CHECK (version >= 1),
    storage_key TEXT NOT NULL,
    content_type VARCHAR(20) NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg')),
    tamano_bytes INTEGER NOT NULL CHECK (tamano_bytes > 0 AND tamano_bytes <= 10485760),
    vigente_desde DATE NOT NULL,
    subida_por UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (plano_id, version),
    CONSTRAINT uq_planos_imagenes_storage_key UNIQUE (storage_key)
);

CREATE OR REPLACE FUNCTION fn_planos_imagenes_inmutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Las versiones de la imagen del plano % no se modifican ni se borran', OLD.plano_id
        USING ERRCODE = 'integrity_constraint_violation', CONSTRAINT = 'planos_imagenes_inmutable';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_planos_imagenes_inmutable ON planos_imagenes;
CREATE TRIGGER trg_planos_imagenes_inmutable
    BEFORE UPDATE OR DELETE ON planos_imagenes
    FOR EACH ROW EXECUTE FUNCTION fn_planos_imagenes_inmutable();

CREATE TABLE IF NOT EXISTS planos_imagen_ubicaciones (
    plano_id UUID NOT NULL,
    version INTEGER NOT NULL,
    estacion_id UUID NOT NULL,
    x DOUBLE PRECISION NOT NULL CHECK (x >= 0 AND x <= 1),
    y DOUBLE PRECISION NOT NULL CHECK (y >= 0 AND y <= 1),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (plano_id, version, estacion_id),
    CONSTRAINT fk_ubicacion_imagen FOREIGN KEY (plano_id, version)
        REFERENCES planos_imagenes (plano_id, version) ON DELETE RESTRICT,
    CONSTRAINT fk_ubicacion_estacion FOREIGN KEY (estacion_id, plano_id)
        REFERENCES mapa_estaciones (id, plano_id) ON DELETE RESTRICT
);

CREATE OR REPLACE FUNCTION fn_ubicacion_sobre_imagen_vigente() RETURNS trigger AS $$
DECLARE
    v_plano UUID;
    v_version INTEGER;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_plano := OLD.plano_id;
        v_version := OLD.version;
    ELSE
        v_plano := NEW.plano_id;
        v_version := NEW.version;
    END IF;
    IF v_version IS DISTINCT FROM (SELECT max(version) FROM planos_imagenes WHERE plano_id = v_plano) THEN
        RAISE EXCEPTION 'Solo se ubican estaciones sobre la imagen vigente del plano %', v_plano
            USING ERRCODE = 'integrity_constraint_violation', CONSTRAINT = 'planos_imagen_ubicacion_vigente';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ubicacion_sobre_imagen_vigente ON planos_imagen_ubicaciones;
CREATE TRIGGER trg_ubicacion_sobre_imagen_vigente
    BEFORE INSERT OR UPDATE OR DELETE ON planos_imagen_ubicaciones
    FOR EACH ROW EXECUTE FUNCTION fn_ubicacion_sobre_imagen_vigente();
