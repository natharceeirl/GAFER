-- 019_reportes_roedores (GAF-63)
-- Reporte de Inspección de Roedores: documento REPORTE de un proyecto al cierre de una visita, con el mapa murino de cada
-- plano, el mapa de calor (aura de las últimas 4 inspecciones con irradiación), el resumen y el historial de consumo.
-- Los datos se congelan AL CREAR el documento (mismo cálculo que el mapa web de esa visita): el PDF se arma con ellos y
-- no con el mapa vivo, así que corregir después una visita no cambia el reporte. Una fila no se modifica ni se borra.
-- Numerada 019 porque 015 a 018 las usan otras ramas en curso. Idempotente: el migrador reaplica todas en orden.

CREATE TABLE IF NOT EXISTS reportes_roedores (
    documento_id UUID PRIMARY KEY REFERENCES documentos(id) ON DELETE CASCADE,
    proyecto_id UUID NOT NULL REFERENCES proyectos(id),
    visita_id UUID NOT NULL REFERENCES visitas(id),
    datos JSONB NOT NULL CHECK (jsonb_typeof(datos) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reportes_roedores_proyecto ON reportes_roedores (proyecto_id, visita_id);

CREATE OR REPLACE FUNCTION reportes_roedores_inmutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Los datos congelados del reporte de roedores % no se modifican ni se borran', OLD.documento_id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_reportes_roedores_inmutable ON reportes_roedores;
CREATE TRIGGER trg_reportes_roedores_inmutable
    BEFORE UPDATE OR DELETE ON reportes_roedores
    FOR EACH ROW EXECUTE FUNCTION reportes_roedores_inmutable();
