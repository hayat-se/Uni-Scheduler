-- ============================================
-- Notification triggers and email delivery
-- ============================================
-- Every notification is created in the database, so it is sent whichever
-- screen (or API call) caused the event. The 27 events:
--
--   Accounts      registration_pending, account_approved, account_deactivated
--   Settings      autonomy_changed
--   Courses       course_assigned, course_unassigned
--   Timetable     timetable_published, timetable_unpublished,
--                 timetable_change_requested, timetable_change_reviewed
--   Availability  availability_refresh_requested
--   Leave         leave_submitted, leave_emergency, leave_approved,
--                 leave_rejected, leave_cancelled
--   Makeup        makeup_proposed, makeup_scheduled, makeup_accepted,
--                 makeup_declined, makeup_cancelled, makeup_requested,
--                 makeup_request_declined
--   Attendance    class_missed, missed_hours_warning, missed_hours_alert,
--                 missed_hours_critical
--
-- This file adds the account, settings, course and timetable triggers; the
-- others are sent by 20261217000001_hod_approval.sql (reviews) and
-- 20261218000002_leave_makeup_attendance.sql.
--
-- Email: each new notification can also be emailed by the Edge Function
-- supabase/functions/send-notification-email (through Resend), called by a
-- Database Webhook on notifications INSERT. users.email_notifications lets a
-- user turn emails off; notifications.emailed_at records what was sent.
-- See docs/DEPLOYMENT.md.
--
-- Apply after 20261218000002_leave_makeup_attendance.sql.
-- ============================================

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS emailed_at TIMESTAMP WITH TIME ZONE;

-- ============================================
-- USERS: column rules, now including the email preference
-- ============================================
-- As in 20261007000002_functions.sql; a HOD or Coordinator managing another
-- user still changes only is_active (not their email preference).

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
       OR NEW.title_prefix IS DISTINCT FROM OLD.title_prefix
       OR NEW.email_notifications IS DISTINCT FROM OLD.email_notifications THEN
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

-- ============================================
-- ACCOUNTS
-- ============================================

CREATE OR REPLACE FUNCTION public.notify_account_events()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_name TEXT := btrim(COALESCE(NEW.title_prefix || ' ', '') || NEW.full_name);
    v_dept TEXT;
    a UUID;
BEGIN
    SELECT name INTO v_dept FROM public.departments WHERE id = NEW.department_id;

    IF TG_OP = 'INSERT' THEN
        IF COALESCE(NEW.is_active, false) OR NEW.role NOT IN ('hod', 'coordinator', 'teacher') THEN
            RETURN NULL;
        END IF;
        IF NEW.role = 'hod' THEN
            FOR a IN SELECT id FROM public.users WHERE role = 'admin' AND is_active LOOP
                PERFORM public.notify_user(a, 'registration_pending', 'New HOD registration',
                    v_name || ' registered as HOD of ' || COALESCE(v_dept, 'a department') || ' and is waiting for approval.',
                    '/admin/approvals', NEW.id, 'user');
            END LOOP;
        ELSIF NEW.role = 'coordinator' THEN
            PERFORM public.notify_user(public.department_hod(NEW.department_id), 'registration_pending',
                'New Coordinator registration', v_name || ' registered as Coordinator and is waiting for your approval.',
                '/hod/approvals', NEW.id, 'user');
        ELSE
            PERFORM public.notify_user(public.department_coordinator(NEW.department_id), 'registration_pending',
                'New Teacher registration', v_name || ' registered as a Teacher and is waiting for your approval.',
                '/coordinator/approvals', NEW.id, 'user');
        END IF;
        RETURN NULL;
    END IF;

    IF NEW.is_active IS DISTINCT FROM OLD.is_active AND NEW.role <> 'admin' THEN
        IF NEW.is_active THEN
            PERFORM public.notify_user(NEW.id, 'account_approved', 'Account approved',
                'Your UniScheduler account has been approved. Welcome to the ' || COALESCE(v_dept, '') || ' department.',
                '/' || NEW.role, NEW.id, 'user');
        ELSE
            PERFORM public.notify_user(NEW.id, 'account_deactivated', 'Account deactivated',
                'Your UniScheduler account has been deactivated. Contact your department if you think this is a mistake.',
                NULL, NEW.id, 'user');
        END IF;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_account_events ON public.users;
CREATE TRIGGER notify_account_events
    AFTER INSERT OR UPDATE OF is_active ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.notify_account_events();

-- ============================================
-- DEPARTMENT SETTINGS: Coordinator autonomy
-- ============================================

CREATE OR REPLACE FUNCTION public.notify_autonomy_changed()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.coordinator_autonomy IS NOT DISTINCT FROM OLD.coordinator_autonomy THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'INSERT' AND NOT COALESCE(NEW.coordinator_autonomy, false) THEN
        RETURN NULL; -- a new department starts with autonomy off: nothing changed
    END IF;
    PERFORM public.notify_user(public.department_coordinator(NEW.department_id), 'autonomy_changed',
        CASE WHEN NEW.coordinator_autonomy THEN 'Coordinator autonomy turned on' ELSE 'Coordinator autonomy turned off' END,
        CASE WHEN NEW.coordinator_autonomy
             THEN 'The HOD turned autonomy on: your timetable changes are now saved directly.'
             ELSE 'The HOD turned autonomy off: your timetable changes now need HOD approval.' END,
        '/coordinator/timetable', NEW.department_id, 'department');
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_autonomy_changed ON public.department_settings;
CREATE TRIGGER notify_autonomy_changed
    AFTER INSERT OR UPDATE OF coordinator_autonomy ON public.department_settings
    FOR EACH ROW EXECUTE FUNCTION public.notify_autonomy_changed();

-- ============================================
-- COURSE ASSIGNMENTS
-- ============================================

CREATE OR REPLACE FUNCTION public.notify_course_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    r RECORD;
    v_text TEXT;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.teacher_id IS NOT DISTINCT FROM OLD.teacher_id THEN
        RETURN NULL;
    END IF;

    -- removed: skip when the whole section is being deleted
    IF TG_OP IN ('DELETE', 'UPDATE') THEN
        SELECT co.short_code || ' – ' || co.name || ' for ' || sec.name || COALESCE(' (' || g.name || ')', '')
            || ', ' || sem.name AS what
          INTO r
        FROM public.sections sec
        JOIN public.semesters sem ON sem.id = sec.semester_id
        LEFT JOIN public.courses co ON co.id = OLD.course_id
        LEFT JOIN public.special_groups g ON g.id = OLD.special_group_id
        WHERE sec.id = OLD.section_id;
        IF FOUND AND r.what IS NOT NULL THEN
            PERFORM public.notify_user(OLD.teacher_id, 'course_unassigned', 'Course removed',
                'You are no longer assigned ' || r.what || '.', '/teacher/timetable', OLD.section_id, 'section');
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        SELECT co.short_code || ' – ' || co.name || ' for ' || sec.name || COALESCE(' (' || g.name || ')', '')
            || ', ' || sem.name INTO v_text
        FROM public.sections sec
        JOIN public.semesters sem ON sem.id = sec.semester_id
        LEFT JOIN public.courses co ON co.id = NEW.course_id
        LEFT JOIN public.special_groups g ON g.id = NEW.special_group_id
        WHERE sec.id = NEW.section_id;
        PERFORM public.notify_user(NEW.teacher_id, 'course_assigned', 'Course assigned',
            'You have been assigned ' || COALESCE(v_text, 'a course') || '.', '/teacher/timetable', NEW.section_id, 'section');
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_course_assignment ON public.course_assignments;
CREATE TRIGGER notify_course_assignment
    AFTER INSERT OR UPDATE OF teacher_id OR DELETE ON public.course_assignments
    FOR EACH ROW EXECUTE FUNCTION public.notify_course_assignment();

-- ============================================
-- TIMETABLE: publish, unpublish, and requests for the HOD
-- ============================================
-- Statement-level, so one copy or "send N requests" action sends the HOD one
-- notification per section instead of one per class.

CREATE OR REPLACE FUNCTION public.notify_timetable_changes()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    r RECORD;
    t UUID;
    v_section TEXT;
    v_semester TEXT;
    v_dept UUID;
    v_body TEXT;
    v_code TEXT;
BEGIN
    -- Published or unpublished: the section's teachers and the HOD
    FOR r IN
        SELECT DISTINCT ON (section_id, change_type) section_id, change_type
        FROM new_rows
        WHERE status = 'approved' AND change_type IN ('publish', 'unpublish')
    LOOP
        SELECT sec.name, sem.name, sec.department_id INTO v_section, v_semester, v_dept
        FROM public.sections sec JOIN public.semesters sem ON sem.id = sec.semester_id
        WHERE sec.id = r.section_id;

        v_body := COALESCE(v_section, 'Section') || ' – ' || COALESCE(v_semester, '')
            || CASE WHEN r.change_type = 'unpublish'
                    THEN ' was unpublished for changes. You will be notified when it is published again.'
                    ELSE ' is now published.' END;

        FOR t IN
            SELECT DISTINCT ca.teacher_id
            FROM public.timetable_slots ts
            JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
            WHERE ts.section_id = r.section_id AND ca.teacher_id IS NOT NULL
        LOOP
            PERFORM public.notify_user(t,
                CASE WHEN r.change_type = 'publish' THEN 'timetable_published' ELSE 'timetable_unpublished' END,
                CASE WHEN r.change_type = 'publish' THEN 'Timetable published' ELSE 'Timetable unpublished' END,
                v_body, '/teacher/timetable', r.section_id, 'section');
        END LOOP;

        PERFORM public.notify_user(public.department_hod(v_dept),
            CASE WHEN r.change_type = 'publish' THEN 'timetable_published' ELSE 'timetable_unpublished' END,
            CASE WHEN r.change_type = 'publish' THEN 'Timetable published' ELSE 'Timetable unpublished' END,
            v_body, '/hod/timetable?section=' || r.section_id, r.section_id, 'section');
    END LOOP;

    -- Requests waiting for the HOD, one notification per section
    FOR r IN
        SELECT section_id, count(*) AS n,
               (array_agg(change_type ORDER BY created_at))[1] AS first_type,
               (array_agg(COALESCE(new_values, old_values) ORDER BY created_at))[1] AS first_values,
               (array_agg(new_values ORDER BY created_at))[1] AS first_new
        FROM new_rows
        WHERE status = 'pending'
        GROUP BY section_id
    LOOP
        SELECT sec.name, sec.department_id INTO v_section, v_dept FROM public.sections sec WHERE sec.id = r.section_id;
        IF r.n = 1 THEN
            SELECT co.short_code INTO v_code
            FROM public.course_assignments ca JOIN public.courses co ON co.id = ca.course_id
            WHERE ca.id = (r.first_values->>'course_assignment_id')::UUID;
            v_body := COALESCE(v_section, 'Section') || ': request to ' || CASE r.first_type
                WHEN 'create' THEN 'add ' || COALESCE(v_code, 'a class')
                WHEN 'update' THEN 'change ' || COALESCE(v_code, 'a class')
                WHEN 'delete' THEN 'remove ' || COALESCE(v_code, 'a class')
                WHEN 'bulk_delete' THEN 'clear the timetable'
                WHEN 'auto_generate' THEN 'replace the timetable with a generated one ('
                     || COALESCE(r.first_new->>'slot_count', '?') || ' classes)'
                ELSE 'change the timetable' END;
        ELSE
            v_body := COALESCE(v_section, 'Section') || ': ' || r.n || ' change requests are waiting for your review';
        END IF;
        PERFORM public.notify_user(public.department_hod(v_dept), 'timetable_change_requested',
            'Timetable change awaiting approval', v_body, '/hod/timetable?tab=changes', r.section_id, 'section');
    END LOOP;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS notify_timetable_changes ON public.timetable_changes;
CREATE TRIGGER notify_timetable_changes
    AFTER INSERT ON public.timetable_changes
    REFERENCING NEW TABLE AS new_rows
    FOR EACH STATEMENT EXECUTE FUNCTION public.notify_timetable_changes();

-- ============================================
-- EMAIL DELIVERY
-- ============================================
-- The Edge Function marks each notification it emails. Nothing else may set
-- emailed_at: users can only mark their own notifications read.

CREATE OR REPLACE FUNCTION public.guard_notification_update()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND public.get_user_role() IS DISTINCT FROM 'admin'
       AND (to_jsonb(NEW) - 'is_read') <> (to_jsonb(OLD) - 'is_read') THEN
        RAISE EXCEPTION 'Only the read status of a notification can be changed';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_notification_update ON public.notifications;
CREATE TRIGGER guard_notification_update
    BEFORE UPDATE ON public.notifications
    FOR EACH ROW EXECUTE FUNCTION public.guard_notification_update();

-- Every notification is now created by a trigger or RPC (SECURITY DEFINER),
-- so staff no longer insert notifications from the browser.
DROP POLICY IF EXISTS "Staff notify their department" ON public.notifications;

-- The notification bell needs to see the new columns live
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
