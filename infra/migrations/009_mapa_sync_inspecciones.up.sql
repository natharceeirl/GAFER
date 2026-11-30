-- 009_mapa_sync_inspecciones (GAF-62)
-- Estado del puente entre la sincronización de campo (sync.v1) y el Mapa Murino, una fila por inspección.
-- Idempotente: el migrador reaplica todas las migraciones en cada ejecución.
--
--   * ACTUALIZADO: lo sincronizado ya figura en el mapa de la visita (planos = dónde).
--   * PENDIENTE: no se pudo llevar al mapa todavía; motivos explica por qué (falta el plano, la posición,
--     estaciones del plano que aún no llegan, visita en revisión...). Se recalcula con cada lote nuevo.
--   * SIN_ESTACIONES: la inspección aún no tiene operaciones de estación.
-- Lo sincronizado nunca se pierde: queda en inspecciones_auditoria aunque el mapa esté pendiente.

CREATE TABLE IF NOT EXISTS mapa_sync_inspecciones (
    inspeccion_id UUID PRIMARY KEY REFERENCES inspecciones(id) ON DELETE CASCADE,
    visita_id UUID REFERENCES visitas(id) ON DELETE SET NULL,
    estado VARCHAR(20) NOT NULL CHECK (estado IN ('ACTUALIZADO', 'PENDIENTE', 'SIN_ESTACIONES')),
    planos JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(planos) = 'array'),
    motivos JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(motivos) = 'array'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mapa_sync_inspecciones_visita ON mapa_sync_inspecciones(visita_id);
CREATE INDEX IF NOT EXISTS idx_mapa_sync_inspecciones_pendientes ON mapa_sync_inspecciones(estado) WHERE estado = 'PENDIENTE';
