-- ============================================
-- Leave, makeup classes, attendance and missed hours (Phase 5)
-- ============================================
--   Teacher      requests leave (planned or emergency) for published classes,
--                answers makeup proposals, asks for makeup classes, and sees
--                their own attendance and missed hours.
--   Coordinator  approves or rejects leave, marks attendance, arranges makeup
--                classes (recommended to the teacher, or set manually), sets
--                the missed-hours thresholds and asks teachers to refresh
--                their availability.
--   HOD          reads everything in the department.
--
-- Missed hours: a class marked 'missed' (no-show) or 'cancelled' (approved
-- leave) is owed to the students until a makeup class is held, when it is
-- marked 'makeup'. A teacher's outstanding hours are compared with the
-- department's thresholds (warning, alert, critical) and the teacher,
-- Coordinator and HOD are notified as each level is reached.
--
-- Writes to leave requests and makeup requests go through the functions
-- below, which validate them and send the notifications.
--
-- Apply after 20261218000001_groups_generation_integrity.sql.
-- ============================================

-- ============================================
-- HELPERS
-- ============================================

-- Today in the university's time zone
CREATE OR REPLACE FUNCTION public.app_today()
RETURNS DATE
LANGUAGE sql STABLE
AS $$
    SELECT (now() AT TIME ZONE 'Asia/Karachi')::DATE;
$$;

CREATE OR REPLACE FUNCTION public.slot_teacher(p_slot UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT ca.teacher_id
    FROM public.timetable_slots ts
    JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    WHERE ts.id = p_slot;
$$;

CREATE OR REPLACE FUNCTION public.slot_department(p_slot UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT sec.department_id
    FROM public.timetable_slots ts
    JOIN public.sections sec ON sec.id = ts.section_id
    WHERE ts.id = p_slot;
$$;

-- "SDA · BSE-5A" or "OS-L · BSE-5A (Lab group 1)"
CREATE OR REPLACE FUNCTION public.slot_label(p_slot UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT COALESCE(co.short_code, 'Class') || ' · ' || sec.name || COALESCE(' (' || g.name || ')', '')
    FROM public.timetable_slots ts
    JOIN public.sections sec ON sec.id = ts.section_id
    LEFT JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    LEFT JOIN public.courses co ON co.id = ca.course_id
    LEFT JOIN public.special_groups g ON g.id = ts.special_group_id
    WHERE ts.id = p_slot;
$$;

-- "Mon 21 Dec 2026"
CREATE OR REPLACE FUNCTION public.date_label(p_date DATE)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
    SELECT to_char(p_date, 'Dy DD Mon YYYY');
$$;

REVOKE ALL ON FUNCTION public.slot_label(UUID) FROM PUBLIC, anon;

-- ============================================
-- LEAVE REQUESTS
-- ============================================

CREATE UNIQUE INDEX IF NOT EXISTS uq_leave_requests_active
    ON public.leave_requests (timetable_slot_id, date) WHERE status IN ('pending', 'approved');
CREATE INDEX IF NOT EXISTS idx_leave_requests_slot ON public.leave_requests(timetable_slot_id);

DROP POLICY IF EXISTS "Admin only" ON public.leave_requests;
DROP POLICY IF EXISTS "Admin manages leave requests" ON public.leave_requests;
CREATE POLICY "Admin manages leave requests"
    ON public.leave_requests FOR ALL TO authenticated
    USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');

DROP POLICY IF EXISTS "Read own or department leave requests" ON public.leave_requests;
CREATE POLICY "Read own or department leave requests"
    ON public.leave_requests FOR SELECT TO authenticated
    USING (
        teacher_id = auth.uid()
        OR (get_user_role() IN ('coordinator', 'hod') AND user_department(teacher_id) = get_user_department())
    );

-- A teacher asks for leave from some of their classes on one date.
-- Planned leave: from tomorrow on. Emergency leave: today, tomorrow, or a
-- class in the past 7 days (reported after the fact).
CREATE OR REPLACE FUNCTION public.submit_leave_request(
    p_date DATE, p_slots UUID[], p_type TEXT, p_reason TEXT)
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_today DATE := public.app_today();
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
    v_dept UUID := public.get_user_department();
    v_labels TEXT[] := '{}';
    v_body TEXT;
    s RECORD;
    n INT := 0;
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'teacher' THEN
        RAISE EXCEPTION 'Only teachers can request leave';
    END IF;
    IF p_type IS NULL OR p_type NOT IN ('planned', 'emergency') THEN
        RAISE EXCEPTION 'Choose planned or emergency leave';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'Please give a reason for the leave';
    END IF;
    IF p_slots IS NULL OR cardinality(p_slots) = 0 THEN
        RAISE EXCEPTION 'Choose at least one class';
    END IF;
    IF p_date IS NULL OR public.weekday_name(p_date) IS NULL THEN
        RAISE EXCEPTION 'Classes only run Monday to Friday';
    END IF;
    IF p_type = 'planned' AND p_date <= v_today THEN
        RAISE EXCEPTION 'Planned leave must be requested at least a day ahead. For today, use emergency leave';
    END IF;
    IF p_type = 'emergency' AND (p_date < v_today - 7 OR p_date > v_today + 1) THEN
        RAISE EXCEPTION 'Emergency leave covers today, tomorrow or a class in the past 7 days';
    END IF;

    FOR s IN
        SELECT ts.id, ts.day, ts.is_published, ca.teacher_id, sem.start_date, sem.end_date
        FROM public.timetable_slots ts
        JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
        JOIN public.sections sec ON sec.id = ts.section_id
        JOIN public.semesters sem ON sem.id = sec.semester_id
        WHERE ts.id = ANY (p_slots)
    LOOP
        IF s.teacher_id IS DISTINCT FROM v_uid THEN
            RAISE EXCEPTION 'You can only request leave from your own classes';
        END IF;
        IF NOT s.is_published THEN
            RAISE EXCEPTION 'Leave can only be requested for a published timetable';
        END IF;
        IF s.day IS DISTINCT FROM public.weekday_name(p_date) THEN
            RAISE EXCEPTION 'One of the classes is not on a %', to_char(p_date, 'FMDay');
        END IF;
        IF p_date < s.start_date OR p_date > s.end_date THEN
            RAISE EXCEPTION 'That date is outside the semester';
        END IF;
        BEGIN
            INSERT INTO public.leave_requests (teacher_id, timetable_slot_id, date, leave_type, reason)
            VALUES (v_uid, s.id, p_date, p_type, v_reason);
        EXCEPTION WHEN unique_violation THEN
            RAISE EXCEPTION 'You already have a leave request for % on that date', public.slot_label(s.id);
        END;
        v_labels := v_labels || public.slot_label(s.id);
        n := n + 1;
    END LOOP;

    IF n <> cardinality(p_slots) THEN
        RAISE EXCEPTION 'Some of the classes were not found';
    END IF;

    v_body := public.user_display_name(v_uid) || ': ' || p_type || ' leave on ' || public.date_label(p_date)
        || ' for ' || array_to_string(v_labels, ', ') || '. Reason: ' || v_reason;

    PERFORM public.notify_user(public.department_coordinator(v_dept),
        CASE WHEN p_type = 'emergency' THEN 'leave_emergency' ELSE 'leave_submitted' END,
        CASE WHEN p_type = 'emergency' THEN 'Emergency leave request' ELSE 'Leave request' END,
        v_body, '/coordinator/leave', NULL, 'leave_request');
    IF p_type = 'emergency' THEN
        PERFORM public.notify_user(public.department_hod(v_dept), 'leave_emergency',
            'Emergency leave request', v_body, NULL, NULL, 'leave_request');
    END IF;

    RETURN n;
END;
$$;

-- A teacher withdraws leave requests that have not been reviewed yet
CREATE OR REPLACE FUNCTION public.cancel_leave_request(p_ids UUID[])
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    r RECORD;
    n INT := 0;
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'teacher' THEN
        RAISE EXCEPTION 'Only teachers can withdraw their leave requests';
    END IF;
    FOR r IN
        SELECT date, count(*) AS cnt, string_agg(public.slot_label(timetable_slot_id), ', ') AS labels
        FROM public.leave_requests
        WHERE id = ANY (p_ids) AND teacher_id = v_uid AND status = 'pending'
        GROUP BY date
    LOOP
        PERFORM public.notify_user(public.department_coordinator(public.get_user_department()),
            'leave_cancelled', 'Leave request withdrawn',
            public.user_display_name(v_uid) || ' withdrew their leave request for ' || public.date_label(r.date)
                || ' (' || r.labels || ').',
            '/coordinator/leave', NULL, 'leave_request');
    END LOOP;

    DELETE FROM public.leave_requests
    WHERE id = ANY (p_ids) AND teacher_id = v_uid AND status = 'pending';
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN
        RAISE EXCEPTION 'These requests have already been reviewed';
    END IF;
    RETURN n;
END;
$$;

-- The Coordinator approves or rejects leave requests. An approved class is
-- marked 'cancelled' for that date, which counts as hours to make up.
CREATE OR REPLACE FUNCTION public.review_leave_request(p_ids UUID[], p_approve BOOLEAN, p_note TEXT DEFAULT NULL)
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_role TEXT := public.get_user_role();
    v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
    r RECORD;
    n INT := 0;
BEGIN
    IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
        RAISE EXCEPTION 'Choose at least one request';
    END IF;

    FOR r IN SELECT * FROM public.leave_requests WHERE id = ANY (p_ids) FOR UPDATE LOOP
        IF NOT COALESCE(v_role = 'admin'
               OR (v_role = 'coordinator' AND public.user_department(r.teacher_id) = public.get_user_department()), false) THEN
            RAISE EXCEPTION 'You are not allowed to review this leave request';
        END IF;
        IF r.status <> 'pending' THEN
            RAISE EXCEPTION 'This leave request has already been reviewed';
        END IF;
        n := n + 1;
    END LOOP;
    IF n <> cardinality(p_ids) THEN
        RAISE EXCEPTION 'Some of the requests were not found';
    END IF;

    UPDATE public.leave_requests SET
        status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
        reviewed_by = auth.uid(), reviewed_at = NOW(), coordinator_note = v_note
    WHERE id = ANY (p_ids);

    IF p_approve THEN
        INSERT INTO public.class_attendance (timetable_slot_id, date, status, marked_by, notes)
        SELECT timetable_slot_id, date, 'cancelled', auth.uid(), 'Approved ' || leave_type || ' leave'
        FROM public.leave_requests WHERE id = ANY (p_ids)
        ON CONFLICT (timetable_slot_id, date) DO UPDATE
            SET status = 'cancelled', marked_by = EXCLUDED.marked_by, notes = EXCLUDED.notes
            WHERE public.class_attendance.status <> 'makeup';
    END IF;

    FOR r IN
        SELECT teacher_id, date, string_agg(public.slot_label(timetable_slot_id), ', ') AS labels
        FROM public.leave_requests WHERE id = ANY (p_ids)
        GROUP BY teacher_id, date
    LOOP
        PERFORM public.notify_user(r.teacher_id,
            CASE WHEN p_approve THEN 'leave_approved' ELSE 'leave_rejected' END,
            CASE WHEN p_approve THEN 'Leave approved' ELSE 'Leave rejected' END,
            'Your leave on ' || public.date_label(r.date) || ' (' || r.labels || ') was '
                || CASE WHEN p_approve THEN 'approved. A makeup class will be arranged.' ELSE 'rejected.' END
                || COALESCE(' Note: ' || v_note, ''),
            '/teacher/leave', NULL, 'leave_request');
    END LOOP;

    RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_leave_request(DATE, UUID[], TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_leave_request(UUID[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_leave_request(UUID[], BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_leave_request(DATE, UUID[], TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_leave_request(UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_leave_request(UUID[], BOOLEAN, TEXT) TO authenticated;

-- ============================================
-- CLASS ATTENDANCE
-- ============================================

CREATE INDEX IF NOT EXISTS idx_class_attendance_date ON public.class_attendance(date);

DROP TRIGGER IF EXISTS update_class_attendance_updated_at ON public.class_attendance;
CREATE TRIGGER update_class_attendance_updated_at BEFORE UPDATE ON public.class_attendance
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP POLICY IF EXISTS "Teacher reads own attendance" ON public.class_attendance;
CREATE POLICY "Teacher reads own attendance"
    ON public.class_attendance FOR SELECT TO authenticated
    USING (slot_teacher(timetable_slot_id) = auth.uid());

-- The date must be a day the class runs, inside the semester; a class can
-- only be marked conducted or missed once its day has come.
CREATE OR REPLACE FUNCTION public.validate_class_attendance()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    s RECORD;
BEGIN
    SELECT ts.day, sem.start_date, sem.end_date INTO s
    FROM public.timetable_slots ts
    JOIN public.sections sec ON sec.id = ts.section_id
    JOIN public.semesters sem ON sem.id = sec.semester_id
    WHERE ts.id = NEW.timetable_slot_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Class not found';
    END IF;
    IF public.weekday_name(NEW.date) IS DISTINCT FROM s.day THEN
        RAISE EXCEPTION 'This class runs on %, not on %', initcap(s.day), public.date_label(NEW.date);
    END IF;
    IF NEW.date < s.start_date OR NEW.date > s.end_date THEN
        RAISE EXCEPTION 'That date is outside the semester';
    END IF;
    IF NEW.status IN ('conducted', 'missed') AND NEW.date > public.app_today() THEN
        RAISE EXCEPTION 'A class cannot be marked % before its day', NEW.status;
    END IF;
    NEW.marked_by := COALESCE(auth.uid(), NEW.marked_by);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_class_attendance ON public.class_attendance;
CREATE TRIGGER validate_class_attendance
    BEFORE INSERT OR UPDATE ON public.class_attendance
    FOR EACH ROW EXECUTE FUNCTION public.validate_class_attendance();

-- ============================================
-- MISSED HOURS
-- ============================================

-- Hours a teacher still owes in a semester: missed and cancelled classes
-- that have not been made up yet
CREATE OR REPLACE FUNCTION public.teacher_outstanding_hours(p_teacher UUID, p_semester UUID)
RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT COALESCE(sum(ts.end_slot - ts.start_slot + 1), 0)::INT
    FROM public.class_attendance a
    JOIN public.timetable_slots ts ON ts.id = a.timetable_slot_id
    JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    JOIN public.sections sec ON sec.id = ts.section_id
    WHERE ca.teacher_id = p_teacher AND sec.semester_id = p_semester
      AND a.status IN ('missed', 'cancelled');
$$;

REVOKE ALL ON FUNCTION public.teacher_outstanding_hours(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- The level each teacher was last told about, so each level is announced once
CREATE TABLE IF NOT EXISTS public.missed_hours_alerts (
    teacher_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    semester_id UUID NOT NULL REFERENCES public.semesters(id) ON DELETE CASCADE,
    level INT NOT NULL DEFAULT 0 CHECK (level BETWEEN 0 AND 3),
    outstanding_hours INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    PRIMARY KEY (teacher_id, semester_id)
);
ALTER TABLE public.missed_hours_alerts ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.missed_hours_alerts TO authenticated;
REVOKE ALL ON public.missed_hours_alerts FROM anon;

DROP POLICY IF EXISTS "Read own or department alert levels" ON public.missed_hours_alerts;
CREATE POLICY "Read own or department alert levels"
    ON public.missed_hours_alerts FOR SELECT TO authenticated
    USING (
        teacher_id = auth.uid()
        OR get_user_role() = 'admin'
        OR (get_user_role() IN ('coordinator', 'hod') AND user_department(teacher_id) = get_user_department())
    );

-- Recompute a teacher's level and announce a level that was just reached:
-- warning to the teacher, alert also to the Coordinator, critical also to the HOD
CREATE OR REPLACE FUNCTION public.refresh_missed_hours_level(p_teacher UUID, p_semester UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_hours INT;
    v_dept UUID;
    v_semester_name TEXT;
    v_warning INT := 2;
    v_alert INT := 5;
    v_critical INT := 8;
    v_level INT;
    v_prev INT;
    v_type TEXT;
    v_title TEXT;
    v_name TEXT;
BEGIN
    IF p_teacher IS NULL OR p_semester IS NULL THEN
        RETURN;
    END IF;

    SELECT department_id, name INTO v_dept, v_semester_name FROM public.semesters WHERE id = p_semester;
    SELECT COALESCE(warning_threshold, 2), COALESCE(alert_threshold, 5), COALESCE(critical_threshold, 8)
      INTO v_warning, v_alert, v_critical
    FROM public.missed_hours_config WHERE department_id = v_dept AND semester_id = p_semester;
    v_warning := COALESCE(v_warning, 2);
    v_alert := COALESCE(v_alert, 5);
    v_critical := COALESCE(v_critical, 8);

    v_hours := public.teacher_outstanding_hours(p_teacher, p_semester);
    v_level := CASE WHEN v_hours >= v_critical THEN 3 WHEN v_hours >= v_alert THEN 2
                    WHEN v_hours >= v_warning AND v_hours > 0 THEN 1 ELSE 0 END;

    SELECT level INTO v_prev FROM public.missed_hours_alerts
    WHERE teacher_id = p_teacher AND semester_id = p_semester;
    v_prev := COALESCE(v_prev, 0);

    INSERT INTO public.missed_hours_alerts (teacher_id, semester_id, level, outstanding_hours, updated_at)
    VALUES (p_teacher, p_semester, v_level, v_hours, NOW())
    ON CONFLICT (teacher_id, semester_id)
    DO UPDATE SET level = EXCLUDED.level, outstanding_hours = EXCLUDED.outstanding_hours, updated_at = NOW();

    IF v_level <= v_prev THEN
        RETURN;
    END IF;

    v_type := (ARRAY['missed_hours_warning', 'missed_hours_alert', 'missed_hours_critical'])[v_level];
    v_title := (ARRAY['Missed hours: warning', 'Missed hours: alert', 'Missed hours: critical'])[v_level];
    v_name := public.user_display_name(p_teacher);

    PERFORM public.notify_user(p_teacher, v_type, v_title,
        format('You have %s teaching hour%s to make up in %s. Please arrange makeup classes with the Coordinator.',
               v_hours, CASE WHEN v_hours = 1 THEN '' ELSE 's' END, v_semester_name),
        '/teacher/makeup', p_semester, 'semester');
    IF v_level >= 2 THEN
        PERFORM public.notify_user(public.department_coordinator(v_dept), v_type, v_title,
            format('%s has %s teaching hours to make up in %s.', v_name, v_hours, v_semester_name),
            '/coordinator/hours', p_semester, 'semester');
    END IF;
    IF v_level = 3 THEN
        PERFORM public.notify_user(public.department_hod(v_dept), v_type, v_title,
            format('%s has %s teaching hours to make up in %s.', v_name, v_hours, v_semester_name),
            '/hod/teachers', p_semester, 'semester');
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_missed_hours_level(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- After each attendance change: tell the teacher about a missed class and
-- re-check their level
CREATE OR REPLACE FUNCTION public.after_class_attendance()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_slot UUID;
    v_teacher UUID;
    v_semester UUID;
BEGIN
    v_slot := CASE WHEN TG_OP = 'DELETE' THEN OLD.timetable_slot_id ELSE NEW.timetable_slot_id END;
    SELECT ca.teacher_id, sec.semester_id INTO v_teacher, v_semester
    FROM public.timetable_slots ts
    JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    JOIN public.sections sec ON sec.id = ts.section_id
    WHERE ts.id = v_slot;

    IF TG_OP <> 'DELETE' AND NEW.status = 'missed'
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'missed') THEN
        PERFORM public.notify_user(v_teacher, 'class_missed', 'Class marked as missed',
            public.slot_label(NEW.timetable_slot_id) || ' on ' || public.date_label(NEW.date)
                || ' was marked as missed. You can ask for a makeup class.',
            '/teacher/makeup', NEW.timetable_slot_id, 'timetable_slot');
    END IF;

    PERFORM public.refresh_missed_hours_level(v_teacher, v_semester);
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS after_class_attendance ON public.class_attendance;
CREATE TRIGGER after_class_attendance
    AFTER INSERT OR UPDATE OR DELETE ON public.class_attendance
    FOR EACH ROW EXECUTE FUNCTION public.after_class_attendance();

-- New thresholds: re-check every teacher of that semester
CREATE OR REPLACE FUNCTION public.after_missed_hours_config()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    t UUID;
BEGIN
    FOR t IN
        SELECT DISTINCT teacher_id FROM public.course_assignments WHERE semester_id = NEW.semester_id
    LOOP
        PERFORM public.refresh_missed_hours_level(t, NEW.semester_id);
    END LOOP;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS after_missed_hours_config ON public.missed_hours_config;
CREATE TRIGGER after_missed_hours_config
    AFTER INSERT OR UPDATE OF warning_threshold, alert_threshold, critical_threshold ON public.missed_hours_config
    FOR EACH ROW EXECUTE FUNCTION public.after_missed_hours_config();

DROP TRIGGER IF EXISTS update_missed_hours_config_updated_at ON public.missed_hours_config;
CREATE TRIGGER update_missed_hours_config_updated_at BEFORE UPDATE ON public.missed_hours_config
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'missed_hours_config_order') THEN
        ALTER TABLE public.missed_hours_config ADD CONSTRAINT missed_hours_config_order
            CHECK (warning_threshold >= 1 AND warning_threshold <= alert_threshold AND alert_threshold <= critical_threshold) NOT VALID;
    END IF;
END $$;

-- ============================================
-- MAKEUP REQUESTS (from teachers)
-- ============================================

ALTER TABLE public.makeup_requests
    ADD COLUMN IF NOT EXISTS timetable_slot_id UUID REFERENCES public.timetable_slots(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS coordinator_note TEXT,
    ADD COLUMN IF NOT EXISTS handled_by UUID REFERENCES public.users(id),
    ADD COLUMN IF NOT EXISTS handled_at TIMESTAMP WITH TIME ZONE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_makeup_requests_pending
    ON public.makeup_requests (timetable_slot_id, missed_date) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_makeup_requests_teacher ON public.makeup_requests(teacher_id);

DROP TRIGGER IF EXISTS update_makeup_requests_updated_at ON public.makeup_requests;
CREATE TRIGGER update_makeup_requests_updated_at BEFORE UPDATE ON public.makeup_requests
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP POLICY IF EXISTS "Admin only" ON public.makeup_requests;
DROP POLICY IF EXISTS "Admin manages makeup requests" ON public.makeup_requests;
CREATE POLICY "Admin manages makeup requests"
    ON public.makeup_requests FOR ALL TO authenticated
    USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');

DROP POLICY IF EXISTS "Read own or department makeup requests" ON public.makeup_requests;
CREATE POLICY "Read own or department makeup requests"
    ON public.makeup_requests FOR SELECT TO authenticated
    USING (
        teacher_id = auth.uid()
        OR (get_user_role() IN ('coordinator', 'hod') AND user_department(teacher_id) = get_user_department())
    );

-- A teacher asks for a makeup class for a class that was missed or cancelled.
-- p_preferred: [{date, start_slot}] the times that suit them (optional)
CREATE OR REPLACE FUNCTION public.request_makeup(
    p_slot UUID, p_missed_date DATE, p_preferred JSONB DEFAULT '[]'::JSONB, p_message TEXT DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_assignment UUID;
    v_id UUID;
    v_preferred JSONB := '[]'::JSONB;
    p JSONB;
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'teacher' THEN
        RAISE EXCEPTION 'Only teachers can ask for makeup classes';
    END IF;
    SELECT ts.course_assignment_id INTO v_assignment
    FROM public.timetable_slots ts
    JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    WHERE ts.id = p_slot AND ca.teacher_id = v_uid;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'You can only ask for makeup classes for your own classes';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.class_attendance
        WHERE timetable_slot_id = p_slot AND date = p_missed_date AND status IN ('missed', 'cancelled')) THEN
        RAISE EXCEPTION 'That class is not recorded as missed or cancelled on %', public.date_label(p_missed_date);
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.makeup_classes
        WHERE original_slot_id = p_slot AND missed_date = p_missed_date
          AND (teacher_response = 'accepted'
               OR (teacher_response = 'pending' AND (recommendation_expires_at IS NULL OR recommendation_expires_at > NOW())))) THEN
        RAISE EXCEPTION 'A makeup class for this class is already arranged or waiting for your answer';
    END IF;

    -- keep well-formed preferences only, with their weekday and slot
    FOR p IN SELECT * FROM jsonb_array_elements(COALESCE(p_preferred, '[]'::JSONB)) LOOP
        IF (p->>'date') IS NOT NULL AND (p->>'start_slot') ~ '^[1-9]$'
           AND public.weekday_name((p->>'date')::DATE) IS NOT NULL THEN
            v_preferred := v_preferred || jsonb_build_array(jsonb_build_object(
                'date', (p->>'date')::DATE,
                'day', public.weekday_name((p->>'date')::DATE),
                'slot_number', (p->>'start_slot')::INT));
        END IF;
    END LOOP;

    BEGIN
        INSERT INTO public.makeup_requests (teacher_id, course_assignment_id, timetable_slot_id, missed_date, preferred_slots, message)
        VALUES (v_uid, v_assignment, p_slot, p_missed_date, v_preferred, NULLIF(btrim(COALESCE(p_message, '')), ''))
        RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'You have already asked for a makeup class for this class';
    END;

    PERFORM public.notify_user(public.department_coordinator(public.get_user_department()),
        'makeup_requested', 'Makeup class requested',
        public.user_display_name(v_uid) || ' asked for a makeup class for ' || public.slot_label(p_slot)
            || ' (missed ' || public.date_label(p_missed_date) || ').'
            || COALESCE(' Message: ' || NULLIF(btrim(COALESCE(p_message, '')), ''), ''),
        '/coordinator/makeup', v_id, 'makeup_request');
    RETURN v_id;
END;
$$;

-- The teacher withdraws their request, or the Coordinator declines it
CREATE OR REPLACE FUNCTION public.close_makeup_request(p_id UUID, p_note TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_role TEXT := public.get_user_role();
    v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
    r public.makeup_requests%ROWTYPE;
BEGIN
    SELECT * INTO r FROM public.makeup_requests WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Request not found';
    END IF;
    IF r.status <> 'pending' THEN
        RAISE EXCEPTION 'This request has already been handled';
    END IF;

    IF v_role = 'teacher' AND r.teacher_id = auth.uid() THEN
        UPDATE public.makeup_requests SET status = 'cancelled', handled_at = NOW() WHERE id = p_id;
    ELSIF v_role = 'admin'
       OR (v_role = 'coordinator' AND public.user_department(r.teacher_id) = public.get_user_department()) THEN
        UPDATE public.makeup_requests SET
            status = 'cancelled', coordinator_note = v_note, handled_by = auth.uid(), handled_at = NOW()
        WHERE id = p_id;
        PERFORM public.notify_user(r.teacher_id, 'makeup_request_declined', 'Makeup request declined',
            'Your makeup request for ' || COALESCE(public.slot_label(r.timetable_slot_id), 'a class')
                || ' (missed ' || public.date_label(r.missed_date) || ') was declined.'
                || COALESCE(' Note: ' || v_note, ''),
            '/teacher/makeup', r.id, 'makeup_request');
    ELSE
        RAISE EXCEPTION 'You are not allowed to change this request';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.request_makeup(UUID, DATE, JSONB, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_makeup_request(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_makeup(UUID, DATE, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_makeup_request(UUID, TEXT) TO authenticated;

-- ============================================
-- MAKEUP CLASSES
-- ============================================
-- mode 'recommended': the Coordinator proposes a time the system found free;
--   the teacher accepts or declines before recommendation_expires_at.
-- mode 'manual': the Coordinator sets the time; it is scheduled at once.
-- outcome: 'held' once it has taken place (the missed class is then marked
--   'makeup' and stops counting as missed hours), or 'not_held'.

ALTER TABLE public.makeup_classes
    ADD COLUMN IF NOT EXISTS outcome VARCHAR(20) CHECK (outcome IN ('held', 'not_held')),
    ADD COLUMN IF NOT EXISTS outcome_marked_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS makeup_request_id UUID REFERENCES public.makeup_requests(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS note TEXT;

CREATE INDEX IF NOT EXISTS idx_makeup_classes_missed ON public.makeup_classes(original_slot_id, missed_date);

DROP POLICY IF EXISTS "Admin only" ON public.makeup_classes;
DROP POLICY IF EXISTS "Admin manages makeup classes" ON public.makeup_classes;
CREATE POLICY "Admin manages makeup classes"
    ON public.makeup_classes FOR ALL TO authenticated
    USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');

DROP POLICY IF EXISTS "Read own or department makeup classes" ON public.makeup_classes;
CREATE POLICY "Read own or department makeup classes"
    ON public.makeup_classes FOR SELECT TO authenticated
    USING (
        slot_teacher(original_slot_id) = auth.uid()
        OR (get_user_role() IN ('coordinator', 'hod') AND slot_department(original_slot_id) = get_user_department())
    );

DROP POLICY IF EXISTS "Coordinator manages makeup classes" ON public.makeup_classes;
CREATE POLICY "Coordinator manages makeup classes"
    ON public.makeup_classes FOR ALL TO authenticated
    USING (get_user_role() = 'coordinator' AND slot_department(original_slot_id) = get_user_department())
    WITH CHECK (get_user_role() = 'coordinator' AND slot_department(original_slot_id) = get_user_department());

-- Is a makeup class at this date and time free for the teacher, the students
-- and the room? Weekly classes of the semester and other live makeup
-- classes that date both count. Returns the first problem, or NULL.
CREATE OR REPLACE FUNCTION public.makeup_clash(
    p_slot UUID, p_date DATE, p_start INT, p_end INT, p_room UUID, p_exclude UUID DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_day TEXT := public.weekday_name(p_date);
    v_section UUID;
    v_group UUID;
    v_teacher UUID;
    v_semester UUID;
    m TEXT;
BEGIN
    IF v_day IS NULL THEN
        RETURN 'makeup classes run Monday to Friday';
    END IF;
    IF p_start IS NULL OR p_end IS NULL OR p_start < 1 OR p_end > 9 OR p_end < p_start THEN
        RETURN 'the class time is incomplete';
    END IF;
    IF v_day = 'friday' AND p_start <= 6 AND p_end >= 5 THEN
        RETURN 'Friday S5–S6 is the Jumma break';
    END IF;

    SELECT ts.section_id, ts.special_group_id, ca.teacher_id, sec.semester_id
      INTO v_section, v_group, v_teacher, v_semester
    FROM public.timetable_slots ts
    JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    JOIN public.sections sec ON sec.id = ts.section_id
    WHERE ts.id = p_slot;

    -- the weekly timetable at that time
    SELECT CASE
               WHEN ts.section_id = v_section AND (ts.special_group_id IS NULL OR v_group IS NULL OR ts.special_group_id = v_group)
                   THEN 'the section has ' || COALESCE(co.short_code, 'a class') || ' at that time'
               WHEN p_room IS NOT NULL AND ts.room_id = p_room
                   THEN 'room ' || COALESCE(r.room_number, '?') || ' is booked by ' || sec.name || ' at that time'
               ELSE 'the teacher teaches ' || sec.name || ' at that time'
           END
      INTO m
    FROM public.timetable_slots ts
    JOIN public.sections sec ON sec.id = ts.section_id
    LEFT JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    LEFT JOIN public.courses co ON co.id = ca.course_id
    LEFT JOIN public.rooms r ON r.id = ts.room_id
    WHERE sec.semester_id = v_semester AND ts.day = v_day
      AND ts.start_slot <= p_end AND ts.end_slot >= p_start
      AND ((ts.section_id = v_section AND (ts.special_group_id IS NULL OR v_group IS NULL OR ts.special_group_id = v_group))
           OR (p_room IS NOT NULL AND ts.room_id = p_room)
           OR ca.teacher_id = v_teacher)
    ORDER BY CASE WHEN ts.section_id = v_section THEN 1 WHEN ts.room_id = p_room THEN 2 ELSE 3 END
    LIMIT 1;
    IF m IS NOT NULL THEN
        RETURN m;
    END IF;

    -- other makeup classes that day
    SELECT CASE
               WHEN ts.section_id = v_section AND (ts.special_group_id IS NULL OR v_group IS NULL OR ts.special_group_id = v_group)
                   THEN 'the section has another makeup class at that time'
               WHEN p_room IS NOT NULL AND mc.room_id = p_room
                   THEN 'the room is taken by another makeup class at that time'
               ELSE 'the teacher has another makeup class at that time'
           END
      INTO m
    FROM public.makeup_classes mc
    JOIN public.timetable_slots ts ON ts.id = mc.original_slot_id
    JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    WHERE mc.new_slot_date = p_date
      AND mc.id IS DISTINCT FROM p_exclude
      AND mc.new_slot_start <= p_end AND mc.new_slot_end >= p_start
      AND mc.outcome IS DISTINCT FROM 'not_held'
      AND (mc.teacher_response = 'accepted'
           OR (mc.teacher_response = 'pending' AND (mc.recommendation_expires_at IS NULL OR mc.recommendation_expires_at > NOW())))
      AND ((ts.section_id = v_section AND (ts.special_group_id IS NULL OR v_group IS NULL OR ts.special_group_id = v_group))
           OR (p_room IS NOT NULL AND mc.room_id = p_room)
           OR ca.teacher_id = v_teacher)
    LIMIT 1;
    IF m IS NOT NULL THEN
        RETURN m;
    END IF;

    -- the teacher is on approved leave that day
    IF EXISTS (
        SELECT 1 FROM public.leave_requests
        WHERE teacher_id = v_teacher AND date = p_date AND status = 'approved') THEN
        RETURN 'the teacher is on leave that day';
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.makeup_clash(UUID, DATE, INT, INT, UUID, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_makeup_class()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    s RECORD;
    v_room_type TEXT;
    v_clash TEXT;
    v_role TEXT := public.get_user_role();
    v_accepting BOOLEAN;
BEGIN
    SELECT ts.day, ts.start_slot, ts.end_slot, co.course_type, ca.teacher_id, sem.start_date, sem.end_date INTO s
    FROM public.timetable_slots ts
    JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    JOIN public.courses co ON co.id = ca.course_id
    JOIN public.sections sec ON sec.id = ts.section_id
    JOIN public.semesters sem ON sem.id = sec.semester_id
    WHERE ts.id = NEW.original_slot_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Class not found';
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.arranged_by := COALESCE(NEW.arranged_by, auth.uid());
        IF NEW.mode = 'manual' THEN
            NEW.teacher_response := 'accepted';
            NEW.recommendation_expires_at := NULL;
        ELSE
            NEW.teacher_response := 'pending';
            NEW.recommendation_expires_at := LEAST(
                COALESCE(NEW.recommendation_expires_at, NOW() + INTERVAL '48 hours'),
                (NEW.new_slot_date::TIMESTAMP AT TIME ZONE 'Asia/Karachi'));
        END IF;
        NEW.outcome := NULL;
        IF NOT EXISTS (
            SELECT 1 FROM public.class_attendance
            WHERE timetable_slot_id = NEW.original_slot_id AND date = NEW.missed_date
              AND status IN ('missed', 'cancelled')) THEN
            RAISE EXCEPTION 'That class is not recorded as missed or cancelled on %', public.date_label(NEW.missed_date);
        END IF;
    ELSE
        -- only the teacher answers a proposal
        IF NEW.teacher_response IS DISTINCT FROM OLD.teacher_response
           AND v_role IS DISTINCT FROM 'admin' AND auth.uid() IS DISTINCT FROM s.teacher_id THEN
            RAISE EXCEPTION 'Only the teacher can accept or decline a proposed makeup class';
        END IF;
        IF NEW.outcome IS DISTINCT FROM OLD.outcome THEN
            IF NEW.outcome IS NOT NULL AND (NEW.teacher_response <> 'accepted' OR NEW.new_slot_date > public.app_today()) THEN
                RAISE EXCEPTION 'A makeup class can be marked once it is scheduled and its day has come';
            END IF;
            NEW.outcome_marked_at := CASE WHEN NEW.outcome IS NULL THEN NULL ELSE NOW() END;
        END IF;
    END IF;

    v_accepting := NEW.teacher_response = 'accepted' AND (TG_OP = 'INSERT' OR OLD.teacher_response IS DISTINCT FROM 'accepted');

    -- nothing about the time or place changed: no need to check it again
    IF TG_OP = 'UPDATE' AND NOT v_accepting
       AND NEW.new_slot_date IS NOT DISTINCT FROM OLD.new_slot_date
       AND NEW.new_slot_start IS NOT DISTINCT FROM OLD.new_slot_start
       AND NEW.new_slot_end IS NOT DISTINCT FROM OLD.new_slot_end
       AND NEW.room_id IS NOT DISTINCT FROM OLD.room_id
       AND NEW.original_slot_id IS NOT DISTINCT FROM OLD.original_slot_id THEN
        RETURN NEW;
    END IF;

    IF public.weekday_name(NEW.missed_date) IS DISTINCT FROM s.day THEN
        RAISE EXCEPTION 'This class runs on %, not on %', initcap(s.day), public.date_label(NEW.missed_date);
    END IF;
    NEW.new_slot_day := public.weekday_name(NEW.new_slot_date);
    IF NEW.new_slot_day IS NULL THEN
        RAISE EXCEPTION 'Makeup classes run Monday to Friday';
    END IF;
    IF NEW.new_slot_date < public.app_today() THEN
        RAISE EXCEPTION 'Choose a date from today onwards';
    END IF;
    IF NEW.new_slot_date > s.end_date THEN
        RAISE EXCEPTION 'That date is after the end of the semester';
    END IF;
    IF NEW.new_slot_end - NEW.new_slot_start <> s.end_slot - s.start_slot THEN
        RAISE EXCEPTION 'A makeup class must be as long as the class it replaces (% slots)', s.end_slot - s.start_slot + 1;
    END IF;
    IF NEW.room_id IS NULL THEN
        RAISE EXCEPTION 'Choose a room for the makeup class';
    END IF;
    IF s.course_type = 'lab' THEN
        SELECT type INTO v_room_type FROM public.rooms WHERE id = NEW.room_id;
        IF v_room_type IS DISTINCT FROM 'lab' THEN
            RAISE EXCEPTION 'A lab makeup class needs a lab room';
        END IF;
    END IF;
    IF v_accepting AND TG_OP = 'UPDATE' AND OLD.recommendation_expires_at IS NOT NULL AND OLD.recommendation_expires_at <= NOW() THEN
        RAISE EXCEPTION 'This proposal has expired. Ask the Coordinator for a new time';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.makeup_classes m
        WHERE m.original_slot_id = NEW.original_slot_id AND m.missed_date = NEW.missed_date
          AND m.id IS DISTINCT FROM NEW.id
          AND m.outcome IS DISTINCT FROM 'not_held'
          AND (m.teacher_response = 'accepted'
               OR (m.teacher_response = 'pending' AND (m.recommendation_expires_at IS NULL OR m.recommendation_expires_at > NOW())))) THEN
        RAISE EXCEPTION 'A makeup class for this missed class is already arranged or waiting for the teacher''s answer';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('unischeduler:makeup:' || NEW.new_slot_date::TEXT, 0));
    v_clash := public.makeup_clash(NEW.original_slot_id, NEW.new_slot_date, NEW.new_slot_start, NEW.new_slot_end, NEW.room_id, NEW.id);
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot schedule this makeup class: %', v_clash USING ERRCODE = '23P01';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_makeup_class ON public.makeup_classes;
CREATE TRIGGER validate_makeup_class
    BEFORE INSERT OR UPDATE ON public.makeup_classes
    FOR EACH ROW EXECUTE FUNCTION public.validate_makeup_class();

-- After a makeup class changes: notify, close the teacher's request it
-- answers, and keep the missed class's attendance in step with the outcome
CREATE OR REPLACE FUNCTION public.after_makeup_class()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_teacher UUID;
    v_coordinator UUID;
    v_what TEXT;
    v_when TEXT;
    v_room TEXT;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_teacher := public.slot_teacher(OLD.original_slot_id);
        IF v_teacher IS NOT NULL AND OLD.outcome IS NULL AND OLD.teacher_response IN ('pending', 'accepted')
           AND OLD.new_slot_date >= public.app_today() THEN
            PERFORM public.notify_user(v_teacher, 'makeup_cancelled', 'Makeup class cancelled',
                'The makeup class for ' || public.slot_label(OLD.original_slot_id) || ' on '
                    || public.date_label(OLD.new_slot_date) || ' ' || public.slot_time_label(OLD.new_slot_start, OLD.new_slot_end)
                    || ' was cancelled.',
                '/teacher/makeup', OLD.original_slot_id, 'timetable_slot');
        END IF;
        RETURN NULL;
    END IF;

    v_teacher := public.slot_teacher(NEW.original_slot_id);
    v_coordinator := COALESCE(NEW.arranged_by, public.department_coordinator(public.slot_department(NEW.original_slot_id)));
    v_what := public.slot_label(NEW.original_slot_id);
    v_when := public.date_label(NEW.new_slot_date) || ' ' || public.slot_time_label(NEW.new_slot_start, NEW.new_slot_end);
    SELECT room_number INTO v_room FROM public.rooms WHERE id = NEW.room_id;

    IF TG_OP = 'INSERT' THEN
        IF NEW.mode = 'recommended' THEN
            PERFORM public.notify_user(v_teacher, 'makeup_proposed', 'Makeup class proposed',
                'Proposed makeup for ' || v_what || ' (missed ' || public.date_label(NEW.missed_date) || '): '
                    || v_when || COALESCE(' in ' || v_room, '') || '. Please accept or decline by '
                    || to_char(NEW.recommendation_expires_at AT TIME ZONE 'Asia/Karachi', 'Dy DD Mon HH24:MI') || '.',
                '/teacher/makeup', NEW.id, 'makeup_class');
        ELSE
            PERFORM public.notify_user(v_teacher, 'makeup_scheduled', 'Makeup class scheduled',
                'Makeup class for ' || v_what || ': ' || v_when || COALESCE(' in ' || v_room, '')
                    || ' (replaces ' || public.date_label(NEW.missed_date) || ').',
                '/teacher/makeup', NEW.id, 'makeup_class');
        END IF;
    ELSIF NEW.teacher_response IS DISTINCT FROM OLD.teacher_response THEN
        IF NEW.teacher_response = 'accepted' THEN
            PERFORM public.notify_user(v_coordinator, 'makeup_accepted', 'Makeup class accepted',
                public.user_display_name(v_teacher) || ' accepted the makeup class for ' || v_what || ': ' || v_when
                    || COALESCE(' in ' || v_room, '') || '.',
                '/coordinator/makeup', NEW.id, 'makeup_class');
        ELSIF NEW.teacher_response = 'declined' THEN
            PERFORM public.notify_user(v_coordinator, 'makeup_declined', 'Makeup class declined',
                public.user_display_name(v_teacher) || ' declined the makeup class for ' || v_what || ' on ' || v_when
                    || COALESCE('. Reason: ' || NEW.teacher_decline_reason, '') || '. Please propose another time.',
                '/coordinator/makeup', NEW.id, 'makeup_class');
        END IF;
    END IF;

    IF NEW.teacher_response = 'accepted' AND NEW.makeup_request_id IS NOT NULL THEN
        UPDATE public.makeup_requests SET status = 'arranged', handled_by = NEW.arranged_by, handled_at = NOW()
        WHERE id = NEW.makeup_request_id AND status = 'pending';
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.outcome IS DISTINCT FROM OLD.outcome THEN
        IF NEW.outcome = 'held' THEN
            UPDATE public.class_attendance SET status = 'makeup',
                notes = 'Made up on ' || public.date_label(NEW.new_slot_date)
            WHERE timetable_slot_id = NEW.original_slot_id AND date = NEW.missed_date;
        ELSIF OLD.outcome = 'held' THEN
            UPDATE public.class_attendance SET
                status = CASE WHEN EXISTS (
                             SELECT 1 FROM public.leave_requests
                             WHERE timetable_slot_id = NEW.original_slot_id AND date = NEW.missed_date AND status = 'approved')
                         THEN 'cancelled' ELSE 'missed' END,
                notes = NULL
            WHERE timetable_slot_id = NEW.original_slot_id AND date = NEW.missed_date AND status = 'makeup';
        END IF;
    END IF;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS after_makeup_class ON public.makeup_classes;
CREATE TRIGGER after_makeup_class
    AFTER INSERT OR UPDATE OR DELETE ON public.makeup_classes
    FOR EACH ROW EXECUTE FUNCTION public.after_makeup_class();

-- The teacher accepts or declines a proposed makeup class
CREATE OR REPLACE FUNCTION public.respond_to_makeup(p_id UUID, p_accept BOOLEAN, p_reason TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    m public.makeup_classes%ROWTYPE;
BEGIN
    SELECT * INTO m FROM public.makeup_classes WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR public.slot_teacher(m.original_slot_id) IS DISTINCT FROM auth.uid()
       OR public.get_user_role() IS DISTINCT FROM 'teacher' THEN
        RAISE EXCEPTION 'Makeup class not found';
    END IF;
    IF m.teacher_response <> 'pending' THEN
        RAISE EXCEPTION 'You have already answered this proposal';
    END IF;
    IF m.recommendation_expires_at IS NOT NULL AND m.recommendation_expires_at <= NOW() THEN
        RAISE EXCEPTION 'This proposal has expired. Ask the Coordinator for a new time';
    END IF;
    IF NOT p_accept AND NULLIF(btrim(COALESCE(p_reason, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Please say why the time does not suit you';
    END IF;

    UPDATE public.makeup_classes SET
        teacher_response = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
        teacher_decline_reason = CASE WHEN p_accept THEN NULL ELSE btrim(p_reason) END
    WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_makeup(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_makeup(UUID, BOOLEAN, TEXT) TO authenticated;

-- ============================================
-- AVAILABILITY REFRESH REQUESTS
-- ============================================

ALTER TABLE public.availability_refresh_requests ADD COLUMN IF NOT EXISTS message TEXT;

DROP POLICY IF EXISTS "Admin only" ON public.availability_refresh_requests;
DROP POLICY IF EXISTS "Admin manages availability requests" ON public.availability_refresh_requests;
CREATE POLICY "Admin manages availability requests"
    ON public.availability_refresh_requests FOR ALL TO authenticated
    USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');

DROP POLICY IF EXISTS "Department reads availability requests" ON public.availability_refresh_requests;
CREATE POLICY "Department reads availability requests"
    ON public.availability_refresh_requests FOR SELECT TO authenticated
    USING (department_id = get_user_department());

DROP POLICY IF EXISTS "Coordinator asks for availability updates" ON public.availability_refresh_requests;
CREATE POLICY "Coordinator asks for availability updates"
    ON public.availability_refresh_requests FOR INSERT TO authenticated
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND department_id = get_user_department()
        AND requested_by = auth.uid()
        AND semester_department(semester_id) = department_id
        AND deadline > NOW()
    );

DROP POLICY IF EXISTS "Coordinator withdraws availability requests" ON public.availability_refresh_requests;
CREATE POLICY "Coordinator withdraws availability requests"
    ON public.availability_refresh_requests FOR DELETE TO authenticated
    USING (get_user_role() = 'coordinator' AND department_id = get_user_department());

CREATE OR REPLACE FUNCTION public.after_availability_refresh_request()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    t UUID;
    v_semester TEXT;
BEGIN
    SELECT name INTO v_semester FROM public.semesters WHERE id = NEW.semester_id;
    FOR t IN
        SELECT id FROM public.users
        WHERE department_id = NEW.department_id AND role = 'teacher' AND is_active
    LOOP
        PERFORM public.notify_user(t, 'availability_refresh_requested', 'Please update your availability',
            'The Coordinator asked you to review your availability for ' || COALESCE(v_semester, 'the semester')
                || ' by ' || to_char(NEW.deadline AT TIME ZONE 'Asia/Karachi', 'Dy DD Mon YYYY') || '.'
                || COALESCE(' ' || NULLIF(btrim(NEW.message), ''), ''),
            '/teacher/availability', NEW.id, 'availability_refresh_request');
    END LOOP;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS after_availability_refresh_request ON public.availability_refresh_requests;
CREATE TRIGGER after_availability_refresh_request
    AFTER INSERT ON public.availability_refresh_requests
    FOR EACH ROW EXECUTE FUNCTION public.after_availability_refresh_request();

-- ============================================
-- SYSTEM AUDIT LOG
-- ============================================
-- Account, settings, assignment, group, leave and makeup changes are
-- recorded in audit_log (readable by admins only). Timetable changes keep
-- their own trail in timetable_changes.

CREATE OR REPLACE FUNCTION public.write_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    INSERT INTO public.audit_log (user_id, action, entity_type, entity_id, old_values, new_values)
    VALUES (
        auth.uid(), lower(TG_OP), TG_TABLE_NAME,
        CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END,
        CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
        CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
    RETURN NULL;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_audit_log_created ON public.audit_log(created_at DESC);

DROP TRIGGER IF EXISTS audit_users ON public.users;
CREATE TRIGGER audit_users AFTER INSERT OR UPDATE OF is_active, role, department_id ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
DROP TRIGGER IF EXISTS audit_department_settings ON public.department_settings;
CREATE TRIGGER audit_department_settings AFTER INSERT OR UPDATE ON public.department_settings
    FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
DROP TRIGGER IF EXISTS audit_course_assignments ON public.course_assignments;
CREATE TRIGGER audit_course_assignments AFTER INSERT OR UPDATE OR DELETE ON public.course_assignments
    FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
DROP TRIGGER IF EXISTS audit_special_groups ON public.special_groups;
CREATE TRIGGER audit_special_groups AFTER INSERT OR UPDATE OR DELETE ON public.special_groups
    FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
DROP TRIGGER IF EXISTS audit_leave_requests ON public.leave_requests;
CREATE TRIGGER audit_leave_requests AFTER INSERT OR UPDATE OR DELETE ON public.leave_requests
    FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
DROP TRIGGER IF EXISTS audit_makeup_classes ON public.makeup_classes;
CREATE TRIGGER audit_makeup_classes AFTER INSERT OR UPDATE OR DELETE ON public.makeup_classes
    FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
DROP TRIGGER IF EXISTS audit_missed_hours_config ON public.missed_hours_config;
CREATE TRIGGER audit_missed_hours_config AFTER INSERT OR UPDATE ON public.missed_hours_config
    FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
DROP TRIGGER IF EXISTS audit_availability_refresh_requests ON public.availability_refresh_requests;
CREATE TRIGGER audit_availability_refresh_requests AFTER INSERT OR DELETE ON public.availability_refresh_requests
    FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
