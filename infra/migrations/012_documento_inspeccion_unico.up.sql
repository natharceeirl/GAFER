-- 012_documento_inspeccion_unico
-- Una inspección tiene a lo sumo un documento. Al cerrar la inspección se emite su INFORME vinculado por
-- `documentos.inspeccion_id` (el PDF carga de ahí la firma del cliente y las fotos); el índice único impide que un
-- reintento o dos cierres/vínculos simultáneos dejen dos documentos para la misma inspección.
-- Los documentos sin inspección (NULL) no se ven afectados.
-- Idempotente: el migrador vuelve a aplicar todas las migraciones.

CREATE UNIQUE INDEX IF NOT EXISTS uq_documentos_inspeccion
    ON documentos(inspeccion_id) WHERE inspeccion_id IS NOT NULL;
