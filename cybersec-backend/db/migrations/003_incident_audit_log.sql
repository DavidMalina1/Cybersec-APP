-- Audit log: every change to an incident (who, when, what), written by a trigger.
--
-- Who: the backend runs each change inside a transaction that first sets
--   app.user_id and app.user_email (set_config(..., true) = only for this transaction).
--   Changes made elsewhere (e.g. the SQL Editor) are logged too, with no user.
-- Tamper-proof: rows cannot be updated or deleted, and they are kept after the incident is deleted
--   (incident_id has no foreign key on purpose).

CREATE TABLE public.incident_events (
    id                BIGINT      GENERATED ALWAYS AS IDENTITY,
    incident_id       INTEGER     NOT NULL,
    changed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    changed_by        UUID,
    changed_by_email  TEXT,
    action            VARCHAR(15) NOT NULL,
    old_status        VARCHAR(12),
    new_status        VARCHAR(12),
    -- created/deleted: the whole row; updated: only the changed fields as {"field": {"old": ..., "new": ...}}
    changes           JSONB       NOT NULL,
    CONSTRAINT incident_events_pkey         PRIMARY KEY (id),
    CONSTRAINT incident_events_action_check CHECK (action IN ('created', 'updated', 'status_changed', 'deleted')),
    CONSTRAINT incident_events_changed_by_fkey
        FOREIGN KEY (changed_by) REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX idx_incident_events_incident   ON public.incident_events (incident_id, changed_at);
CREATE INDEX idx_incident_events_changed_at ON public.incident_events (changed_at DESC);

ALTER TABLE public.incident_events ENABLE ROW LEVEL SECURITY;

-- Writes one log row for every INSERT / UPDATE / DELETE on incidents
CREATE OR REPLACE FUNCTION public.log_incident_change()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    v_user_id  UUID := nullif(current_setting('app.user_id', true), '')::uuid;
    v_email    TEXT := nullif(current_setting('app.user_email', true), '');
    v_changes  JSONB;
    v_action   TEXT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.incident_events (incident_id, changed_by, changed_by_email, action, new_status, changes)
        VALUES (NEW.id, v_user_id, v_email, 'created', NEW.status, to_jsonb(NEW));
        RETURN NEW;

    ELSIF TG_OP = 'UPDATE' THEN
        -- Keep only the fields whose value really changed
        SELECT coalesce(jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value)), '{}')
          INTO v_changes
          FROM jsonb_each(to_jsonb(NEW)) n
          JOIN jsonb_each(to_jsonb(OLD)) o ON o.key = n.key
         WHERE n.value IS DISTINCT FROM o.value;

        IF v_changes = '{}' THEN
            RETURN NEW; -- nothing changed, nothing to log
        END IF;

        v_action := CASE WHEN v_changes ?& ARRAY['status'] AND (SELECT count(*) FROM jsonb_object_keys(v_changes)) = 1
                         THEN 'status_changed' ELSE 'updated' END;

        INSERT INTO public.incident_events
               (incident_id, changed_by, changed_by_email, action, old_status, new_status, changes)
        VALUES (NEW.id, v_user_id, v_email, v_action, OLD.status, NEW.status, v_changes);
        RETURN NEW;

    ELSE -- DELETE
        INSERT INTO public.incident_events (incident_id, changed_by, changed_by_email, action, old_status, changes)
        VALUES (OLD.id, v_user_id, v_email, 'deleted', OLD.status, to_jsonb(OLD));
        RETURN OLD;
    END IF;
END;
$$;

CREATE TRIGGER trg_incidents_audit
AFTER INSERT OR UPDATE OR DELETE ON public.incidents
FOR EACH ROW EXECUTE FUNCTION public.log_incident_change();

-- The log is append-only: editing or deleting an entry is refused.
-- (TRUNCATE is still possible for maintenance, e.g. seed.sql resetting sample data.)
CREATE OR REPLACE FUNCTION public.forbid_audit_change()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    RAISE EXCEPTION 'The audit log is append-only: entries cannot be changed or deleted'
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER trg_incident_events_append_only
BEFORE UPDATE OR DELETE ON public.incident_events
FOR EACH ROW EXECUTE FUNCTION public.forbid_audit_change();
