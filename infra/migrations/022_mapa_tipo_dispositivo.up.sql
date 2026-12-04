-- 022_mapa_tipo_dispositivo (GAF-102)
-- Leyenda real de GAFER en el Mapa Murino: cada estación lleva su tipo de dispositivo (triángulo de color).
-- Idempotente: el migrador reaplica todas las migraciones en cada ejecución.
--
--   * mapa_estaciones.tipo_dispositivo: el tipo con que se registró la estación. Se completa desde la forma anterior:
--     círculo (CEBO_RATICIDA) es cebo raticida; cuadrado (TRAMPA_MECANICA, "otro tipo de trampa" según §5.2) no dice
--     de qué trampa se trata, así que queda como TRAMPA_SIN_ESPECIFICAR (trampa genérica en la leyenda) hasta que el
--     técnico elija su tipo en una visita. No se asume trampa de captura ni de golpe: el dato no lo respalda.
--   * mapa_visita_estaciones.tipo_dispositivo: el tipo en cada visita (el técnico puede corregirlo o cambiar el
--     dispositivo). Es NULL en las filas anteriores y se lee como el de la estación: no se reescriben visitas pasadas
--     (las visitas en revisión son inmutables, trg_proteger_mapa_visita).
--   * El estado de la estación en la visita (sin actividad, con actividad, sin inspección, cambio de cebo) no se
--     guarda: se deriva de la inspección de cada visita (consumo, estado físico y estado de la planilla).
--   * tipo_estacion se conserva y se sigue escribiendo (la forma que corresponde al tipo) para lo que aún la lee.

ALTER TABLE mapa_estaciones ADD COLUMN IF NOT EXISTS tipo_dispositivo VARCHAR(30);

UPDATE mapa_estaciones
   SET tipo_dispositivo = CASE tipo_estacion WHEN 'CEBO_RATICIDA' THEN 'CEBO_RATICIDA' ELSE 'TRAMPA_SIN_ESPECIFICAR' END
 WHERE tipo_dispositivo IS NULL;

-- Quien todavía inserta solo la forma (una API anterior durante el despliegue, scripts) recibe el mismo valor.
CREATE OR REPLACE FUNCTION fn_tipo_dispositivo_desde_forma() RETURNS trigger AS $$
BEGIN
    IF NEW.tipo_dispositivo IS NULL THEN
        NEW.tipo_dispositivo := CASE NEW.tipo_estacion WHEN 'CEBO_RATICIDA' THEN 'CEBO_RATICIDA' ELSE 'TRAMPA_SIN_ESPECIFICAR' END;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tipo_dispositivo_desde_forma ON mapa_estaciones;
CREATE TRIGGER trg_tipo_dispositivo_desde_forma
    BEFORE INSERT ON mapa_estaciones
    FOR EACH ROW EXECUTE FUNCTION fn_tipo_dispositivo_desde_forma();

ALTER TABLE mapa_estaciones ALTER COLUMN tipo_dispositivo SET NOT NULL;

ALTER TABLE mapa_visita_estaciones ADD COLUMN IF NOT EXISTS tipo_dispositivo VARCHAR(30);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mapa_estaciones_tipo_dispositivo_check') THEN
        ALTER TABLE mapa_estaciones ADD CONSTRAINT mapa_estaciones_tipo_dispositivo_check CHECK (
            tipo_dispositivo IN ('CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA', 'TRAMPA_SIN_ESPECIFICAR')
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mapa_visita_estaciones_tipo_dispositivo_check') THEN
        ALTER TABLE mapa_visita_estaciones ADD CONSTRAINT mapa_visita_estaciones_tipo_dispositivo_check CHECK (
            tipo_dispositivo IS NULL
            OR tipo_dispositivo IN ('CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA', 'TRAMPA_SIN_ESPECIFICAR')
        );
    END IF;
END $$;
