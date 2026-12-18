-- ============================================
-- HOD approval workflow for timetable changes
-- ============================================
-- When a department's coordinator_autonomy is OFF (the default), the
-- Coordinator cannot write timetable slots directly. Each create, update,
-- delete or "clear all" is saved as a 'pending' row in timetable_changes,
-- and the HOD approves it (the change is applied) or rejects it (it is
-- discarded) through review_timetable_change(). The Coordinator is told the
-- outcome by an in-app notification.
--
-- Publishing and unpublishing stay with the Coordinator, but a timetable
-- cannot be published while it has changes waiting for review, and the HOD
-- cannot apply changes to a timetable that is published.
--
-- Apply after 20261007000003_rls.sql.
-- ============================================

-- ============================================
-- HELPERS
-- ============================================

-- Is the department's Coordinator allowed to edit timetables directly?
-- A department without a settings row has autonomy OFF.
CREATE OR REPLACE FUNCTION public.department_autonomy(p_department UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT COALESCE(
        (SELECT coordinator_autonomy FROM public.department_settings WHERE department_id = p_department),
        false);
$$;

-- First clash a class would cause, or NULL if there is none. Checks the
-- Jumma break, and section, room and teacher overlaps against the other
-- classes of the same semester. Used when the HOD approves a change.
CREATE OR REPLACE FUNCTION public.timetable_clash(
    p_section UUID, p_assignment UUID, p_room UUID,
    p_day TEXT, p_start INT, p_end INT, p_exclude UUID DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_semester UUID;
    v_teacher UUID;
    m TEXT;
BEGIN
    IF p_day IS NULL OR p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN
        RETURN 'the class time is incomplete';
    END IF;
    IF p_day = 'friday' AND p_start <= 6 AND p_end >= 5 THEN
        RETURN 'Friday S5–S6 is the Jumma break';
    END IF;

    SELECT semester_id INTO v_semester FROM public.sections WHERE id = p_section;
    SELECT teacher_id INTO v_teacher FROM public.course_assignments WHERE id = p_assignment;

    -- Overlapping classes in the same semester, other than the one being
    -- changed; a section clash is reported first, then room, then teacher.
    SELECT CASE
               WHEN ts.section_id = p_section
                   THEN 'the section already has ' || COALESCE(co.short_code, 'a class') || ' at that time'
               WHEN ts.room_id = p_room
                   THEN 'room ' || COALESCE(r.room_number, '?') || ' is already booked by ' || sec.name
               ELSE 'the teacher is already teaching ' || sec.name || ' at that time'
           END
      INTO m
    FROM public.timetable_slots ts
    JOIN public.sections sec ON sec.id = ts.section_id
    LEFT JOIN public.course_assignments ca ON ca.id = ts.course_assignment_id
    LEFT JOIN public.courses co ON co.id = ca.course_id
    LEFT JOIN public.rooms r ON r.id = ts.room_id
    WHERE sec.semester_id IS NOT DISTINCT FROM v_semester
      AND ts.day = p_day
      AND ts.start_slot <= p_end AND ts.end_slot >= p_start
      AND ts.id IS DISTINCT FROM p_exclude
      AND (ts.section_id = p_section
           OR (p_room IS NOT NULL AND ts.room_id = p_room)
           OR (v_teacher IS NOT NULL AND ca.teacher_id = v_teacher))
    ORDER BY CASE WHEN ts.section_id = p_section THEN 1 WHEN ts.room_id = p_room THEN 2 ELSE 3 END
    LIMIT 1;

    RETURN m;
END;
$$;

REVOKE ALL ON FUNCTION public.timetable_clash(UUID, UUID, UUID, TEXT, INT, INT, UUID) FROM PUBLIC, anon, authenticated;

-- ============================================
-- GUARD: no direct Coordinator edits while autonomy is off
-- ============================================
-- Publishing or unpublishing (a change to is_published only) is always
-- allowed, except publishing while changes are waiting for the HOD.

CREATE OR REPLACE FUNCTION public.guard_timetable_slot_write()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_section UUID;
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'coordinator' THEN
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;

    v_section := CASE WHEN TG_OP = 'DELETE' THEN OLD.section_id ELSE NEW.section_id END;

    IF TG_OP = 'UPDATE'
       AND (to_jsonb(NEW) - 'is_published' - 'updated_at') = (to_jsonb(OLD) - 'is_published' - 'updated_at') THEN
        IF NEW.is_published AND NOT COALESCE(OLD.is_published, false) AND EXISTS (
               SELECT 1 FROM public.timetable_changes
               WHERE section_id = v_section AND status = 'pending') THEN
            RAISE EXCEPTION 'This timetable has changes waiting for HOD approval. Publish it after they are reviewed'
                USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    IF NOT public.department_autonomy(public.section_department(v_section)) THEN
        RAISE EXCEPTION 'Coordinator autonomy is off: timetable changes need HOD approval'
            USING ERRCODE = '42501';
    END IF;

    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS guard_timetable_slot_write ON public.timetable_slots;
CREATE TRIGGER guard_timetable_slot_write
    BEFORE INSERT OR UPDATE OR DELETE ON public.timetable_slots
    FOR EACH ROW EXECUTE FUNCTION public.guard_timetable_slot_write();

-- ============================================
-- TIMETABLE CHANGES: who may write what
-- ============================================

-- At most one pending change per class, and one pending "clear all" per section
CREATE UNIQUE INDEX IF NOT EXISTS uq_timetable_changes_pending_slot
    ON public.timetable_changes (timetable_slot_id)
    WHERE status = 'pending' AND timetable_slot_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_timetable_changes_pending_clear
    ON public.timetable_changes (section_id)
    WHERE status = 'pending' AND change_type = 'bulk_delete';

-- The Coordinator either requests a change ('pending'), or logs one already
-- made ('approved'), which is only possible with autonomy on or for
-- publish/unpublish. Review fields are set only by review_timetable_change().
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
             AND (change_type IN ('create', 'bulk_delete')
                  OR (change_type IN ('update', 'delete') AND EXISTS (
                        SELECT 1 FROM public.timetable_slots ts
                        WHERE ts.id = timetable_changes.timetable_slot_id
                          AND ts.section_id = timetable_changes.section_id))))
            OR (status = 'approved'
                AND (change_type IN ('publish', 'unpublish')
                     OR department_autonomy(section_department(section_id))))
        )
    );

-- The Coordinator may withdraw their own request before it is reviewed
DROP POLICY IF EXISTS "Coordinator withdraws own pending change" ON public.timetable_changes;
CREATE POLICY "Coordinator withdraws own pending change"
    ON public.timetable_changes FOR DELETE TO authenticated
    USING (get_user_role() = 'coordinator' AND changed_by = auth.uid() AND status = 'pending');

-- Reviews go through review_timetable_change(), which also applies the change
DROP POLICY IF EXISTS "HOD reviews timetable changes" ON public.timetable_changes;

-- ============================================
-- REVIEW A PENDING CHANGE
-- ============================================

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
            ELSE 'clear the timetable'
        END;

        INSERT INTO public.notifications (recipient_id, type, title, body, link, reference_id, reference_type)
        VALUES (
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

COMMENT ON FUNCTION public.review_timetable_change(UUID, BOOLEAN, TEXT) IS
    'HOD approves (applies) or rejects (discards) a pending timetable change and notifies the Coordinator';
