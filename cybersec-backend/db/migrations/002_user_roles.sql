-- Roles: which login (Supabase Auth user) may do what.
--   admin   - everything
--   analyst - reads everything; reports incidents; records scan results and remediations;
--             changes only the incidents assigned to them (analyst_id)
-- A login with no row here can log in but gets 403 on every request.

CREATE TABLE public.user_roles (
    user_id     UUID        NOT NULL,
    role        VARCHAR(10) NOT NULL,
    analyst_id  INTEGER,
    CONSTRAINT user_roles_pkey            PRIMARY KEY (user_id),
    CONSTRAINT user_roles_role_check      CHECK (role IN ('admin', 'analyst')),
    -- an analyst login must say which analyst it is
    CONSTRAINT user_roles_analyst_check   CHECK (role <> 'analyst' OR analyst_id IS NOT NULL),
    CONSTRAINT user_roles_analyst_id_key  UNIQUE (analyst_id),
    CONSTRAINT user_roles_user_id_fkey    FOREIGN KEY (user_id)    REFERENCES auth.users(id) ON DELETE CASCADE,
    -- deleting an analyst who still has a login is refused (409): remove the login's role first
    CONSTRAINT user_roles_analyst_id_fkey FOREIGN KEY (analyst_id) REFERENCES public.analysts(id)
);

-- Same rule as the other tables: the public Supabase API sees nothing, only the backend reads it.
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Give a login a role, by email. Examples:
--   SELECT public.set_user_role('admin@example.com', 'admin');
--   SELECT public.set_user_role('maria.ionescu@cybersec.ro', 'analyst', 2);
CREATE OR REPLACE FUNCTION public.set_user_role(p_email TEXT, p_role TEXT, p_analyst_id INTEGER DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    v_user_id UUID;
BEGIN
    SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = lower(p_email);
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'No login with the email % exists (create it in Authentication -> Users)', p_email;
    END IF;

    INSERT INTO public.user_roles (user_id, role, analyst_id)
    VALUES (v_user_id, p_role, p_analyst_id)
    ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, analyst_id = EXCLUDED.analyst_id;
END;
$$;

-- Only the database owner (SQL Editor / backend) may hand out roles, never the public API.
REVOKE ALL ON FUNCTION public.set_user_role(TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
