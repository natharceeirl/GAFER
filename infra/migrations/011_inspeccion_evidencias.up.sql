-- 011_inspeccion_evidencias
-- Fotos y firmas sincronizadas desde el campo (operaciones REGISTRO_ARCHIVO de sync.v1).
-- Antes solo quedaban en inspecciones_auditoria; aquí quedan como evidencia de la inspección para que el PDF del
-- documento cargue la firma del cliente y las fotos desde el almacenamiento.
-- Idempotente: el migrador vuelve a aplicar todas las migraciones.

CREATE TABLE IF NOT EXISTS inspecciones_evidencias (
    -- fileId generado en el teléfono: hace idempotente el registro de la evidencia.
    id UUID PRIMARY KEY,
    inspeccion_id UUID NOT NULL REFERENCES inspecciones(id) ON DELETE CASCADE,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('PHOTO', 'SIGNATURE', 'PLAN')),
    storage_key TEXT NOT NULL,
    sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    size_bytes INT NOT NULL CHECK (size_bytes > 0),
    mime_type VARCHAR(100) NOT NULL,
    capturada_en TIMESTAMPTZ NOT NULL,
    actor_id UUID REFERENCES personal(id) ON DELETE SET NULL,
    operation_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inspecciones_evidencias_inspeccion ON inspecciones_evidencias(inspeccion_id, tipo, capturada_en);
