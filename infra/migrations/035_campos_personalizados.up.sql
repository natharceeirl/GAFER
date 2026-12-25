-- 035_campos_personalizados
-- Spec §4: "El Administrador puede crear campos requeridos en cada bloque". Cada definición vale para un tipo de servicio
-- (o para todos, tipo_servicio NULL) y un bloque del formulario de campo. Desactivar o editar una definición no toca las
-- inspecciones ya registradas: cada registro de campo guarda la etiqueta, el tipo y el valor de entonces (§13).
-- Idempotente: el migrador reaplica todas las migraciones en orden.

CREATE TABLE IF NOT EXISTS campos_personalizados (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo_servicio VARCHAR(3) NULL CHECK (tipo_servicio IS NULL OR tipo_servicio IN ('DSF', 'DSS', 'DRT', 'LRA', 'LTG', 'LTS', 'LAM')),
    bloque VARCHAR(32) NOT NULL CHECK (bloque IN (
        'IDENTIFICACION', 'PERSONAL', 'EQUIPOS', 'INSUMOS', 'METODOS', 'CONDICIONES', 'DIAGNOSTICO', 'ACCIONES',
        'OBSERVACIONES', 'RECOMENDACIONES', 'CONFORMIDAD', 'CERTIFICADO')),
    etiqueta VARCHAR(120) NOT NULL CHECK (length(btrim(etiqueta)) > 0),
    tipo VARCHAR(16) NOT NULL CHECK (tipo IN ('TEXTO', 'NUMERO', 'SI_NO', 'LISTA')),
    requerido BOOLEAN NOT NULL DEFAULT FALSE,
    opciones JSONB NOT NULL DEFAULT '[]'::jsonb,
    orden INTEGER NOT NULL DEFAULT 0 CHECK (orden >= 0),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_campos_personalizados_servicio_bloque
    ON campos_personalizados (tipo_servicio, bloque, orden);
