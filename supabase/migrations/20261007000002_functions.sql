-- ============================================
-- UniScheduler functions and triggers
-- ============================================
-- Helper functions used by the RLS policies, the triggers that keep user
-- accounts consistent, and the reject_user() function called by the app.
--
-- The helpers are SECURITY DEFINER so they can read public.users without
-- going through that table's own RLS policies (which would recurse).
-- ============================================

-- ============================================
-- HELPERS
-- ============================================

-- Role of the signed-in user. NULL when signed out or not yet approved,
-- so an inactive account matches no role-based policy.
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT role::text FROM public.users WHERE id = auth.uid() AND is_active = true;
$$;

-- Department of the signed-in user. NULL when signed out or not yet approved.
CREATE OR REPLACE FUNCTION public.get_user_department()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT department_id FROM public.users WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.user_department(p_user UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT department_id FROM public.users WHERE id = p_user;
$$;

CREATE OR REPLACE FUNCTION public.section_department(p_section UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT department_id FROM public.sections WHERE id = p_section;
$$;

CREATE OR REPLACE FUNCTION public.semester_department(p_semester UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT department_id FROM public.semesters WHERE id = p_semester;
$$;

-- ============================================
-- REGISTRATION: create the profile row from the sign-up form
-- ============================================
-- The app passes full_name, title_prefix, role and department_id as sign-up
-- metadata. The profile is created here, never by the browser, so a new
-- account is always inactive and can never be an admin.
-- Users created from the Supabase dashboard carry no role metadata and get
-- no profile; see supabase/create-admin.sql.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_role TEXT := NEW.raw_user_meta_data->>'role';
    v_dept UUID;
BEGIN
    IF v_role IS NULL THEN
        RETURN NEW;
    END IF;

    IF v_role NOT IN ('hod', 'coordinator', 'teacher') THEN
        RAISE EXCEPTION 'Registration is not allowed for role %', v_role;
    END IF;

    v_dept := NULLIF(NEW.raw_user_meta_data->>'department_id', '')::uuid;
    IF v_dept IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.departments WHERE id = v_dept AND is_active = true
    ) THEN
        RAISE EXCEPTION 'A valid department is required to register';
    END IF;

    INSERT INTO public.users (id, email, full_name, title_prefix, role, department_id, is_active)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), NEW.email),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'title_prefix'), ''),
        v_role,
        v_dept,
        false
    );
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================
-- USERS: what each role may change
-- ============================================
-- RLS decides which rows a user may update; this trigger decides which
-- columns. Admin: anything. Yourself: name and title only. HOD on a
-- coordinator, or coordinator on a teacher, in the same department:
-- is_active only.

CREATE OR REPLACE FUNCTION public.guard_user_update()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
    v_role TEXT;
    v_dept UUID;
BEGIN
    -- SQL editor, migrations and the service role have no signed-in user
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    v_role := public.get_user_role();
    v_dept := public.get_user_department();

    IF v_role = 'admin' THEN
        RETURN NEW;
    END IF;

    IF NEW.id <> OLD.id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.department_id IS DISTINCT FROM OLD.department_id THEN
        RAISE EXCEPTION 'Only an admin can change a user''s role, department or email';
    END IF;

    IF OLD.id = auth.uid() THEN
        IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
            RAISE EXCEPTION 'You cannot change your own activation status';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.full_name IS DISTINCT FROM OLD.full_name
       OR NEW.title_prefix IS DISTINCT FROM OLD.title_prefix THEN
        RAISE EXCEPTION 'You can only activate or deactivate other users';
    END IF;

    IF OLD.department_id IS DISTINCT FROM v_dept
       OR NOT ((v_role = 'hod' AND OLD.role = 'coordinator')
            OR (v_role = 'coordinator' AND OLD.role = 'teacher')) THEN
        RAISE EXCEPTION 'You are not allowed to manage this user';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER guard_users_update
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.guard_user_update();

-- ============================================
-- DEPARTMENTS: keep hod_id / coordinator_id in step with users
-- ============================================
-- Whoever approves or deactivates a HOD or coordinator, the department's
-- hod_id / coordinator_id follows. Deleting a user is covered by the
-- ON DELETE SET NULL foreign keys.

CREATE OR REPLACE FUNCTION public.sync_department_heads()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        UPDATE public.departments d SET hod_id = NULL
        WHERE d.hod_id = NEW.id
          AND NOT (COALESCE(NEW.is_active, false) AND NEW.role = 'hod'
                   AND NEW.department_id IS NOT DISTINCT FROM d.id);

        UPDATE public.departments d SET coordinator_id = NULL
        WHERE d.coordinator_id = NEW.id
          AND NOT (COALESCE(NEW.is_active, false) AND NEW.role = 'coordinator'
                   AND NEW.department_id IS NOT DISTINCT FROM d.id);
    END IF;

    IF COALESCE(NEW.is_active, false) AND NEW.department_id IS NOT NULL THEN
        IF NEW.role = 'hod' THEN
            UPDATE public.departments SET hod_id = NEW.id
            WHERE id = NEW.department_id AND hod_id IS DISTINCT FROM NEW.id;
        ELSIF NEW.role = 'coordinator' THEN
            UPDATE public.departments SET coordinator_id = NEW.id
            WHERE id = NEW.department_id AND coordinator_id IS DISTINCT FROM NEW.id;
        END IF;
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER sync_department_heads
    AFTER INSERT OR UPDATE OF is_active, role, department_id ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.sync_department_heads();

-- ============================================
-- REJECT A PENDING REGISTRATION
-- ============================================
-- Removes the account completely so the email can register again.
-- Admin may reject anyone; a HOD their department's coordinators; a
-- coordinator their department's teachers. Refused for accounts that were
-- ever given course assignments, because deleting those would delete
-- timetable data with them: deactivate such accounts instead.

CREATE OR REPLACE FUNCTION public.reject_user(target UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_role TEXT := public.get_user_role();
    v_dept UUID := public.get_user_department();
    t RECORD;
BEGIN
    SELECT id, role, department_id, is_active INTO t FROM public.users WHERE id = target;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'User not found';
    END IF;

    IF NOT COALESCE(
           v_role = 'admin'
        OR (v_role = 'hod' AND t.role = 'coordinator' AND t.department_id = v_dept)
        OR (v_role = 'coordinator' AND t.role = 'teacher' AND t.department_id = v_dept),
        false) THEN
        RAISE EXCEPTION 'You are not allowed to reject this user';
    END IF;

    IF t.is_active THEN
        RAISE EXCEPTION 'This account is active. Deactivate it instead of rejecting it';
    END IF;

    IF EXISTS (SELECT 1 FROM public.course_assignments WHERE teacher_id = target) THEN
        RAISE EXCEPTION 'This account has course assignments and cannot be deleted';
    END IF;

    DELETE FROM auth.users WHERE id = target; -- cascades to public.users
END;
$$;

REVOKE ALL ON FUNCTION public.reject_user(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_user(UUID) TO authenticated;

-- ============================================
-- REALTIME: the notification bell listens for new rows
-- ============================================

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
       AND NOT EXISTS (
           SELECT 1 FROM pg_publication_tables
           WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
       ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
END $$;
