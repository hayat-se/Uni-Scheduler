-- ============================================
-- Special and prerequisite groups, auto-generated timetables, and
-- server-side clash checks
-- ============================================
-- 1. Groups: a special group (an elective, a lab group) or a prerequisite
--    group is a part of one section. A course can be assigned to the whole
--    section or to one of its groups, and two different groups of a section
--    may have classes at the same time.
-- 2. Every timetable write is checked for clashes in the database too, with
--    a per-semester lock, so two people cannot book the same teacher or room
--    at the same moment.
-- 3. An auto-generated timetable replaces a section's classes in one step:
--    directly with autonomy on (replace_section_timetable), or as one
--    'auto_generate' request the HOD approves with autonomy off.
-- 4. notify_user(), used by the notification triggers in later migrations.
--
-- Apply after 20261217000001_hod_approval.sql.
-- ============================================

-- ============================================
-- NOTIFICATIONS HELPER
-- ============================================
-- Sends one in-app notification. SECURITY DEFINER so triggers and functions
-- can notify anyone in the department whatever the caller's own rights.

CREATE OR REPLACE FUNCTION public.notify_user(
    p_recipient UUID, p_type TEXT, p_title TEXT, p_body TEXT,
    p_link TEXT DEFAULT NULL, p_ref UUID DEFAULT NULL, p_ref_type TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    IF p_recipient IS NULL THEN
        RETURN;
    END IF;
    INSERT INTO public.notifications (recipient_id, type, title, body, link, reference_id, reference_type)
    VALUES (p_recipient, p_type, left(p_title, 255), p_body, p_link, p_ref, p_ref_type);
END;
$$;

REVOKE ALL ON FUNCTION public.notify_user(UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- The department's active HOD and Coordinator
CREATE OR REPLACE FUNCTION public.department_hod(p_department UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT id FROM public.users
    WHERE department_id = p_department AND role = 'hod' AND is_active
    ORDER BY created_at LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.department_coordinator(p_department UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT id FROM public.users
    WHERE department_id = p_department AND role = 'coordinator' AND is_active
    ORDER BY created_at LIMIT 1;
$$;

-- "Mr. Usman Tariq"
CREATE OR REPLACE FUNCTION public.user_display_name(p_user UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT btrim(COALESCE(title_prefix || ' ', '') || full_name) FROM public.users WHERE id = p_user;
$$;

-- 'monday' … 'friday' for a date, NULL at the weekend
CREATE OR REPLACE FUNCTION public.weekday_name(p_date DATE)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
    SELECT (ARRAY['monday', 'tuesday', 'wednesday', 'thursday', 'friday'])[extract(isodow FROM p_date)::INT];
$$;

-- "10:30–12:25" for slots 3 to 4
CREATE OR REPLACE FUNCTION public.slot_time_label(p_start INT, p_end INT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
    SELECT (ARRAY['8:30', '9:30', '10:30', '11:30', '12:30', '1:30', '2:30', '3:30', '4:30'])[p_start]
        || '–' ||
        (ARRAY['9:25', '10:25', '11:25', '12:25', '1:25', '2:25', '3:25', '4:25', '5:25'])[p_end];
$$;

-- ============================================
-- SPECIAL AND PREREQUISITE GROUPS
-- ============================================

ALTER TABLE public.special_groups
    ADD COLUMN IF NOT EXISTS section_id UUID REFERENCES public.sections(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_special_groups_section ON public.special_groups(section_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_special_groups_section_name
    ON public.special_groups (section_id, lower(name)) WHERE section_id IS NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'special_groups_id_section_key') THEN
        ALTER TABLE public.special_groups ADD CONSTRAINT special_groups_id_section_key UNIQUE (id, section_id);
    END IF;
END $$;

-- A group takes its semester and department from its section
CREATE OR REPLACE FUNCTION public.sync_special_group()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    IF NEW.section_id IS NOT NULL THEN
        SELECT semester_id, department_id INTO NEW.semester_id, NEW.department_id
        FROM public.sections WHERE id = NEW.section_id;
    END IF;
    NEW.name := btrim(NEW.name);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_special_group ON public.special_groups;
CREATE TRIGGER sync_special_group
    BEFORE INSERT OR UPDATE ON public.special_groups
    FOR EACH ROW EXECUTE FUNCTION public.sync_special_group();

DROP TRIGGER IF EXISTS update_special_groups_updated_at ON public.special_groups;
CREATE TRIGGER update_special_groups_updated_at BEFORE UPDATE ON public.special_groups
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Assignments and classes always name their section; a group class also
-- names its group, which must belong to that section. This replaces the
-- original "a section or a group, never both" rule.
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT c.conname, c.conrelid::regclass AS tbl
        FROM pg_constraint c
        WHERE c.contype = 'c'
          AND c.conrelid IN ('public.course_assignments'::regclass, 'public.timetable_slots'::regclass)
          AND pg_get_constraintdef(c.oid) LIKE '%special_group_id IS NULL%'
    LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
    END LOOP;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_assignments_section_required') THEN
        ALTER TABLE public.course_assignments
            ADD CONSTRAINT course_assignments_section_required CHECK (section_id IS NOT NULL) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'timetable_slots_section_required') THEN
        ALTER TABLE public.timetable_slots
            ADD CONSTRAINT timetable_slots_section_required CHECK (section_id IS NOT NULL) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_assignments_group_section_fkey') THEN
        ALTER TABLE public.course_assignments
            ADD CONSTRAINT course_assignments_group_section_fkey
            FOREIGN KEY (special_group_id, section_id) REFERENCES public.special_groups (id, section_id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'timetable_slots_group_section_fkey') THEN
        ALTER TABLE public.timetable_slots
            ADD CONSTRAINT timetable_slots_group_section_fkey
            FOREIGN KEY (special_group_id, section_id) REFERENCES public.special_groups (id, section_id) ON DELETE CASCADE;
    END IF;
END $$;

-- ============================================
-- CLASH CHECK (group-aware)
-- ============================================
-- Same signature as in 20261217000001_hod_approval.sql. Two classes of one
-- section clash unless both are for groups and the groups differ.

CREATE OR REPLACE FUNCTION public.timetable_clash(
    p_section UUID, p_assignment UUID, p_room UUID,
    p_day TEXT, p_start INT, p_end INT, p_exclude UUID DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_semester UUID;
    v_teacher UUID;
    v_group UUID;
    m TEXT;
BEGIN
    IF p_day IS NULL OR p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN
        RETURN 'the class time is incomplete';
    END IF;
    IF p_day = 'friday' AND p_start <= 6 AND p_end >= 5 THEN
        RETURN 'Friday S5–S6 is the Jumma break';
    END IF;

    SELECT semester_id INTO v_semester FROM public.sections WHERE id = p_section;
    SELECT teacher_id, special_group_id INTO v_teacher, v_group
    FROM public.course_assignments WHERE id = p_assignment;

    -- Overlapping classes in the same semester, other than the one being
    -- changed; a section clash is reported first, then room, then teacher.
    WITH overlapping AS (
        SELECT ts.*, sec.name AS section_name,
               (ts.section_id = p_section
                AND (ts.special_group_id IS NULL OR v_group IS NULL OR ts.special_group_id = v_group)) AS same_students
        FROM public.timetable_slots ts
        JOIN public.sections sec ON sec.id = ts.section_id
        WHERE sec.semester_id IS NOT DISTINCT FROM v_semester
          AND ts.day = p_day
          AND ts.start_slot <= p_end AND ts.end_slot >= p_start
          AND ts.id IS DISTINCT FROM p_exclude
    )
    SELECT CASE
               WHEN o.same_students
                   THEN 'the section already has ' || COALESCE(co.short_code, 'a class')
                        || COALESCE(' (' || g.name || ')', '') || ' at that time'
               WHEN p_room IS NOT NULL AND o.room_id = p_room
                   THEN 'room ' || COALESCE(r.room_number, '?') || ' is already booked by ' || o.section_name
               ELSE 'the teacher is already teaching ' || o.section_name || ' at that time'
           END
      INTO m
    FROM overlapping o
    LEFT JOIN public.course_assignments ca ON ca.id = o.course_assignment_id
    LEFT JOIN public.courses co ON co.id = ca.course_id
    LEFT JOIN public.rooms r ON r.id = o.room_id
    LEFT JOIN public.special_groups g ON g.id = o.special_group_id
    WHERE o.same_students
       OR (p_room IS NOT NULL AND o.room_id = p_room)
       OR (v_teacher IS NOT NULL AND ca.teacher_id = v_teacher)
    ORDER BY CASE WHEN o.same_students THEN 1 WHEN p_room IS NOT NULL AND o.room_id = p_room THEN 2 ELSE 3 END
    LIMIT 1;

    RETURN m;
END;
$$;

REVOKE ALL ON FUNCTION public.timetable_clash(UUID, UUID, UUID, TEXT, INT, INT, UUID) FROM PUBLIC, anon, authenticated;

-- ============================================
-- EVERY TIMETABLE WRITE IS CHECKED
-- ============================================
-- Runs after guard_timetable_slot_write (triggers fire in name order). A
-- class takes its semester from its section and its group from its course
-- assignment. Publishing, unpublishing and other changes that cannot cause
-- a clash are not checked, so existing data never blocks them.

-- Classes created before this migration did not record their semester
UPDATE public.timetable_slots ts SET semester_id = s.semester_id
FROM public.sections s
WHERE s.id = ts.section_id AND ts.semester_id IS DISTINCT FROM s.semester_id;

CREATE OR REPLACE FUNCTION public.validate_timetable_slot()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_section UUID;
    v_group UUID;
    v_semester UUID;
    v_clash TEXT;
BEGIN
    IF TG_OP = 'UPDATE' AND NOT (
           NEW.day IS DISTINCT FROM OLD.day
        OR NEW.start_slot IS DISTINCT FROM OLD.start_slot
        OR NEW.end_slot IS DISTINCT FROM OLD.end_slot
        OR NEW.course_assignment_id IS DISTINCT FROM OLD.course_assignment_id
        OR NEW.section_id IS DISTINCT FROM OLD.section_id
        OR NEW.special_group_id IS DISTINCT FROM OLD.special_group_id
        OR (NEW.room_id IS DISTINCT FROM OLD.room_id AND NEW.room_id IS NOT NULL)) THEN
        RETURN NEW;
    END IF;

    SELECT section_id, special_group_id INTO v_section, v_group
    FROM public.course_assignments WHERE id = NEW.course_assignment_id;
    IF FOUND THEN
        IF v_section IS DISTINCT FROM NEW.section_id THEN
            RAISE EXCEPTION 'This course is assigned to a different section' USING ERRCODE = '23514';
        END IF;
        NEW.special_group_id := v_group;
    END IF;

    SELECT semester_id INTO v_semester FROM public.sections WHERE id = NEW.section_id;
    NEW.semester_id := v_semester;

    -- One writer per semester at a time, so the check below sees every
    -- committed class
    PERFORM pg_advisory_xact_lock(hashtextextended('unischeduler:timetable:' || COALESCE(v_semester::TEXT, '-'), 0));

    v_clash := public.timetable_clash(NEW.section_id, NEW.course_assignment_id, NEW.room_id,
                                      NEW.day, NEW.start_slot, NEW.end_slot, NEW.id);
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot save this class: %', v_clash USING ERRCODE = '23P01';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_timetable_slot ON public.timetable_slots;
CREATE TRIGGER validate_timetable_slot
    BEFORE INSERT OR UPDATE ON public.timetable_slots
    FOR EACH ROW EXECUTE FUNCTION public.validate_timetable_slot();

-- ============================================
-- AUTO-GENERATED TIMETABLES
-- ============================================

CREATE UNIQUE INDEX IF NOT EXISTS uq_timetable_changes_pending_generate
    ON public.timetable_changes (section_id)
    WHERE status = 'pending' AND change_type = 'auto_generate';

-- Same rule as before, plus pending 'auto_generate' requests
DROP POLICY IF EXISTS "Coordinator logs timetable changes" ON public.timetable_changes;
CREATE POLICY "Coordinator logs timetable changes"
    ON public.timetable_changes FOR INSERT TO authenticated
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND changed_by = auth.uid()
        AND section_department(section_id) = get_user_department()
        AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL
        AND (
            (status = 'pending'
             AND (change_type IN ('create', 'bulk_delete', 'auto_generate')
                  OR (change_type IN ('update', 'delete') AND EXISTS (
                        SELECT 1 FROM public.timetable_slots ts
                        WHERE ts.id = timetable_changes.timetable_slot_id
                          AND ts.section_id = timetable_changes.section_id))))
            OR (status = 'approved'
                AND (change_type IN ('publish', 'unpublish')
                     OR department_autonomy(section_department(section_id))))
        )
    );

-- Replace a section's classes with a generated set, in one transaction.
-- Runs with the caller's rights, so RLS and the autonomy guard still apply.
-- p_slots: [{course_assignment_id, room_id, day, start_slot, end_slot, slot_type}]
CREATE OR REPLACE FUNCTION public.replace_section_timetable(
    p_section UUID, p_slots JSONB, p_meta JSONB DEFAULT '{}'::JSONB)
RETURNS INT
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
    v_old INT;
    v_new INT := 0;
    v_slot JSONB;
BEGIN
    IF p_slots IS NULL OR jsonb_typeof(p_slots) <> 'array' OR jsonb_array_length(p_slots) = 0 THEN
        RAISE EXCEPTION 'The generated timetable is empty';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.sections WHERE id = p_section) THEN
        RAISE EXCEPTION 'Section not found';
    END IF;
    IF EXISTS (SELECT 1 FROM public.timetable_slots WHERE section_id = p_section AND is_published) THEN
        RAISE EXCEPTION 'This timetable is published. Unpublish it before replacing it';
    END IF;
    IF EXISTS (SELECT 1 FROM public.timetable_changes WHERE section_id = p_section AND status = 'pending') THEN
        RAISE EXCEPTION 'Requests for this timetable are waiting for HOD approval';
    END IF;

    SELECT count(*) INTO v_old FROM public.timetable_slots WHERE section_id = p_section;
    DELETE FROM public.timetable_slots WHERE section_id = p_section;

    FOR v_slot IN SELECT * FROM jsonb_array_elements(p_slots) LOOP
        INSERT INTO public.timetable_slots (
            section_id, course_assignment_id, room_id, day, start_slot, end_slot, slot_type, is_published, created_by)
        VALUES (
            p_section, (v_slot->>'course_assignment_id')::UUID, (v_slot->>'room_id')::UUID,
            v_slot->>'day', (v_slot->>'start_slot')::INT, (v_slot->>'end_slot')::INT,
            v_slot->>'slot_type', false, auth.uid());
        v_new := v_new + 1;
    END LOOP;

    INSERT INTO public.timetable_changes (section_id, change_type, old_values, new_values, changed_by, status)
    VALUES (p_section, 'auto_generate',
            jsonb_build_object('slot_count', v_old),
            jsonb_build_object('slot_count', v_new) || jsonb_build_object('generator', COALESCE(p_meta, '{}'::JSONB)),
            auth.uid(), 'approved');

    RETURN v_new;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_section_timetable(UUID, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_section_timetable(UUID, JSONB, JSONB) TO authenticated;

-- ============================================
-- REVIEW A PENDING CHANGE (adds 'auto_generate')
-- ============================================
-- As in 20261217000001_hod_approval.sql, plus: approving an 'auto_generate'
-- request replaces the section's classes with the generated ones and closes
-- the section's other pending requests.

CREATE OR REPLACE FUNCTION public.review_timetable_change(
    p_change UUID, p_approve BOOLEAN, p_note TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_role TEXT := public.get_user_role();
    v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
    c public.timetable_changes%ROWTYPE;
    v JSONB;
    v_slot UUID;
    v_clash TEXT;
    v_section TEXT;
    v_course TEXT;
    v_what TEXT;
    v_semester UUID;
BEGIN
    SELECT * INTO c FROM public.timetable_changes WHERE id = p_change FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Change not found';
    END IF;

    IF NOT COALESCE(
           v_role = 'admin'
        OR (v_role = 'hod' AND public.section_department(c.section_id) = public.get_user_department()),
        false) THEN
        RAISE EXCEPTION 'You are not allowed to review this change';
    END IF;

    IF c.status <> 'pending' THEN
        RAISE EXCEPTION 'This change has already been reviewed';
    END IF;

    v_slot := c.timetable_slot_id;

    IF p_approve THEN
        IF EXISTS (SELECT 1 FROM public.timetable_slots WHERE section_id = c.section_id AND is_published) THEN
            RAISE EXCEPTION 'This timetable is published. The Coordinator must unpublish it before changes can be applied';
        END IF;

        IF c.change_type IN ('create', 'update') THEN
            v := c.new_values;
            IF c.change_type = 'update'
               AND NOT EXISTS (SELECT 1 FROM public.timetable_slots WHERE id = c.timetable_slot_id) THEN
                RAISE EXCEPTION 'This class no longer exists';
            END IF;

            v_clash := public.timetable_clash(
                c.section_id, (v->>'course_assignment_id')::UUID, (v->>'room_id')::UUID,
                v->>'day', (v->>'start_slot')::INT, (v->>'end_slot')::INT, c.timetable_slot_id);
            IF v_clash IS NOT NULL THEN
                RAISE EXCEPTION 'Cannot approve: %', v_clash;
            END IF;

            IF c.change_type = 'create' THEN
                INSERT INTO public.timetable_slots (
                    semester_id, section_id, course_assignment_id, room_id,
                    day, start_slot, end_slot, slot_type, is_published, created_by)
                SELECT s.semester_id, c.section_id, (v->>'course_assignment_id')::UUID, (v->>'room_id')::UUID,
                       v->>'day', (v->>'start_slot')::INT, (v->>'end_slot')::INT, v->>'slot_type', false, c.changed_by
                FROM public.sections s WHERE s.id = c.section_id
                RETURNING id INTO v_slot;
            ELSE
                UPDATE public.timetable_slots SET
                    course_assignment_id = (v->>'course_assignment_id')::UUID,
                    room_id = (v->>'room_id')::UUID,
                    day = v->>'day',
                    start_slot = (v->>'start_slot')::INT,
                    end_slot = (v->>'end_slot')::INT,
                    slot_type = COALESCE(v->>'slot_type', slot_type),
                    updated_at = NOW()
                WHERE id = c.timetable_slot_id;
            END IF;

        ELSIF c.change_type = 'delete' THEN
            DELETE FROM public.timetable_slots WHERE id = c.timetable_slot_id;
            v_slot := NULL;

        ELSIF c.change_type = 'bulk_delete' THEN
            -- Requests about classes that are about to disappear are void
            UPDATE public.timetable_changes SET
                status = 'rejected', reviewed_by = auth.uid(), reviewed_at = NOW(),
                review_note = 'Closed automatically: the timetable was cleared'
            WHERE section_id = c.section_id AND status = 'pending'
              AND change_type IN ('update', 'delete') AND id <> c.id;
            DELETE FROM public.timetable_slots WHERE section_id = c.section_id;

        ELSIF c.change_type = 'auto_generate' THEN
            IF jsonb_typeof(c.new_values->'slots') IS DISTINCT FROM 'array'
               OR jsonb_array_length(c.new_values->'slots') = 0 THEN
                RAISE EXCEPTION 'This request has no classes';
            END IF;
            UPDATE public.timetable_changes SET
                status = 'rejected', reviewed_by = auth.uid(), reviewed_at = NOW(),
                review_note = 'Closed automatically: the timetable was replaced by a generated one'
            WHERE section_id = c.section_id AND status = 'pending' AND id <> c.id;
            DELETE FROM public.timetable_slots WHERE section_id = c.section_id;
            SELECT semester_id INTO v_semester FROM public.sections WHERE id = c.section_id;

            FOR v IN SELECT * FROM jsonb_array_elements(c.new_values->'slots') LOOP
                v_clash := public.timetable_clash(
                    c.section_id, (v->>'course_assignment_id')::UUID, (v->>'room_id')::UUID,
                    v->>'day', (v->>'start_slot')::INT, (v->>'end_slot')::INT, NULL);
                IF v_clash IS NOT NULL THEN
                    RAISE EXCEPTION 'Cannot approve: % (% %)', v_clash, v->>'day', public.slot_time_label((v->>'start_slot')::INT, (v->>'end_slot')::INT);
                END IF;
                INSERT INTO public.timetable_slots (
                    semester_id, section_id, course_assignment_id, room_id,
                    day, start_slot, end_slot, slot_type, is_published, created_by)
                VALUES (v_semester, c.section_id, (v->>'course_assignment_id')::UUID, (v->>'room_id')::UUID,
                        v->>'day', (v->>'start_slot')::INT, (v->>'end_slot')::INT, v->>'slot_type', false, c.changed_by);
            END LOOP;
            v_slot := NULL;

        ELSE
            RAISE EXCEPTION 'This kind of change cannot be reviewed';
        END IF;
    END IF;

    UPDATE public.timetable_changes SET
        status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
        reviewed_by = auth.uid(),
        review_note = v_note,
        reviewed_at = NOW(),
        timetable_slot_id = v_slot
    WHERE id = c.id;

    -- Tell the Coordinator who asked
    IF c.changed_by IS NOT NULL THEN
        SELECT name INTO v_section FROM public.sections WHERE id = c.section_id;
        SELECT co.short_code INTO v_course
        FROM public.course_assignments ca JOIN public.courses co ON co.id = ca.course_id
        WHERE ca.id = COALESCE(c.new_values->>'course_assignment_id', c.old_values->>'course_assignment_id')::UUID;

        v_what := CASE c.change_type
            WHEN 'create' THEN 'add ' || COALESCE(v_course, 'a class')
            WHEN 'update' THEN 'change ' || COALESCE(v_course, 'a class')
            WHEN 'delete' THEN 'remove ' || COALESCE(v_course, 'a class')
            WHEN 'auto_generate' THEN 'replace the timetable with a generated one'
            ELSE 'clear the timetable'
        END;

        PERFORM public.notify_user(
            c.changed_by,
            'timetable_change_reviewed',
            CASE WHEN p_approve THEN 'Timetable change approved' ELSE 'Timetable change rejected' END,
            COALESCE(v_section, 'Section') || ': request to ' || v_what
                || CASE WHEN p_approve THEN ' was approved.' ELSE ' was rejected.' END
                || COALESCE(' Note: ' || v_note, ''),
            '/coordinator/timetable',
            c.section_id,
            'section');
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.review_timetable_change(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_timetable_change(UUID, BOOLEAN, TEXT) TO authenticated;

-- ============================================
-- INDEXES for the lookups the app makes most
-- ============================================

CREATE INDEX IF NOT EXISTS idx_course_assignments_section ON public.course_assignments(section_id);
CREATE INDEX IF NOT EXISTS idx_timetable_slots_assignment ON public.timetable_slots(course_assignment_id);
CREATE INDEX IF NOT EXISTS idx_timetable_slots_room_day ON public.timetable_slots(room_id, day);
CREATE INDEX IF NOT EXISTS idx_timetable_changes_slot ON public.timetable_changes(timetable_slot_id);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created ON public.notifications(recipient_id, created_at DESC);
