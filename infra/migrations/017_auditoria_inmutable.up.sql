-- 017_auditoria_inmutable (GAF-75)
-- Decisión C6 / Spec §8.4: el registro de auditoría es inmodificable. Nadie edita ni borra un evento, ni siquiera con
-- SQL directo: la base rechaza todo UPDATE y DELETE sobre auditoria_eventos.
-- Única excepción: la clave foránea actor_id es ON DELETE SET NULL. Si se borra a una persona, la base desvincula su ID
-- de sus eventos (el usuario y el rol del evento se conservan). Se permite solo cuando lo hace la propia clave foránea
-- (trigger anidado) y solo si lo único que cambia es actor_id a NULL.
-- Idempotente: el migrador reaplica todas las migraciones en orden.

CREATE OR REPLACE FUNCTION auditoria_eventos_inmutable() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'UPDATE'
       AND pg_trigger_depth() > 1
       AND OLD.actor_id IS NOT NULL
       AND NEW.actor_id IS NULL
       AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Los eventos de auditoría no se modifican ni se borran (evento %)', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auditoria_eventos_inmutable ON auditoria_eventos;
CREATE TRIGGER trg_auditoria_eventos_inmutable
    BEFORE UPDATE OR DELETE ON auditoria_eventos
    FOR EACH ROW EXECUTE FUNCTION auditoria_eventos_inmutable();

-- Filtros de la consulta del Administrador (GAF-75): acción y rol, del más reciente al más antiguo.
CREATE INDEX IF NOT EXISTS idx_auditoria_eventos_accion ON auditoria_eventos(accion, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_eventos_rol ON auditoria_eventos(actor_rol, created_at DESC);
