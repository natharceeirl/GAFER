-- 023_certificados_saneamiento
-- Certificado de Saneamiento Ambiental: documento CERTIFICADO (secuencia global, `CERTIFICADO-NNN-AAAA`) emitido sobre un
-- INFORME aprobado cuyo servicio requiere certificado. Esta tabla lo vincula con su informe, la inspección y el servicio, y
-- guarda los datos congelados al emitirlo (fecha del servicio, vigencia, servicios, productos, área): el PDF se arma con
-- ellos y no con datos vivos. Una fila no se modifica ni se borra.
--   * informe_id único: un informe tiene a lo sumo un certificado.
--   * vigente_hasta = fecha_servicio + vigencia_dias (CHECK): la misma regla de los vencimientos del panel de control.
-- El certificado no usa `documentos.inspeccion_id`: por el índice único de 012 esa columna es del informe de la inspección.
-- Numerada 023 porque 022 queda reservada para otra rama en curso. Idempotente: el migrador reaplica todas en orden.

CREATE TABLE IF NOT EXISTS certificados_saneamiento (
    documento_id UUID PRIMARY KEY REFERENCES documentos(id) ON DELETE CASCADE,
    informe_id UUID NOT NULL REFERENCES documentos(id) ON DELETE RESTRICT,
    inspeccion_id UUID NOT NULL REFERENCES inspecciones(id) ON DELETE RESTRICT,
    servicio_id UUID NOT NULL REFERENCES servicios_contratados(id) ON DELETE RESTRICT,
    fecha_servicio DATE NOT NULL,
    vigencia_dias INTEGER NOT NULL CHECK (vigencia_dias > 0),
    vigente_hasta DATE NOT NULL,
    datos JSONB NOT NULL CHECK (jsonb_typeof(datos) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_certificados_saneamiento_informe UNIQUE (informe_id),
    CONSTRAINT ck_certificados_saneamiento_vigencia CHECK (vigente_hasta = fecha_servicio + vigencia_dias)
);

CREATE INDEX IF NOT EXISTS idx_certificados_saneamiento_servicio ON certificados_saneamiento (servicio_id, fecha_servicio);

CREATE OR REPLACE FUNCTION certificados_saneamiento_inmutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Los datos congelados del certificado % no se modifican ni se borran', OLD.documento_id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_certificados_saneamiento_inmutable ON certificados_saneamiento;
CREATE TRIGGER trg_certificados_saneamiento_inmutable
    BEFORE UPDATE OR DELETE ON certificados_saneamiento
    FOR EACH ROW EXECUTE FUNCTION certificados_saneamiento_inmutable();
