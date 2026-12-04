-- Access log: every time a login is given a role, has it changed or loses it (who, when, what).
-- Written by a trigger on user_roles, the same way as the incident audit log (003):
-- the backend sets app.user_id / app.user_email for the transaction; changes made elsewhere
-- (SQL Editor, set_user_role) are logged with no user. Append-only, kept after the login is deleted.

CREATE TABLE public.user_role_events (
    id                BIGINT      GENERATED ALWAYS AS IDENTITY,
    changed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    changed_by        UUID,
    changed_by_email  TEXT,
    user_id           UUID        NOT NULL,  -- no foreign key on purpose: kept after the login is deleted
    user_email        TEXT,                  -- the login's email at the time
    action            VARCHAR(10) NOT NULL,
    old_role          VARCHAR(10),
    new_role          VARCHAR(10),
    old_analyst_id    INTEGER,
    new_analyst_id    INTEGER,
    CONSTRAINT user_role_events_pkey         PRIMARY KEY (id),
    CONSTRAINT user_role_events_action_check CHECK (action IN ('granted', 'changed', 'revoked')),
    CONSTRAINT user_role_events_changed_by_fkey
        FOREIGN KEY (changed_by) REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX idx_user_role_events_changed_at ON public.user_role_events (changed_at DESC);

ALTER TABLE public.user_role_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.log_user_role_change()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    v_user_id UUID := coalesce(NEW.user_id, OLD.user_id);
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.role IS NOT DISTINCT FROM OLD.role
                        AND NEW.analyst_id IS NOT DISTINCT FROM OLD.analyst_id THEN
        RETURN NEW; -- nothing changed, nothing to log
    END IF;

    INSERT INTO public.user_role_events
           (changed_by, changed_by_email, user_id, user_email, action,
            old_role, new_role, old_analyst_id, new_analyst_id)
    VALUES (nullif(current_setting('app.user_id', true), '')::uuid,
            nullif(current_setting('app.user_email', true), ''),
            v_user_id,
            (SELECT u.email FROM auth.users u WHERE u.id = v_user_id),
            CASE TG_OP WHEN 'INSERT' THEN 'granted' WHEN 'UPDATE' THEN 'changed' ELSE 'revoked' END,
            CASE WHEN TG_OP <> 'INSERT' THEN OLD.role END,
            CASE WHEN TG_OP <> 'DELETE' THEN NEW.role END,
            CASE WHEN TG_OP <> 'INSERT' THEN OLD.analyst_id END,
            CASE WHEN TG_OP <> 'DELETE' THEN NEW.analyst_id END);
    RETURN coalesce(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_user_roles_audit
AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.log_user_role_change();

-- Append-only, like incident_events
CREATE TRIGGER trg_user_role_events_append_only
BEFORE UPDATE OR DELETE ON public.user_role_events
FOR EACH ROW EXECUTE FUNCTION public.forbid_audit_change();
