-- 013_inspeccion_observada_editable
-- GAF-48: cuando el Supervisor observa el informe de una inspección, la inspección vuelve al técnico en estado
-- OBSERVADO (no a BORRADOR: la regla "una inspección cerrada no vuelve a BORRADOR" de la 001 se mantiene, y el
-- borrador único por servicio queda libre para la visita siguiente). Mientras está OBSERVADO el técnico corrige y la
-- vuelve a cerrar, y ese cierre vuelve a congelar el snapshot de catálogos con los datos corregidos.
-- Aquí solo cambia una cosa: el snapshot también se puede reescribir desde OBSERVADO. Desde CERRADO (o cualquier otro
-- estado) sigue siendo inmutable.
-- Idempotente: el migrador vuelve a aplicar todas las migraciones en orden (esta reemplaza la función de la 001).

CREATE OR REPLACE FUNCTION fn_proteger_snapshot_inspeccion_cerrada()
RETURNS TRIGGER AS $$
BEGIN
    -- Solo un borrador o una inspección devuelta al técnico (OBSERVADO) pueden reescribir su snapshot
    IF OLD.estado NOT IN ('BORRADOR', 'OBSERVADO') AND NEW.snapshot_catalogos IS DISTINCT FROM OLD.snapshot_catalogos THEN
        RAISE EXCEPTION 'Operación denegada: snapshot_catalogos es inmutable una vez cerrada la inspección (Sección 13)';
    END IF;

    -- Prevenir revertir estado de una inspección cerrada a BORRADOR
    IF OLD.estado != 'BORRADOR' AND NEW.estado = 'BORRADOR' THEN
        RAISE EXCEPTION 'Operación denegada: no se puede revertir una inspección cerrada a estado BORRADOR';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
