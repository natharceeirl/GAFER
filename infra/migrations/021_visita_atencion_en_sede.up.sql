-- 021: visitas creadas por una atención en sede sin visita programada (GAF-114, decisión C12).
-- Un técnico activo puede atender cualquier sede activa sin visita del servicio ese día. Al sincronizar estaciones el
-- servidor crea la visita de esa atención (origen ATENCION_EN_SEDE) y la vincula a la inspección, para que el Mapa
-- Murino se actualice. Las visitas existentes quedan como PROGRAMADA.
-- Idempotente: columna, restricción e índice se crean solo si faltan.
ALTER TABLE visitas ADD COLUMN IF NOT EXISTS origen VARCHAR(20) NOT NULL DEFAULT 'PROGRAMADA';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'visitas_origen_check') THEN
        ALTER TABLE visitas ADD CONSTRAINT visitas_origen_check CHECK (origen IN ('PROGRAMADA', 'ATENCION_EN_SEDE'));
    END IF;
END $$;

-- A lo sumo una visita de atención por servicio y día: dos sincronizaciones simultáneas no crean dos.
CREATE UNIQUE INDEX IF NOT EXISTS idx_visitas_atencion_en_sede_unica
    ON visitas (servicio_id, fecha) WHERE origen = 'ATENCION_EN_SEDE';
