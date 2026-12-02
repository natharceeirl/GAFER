-- Revierte 013_inspeccion_observada_editable: vuelve a la regla de la 001 (snapshot inmutable fuera de BORRADOR).
CREATE OR REPLACE FUNCTION fn_proteger_snapshot_inspeccion_cerrada()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.estado != 'BORRADOR' AND NEW.snapshot_catalogos IS DISTINCT FROM OLD.snapshot_catalogos THEN
        RAISE EXCEPTION 'Operación denegada: snapshot_catalogos es inmutable una vez cerrada la inspección (Sección 13)';
    END IF;

    IF OLD.estado != 'BORRADOR' AND NEW.estado = 'BORRADOR' THEN
        RAISE EXCEPTION 'Operación denegada: no se puede revertir una inspección cerrada a estado BORRADOR';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
