-- ============================================
-- UniScheduler row-level security
-- ============================================
-- Who can do what, enforced by the database for every request.
--
--   admin        everything
--   hod          own department: read all, assign courses, department settings,
--                approve coordinators, review timetable changes
--   coordinator  own department: manage semesters, sections, courses, rooms and
--                the timetable; approve teachers
--   teacher      own department: read published timetables and reference data;
--                manage their own availability
--
-- A user who is signed out or not yet approved has no role (get_user_role()
-- is NULL) and can only read their own profile row and the list of active
-- departments (needed by the registration form).
--
-- Column-level rules on users are in guard_user_update()
-- (20261007000002_functions.sql).
-- ============================================

ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE special_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetable_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE missed_hours_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE makeup_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE makeup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE department_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_refresh_requests ENABLE ROW LEVEL SECURITY;

-- ============================================
-- GRANTS
-- ============================================
-- Signed-in users get table privileges broadly; the policies below do the
-- filtering. Signed-out visitors can read departments and nothing else.

GRANT USAGE ON SCHEMA public TO anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT SELECT ON public.departments TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- ============================================
-- DEPARTMENTS
-- ============================================

CREATE POLICY "Anyone can read active departments"
    ON departments FOR SELECT TO anon
    USING (is_active = true);

CREATE POLICY "Signed-in users can read departments"
    ON departments FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "Admin manages departments"
    ON departments FOR ALL TO authenticated
    USING (get_user_role() = 'admin')
    WITH CHECK (get_user_role() = 'admin');

-- ============================================
-- USERS
-- ============================================
-- No INSERT policy: profiles are created by handle_new_user().
-- No DELETE policy: pending accounts are removed through reject_user().

CREATE POLICY "Read own profile, own department, or all as admin"
    ON users FOR SELECT TO authenticated
    USING (
        id = auth.uid()
        OR get_user_role() = 'admin'
        OR department_id = get_user_department()
    );

CREATE POLICY "Admin updates any user"
    ON users FOR UPDATE TO authenticated
    USING (get_user_role() = 'admin')
    WITH CHECK (get_user_role() = 'admin');

CREATE POLICY "Users update own profile"
    ON users FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

CREATE POLICY "HOD activates department coordinators"
    ON users FOR UPDATE TO authenticated
    USING (get_user_role() = 'hod' AND role = 'coordinator' AND department_id = get_user_department())
    WITH CHECK (get_user_role() = 'hod' AND role = 'coordinator' AND department_id = get_user_department());

CREATE POLICY "Coordinator activates department teachers"
    ON users FOR UPDATE TO authenticated
    USING (get_user_role() = 'coordinator' AND role = 'teacher' AND department_id = get_user_department())
    WITH CHECK (get_user_role() = 'coordinator' AND role = 'teacher' AND department_id = get_user_department());

-- ============================================
-- ROOMS, COURSES, SEMESTERS, SECTIONS, SPECIAL GROUPS
-- ============================================
-- Read by the whole department; managed by its coordinator (or an admin).

CREATE POLICY "Department reads rooms"
    ON rooms FOR SELECT TO authenticated
    USING (get_user_role() = 'admin' OR department_id = get_user_department());

CREATE POLICY "Coordinator manages rooms"
    ON rooms FOR ALL TO authenticated
    USING (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()))
    WITH CHECK (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()));

CREATE POLICY "Department reads courses"
    ON courses FOR SELECT TO authenticated
    USING (get_user_role() = 'admin' OR department_id = get_user_department());

CREATE POLICY "Coordinator manages courses"
    ON courses FOR ALL TO authenticated
    USING (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()))
    WITH CHECK (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()));

CREATE POLICY "Department reads semesters"
    ON semesters FOR SELECT TO authenticated
    USING (get_user_role() = 'admin' OR department_id = get_user_department());

CREATE POLICY "Coordinator manages semesters"
    ON semesters FOR ALL TO authenticated
    USING (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()))
    WITH CHECK (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()));

CREATE POLICY "Department reads sections"
    ON sections FOR SELECT TO authenticated
    USING (get_user_role() = 'admin' OR department_id = get_user_department());

CREATE POLICY "Coordinator manages sections"
    ON sections FOR ALL TO authenticated
    USING (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()))
    WITH CHECK (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()));

CREATE POLICY "Department reads special groups"
    ON special_groups FOR SELECT TO authenticated
    USING (get_user_role() = 'admin' OR department_id = get_user_department());

CREATE POLICY "Coordinator manages special groups"
    ON special_groups FOR ALL TO authenticated
    USING (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()))
    WITH CHECK (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()));

-- ============================================
-- COURSE ASSIGNMENTS
-- ============================================
-- Read by the whole department; made by its HOD.

CREATE POLICY "Department reads course assignments"
    ON course_assignments FOR SELECT TO authenticated
    USING (get_user_role() = 'admin' OR semester_department(semester_id) = get_user_department());

CREATE POLICY "HOD manages course assignments"
    ON course_assignments FOR ALL TO authenticated
    USING (get_user_role() = 'admin' OR (get_user_role() = 'hod' AND semester_department(semester_id) = get_user_department()))
    WITH CHECK (get_user_role() = 'admin' OR (get_user_role() = 'hod' AND semester_department(semester_id) = get_user_department()));

-- ============================================
-- TIMETABLE SLOTS
-- ============================================
-- The coordinator and HOD see drafts; teachers see only published slots.

CREATE POLICY "Department reads timetable"
    ON timetable_slots FOR SELECT TO authenticated
    USING (
        get_user_role() = 'admin'
        OR (section_department(section_id) = get_user_department()
            AND (is_published = true OR get_user_role() IN ('coordinator', 'hod')))
    );

CREATE POLICY "Coordinator manages timetable"
    ON timetable_slots FOR ALL TO authenticated
    USING (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND section_department(section_id) = get_user_department()))
    WITH CHECK (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND section_department(section_id) = get_user_department()));

-- ============================================
-- TIMETABLE CHANGES (audit trail and HOD review queue)
-- ============================================

CREATE POLICY "Coordinator and HOD read timetable changes"
    ON timetable_changes FOR SELECT TO authenticated
    USING (
        get_user_role() = 'admin'
        OR (get_user_role() IN ('coordinator', 'hod')
            AND (section_department(section_id) = get_user_department() OR changed_by = auth.uid()))
    );

CREATE POLICY "Coordinator logs timetable changes"
    ON timetable_changes FOR INSERT TO authenticated
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND changed_by = auth.uid()
        AND section_department(section_id) = get_user_department()
    );

CREATE POLICY "HOD reviews timetable changes"
    ON timetable_changes FOR UPDATE TO authenticated
    USING (get_user_role() = 'hod' AND section_department(section_id) = get_user_department())
    WITH CHECK (get_user_role() = 'hod' AND section_department(section_id) = get_user_department());

-- ============================================
-- TEACHER AVAILABILITY
-- ============================================

CREATE POLICY "Read own or department availability"
    ON teacher_availability FOR SELECT TO authenticated
    USING (
        teacher_id = auth.uid()
        OR get_user_role() = 'admin'
        OR (get_user_role() IN ('coordinator', 'hod') AND user_department(teacher_id) = get_user_department())
    );

CREATE POLICY "Teacher manages own availability"
    ON teacher_availability FOR ALL TO authenticated
    USING (get_user_role() = 'teacher' AND teacher_id = auth.uid())
    WITH CHECK (get_user_role() = 'teacher' AND teacher_id = auth.uid());

-- ============================================
-- DEPARTMENT SETTINGS
-- ============================================

CREATE POLICY "Department reads its settings"
    ON department_settings FOR SELECT TO authenticated
    USING (get_user_role() = 'admin' OR department_id = get_user_department());

CREATE POLICY "HOD manages department settings"
    ON department_settings FOR ALL TO authenticated
    USING (get_user_role() = 'admin' OR (get_user_role() = 'hod' AND department_id = get_user_department()))
    WITH CHECK (get_user_role() = 'admin' OR (get_user_role() = 'hod' AND department_id = get_user_department()));

-- ============================================
-- NOTIFICATIONS
-- ============================================
-- Everyone reads and marks their own. Staff may send to people in their
-- own department.

CREATE POLICY "Read own notifications"
    ON notifications FOR SELECT TO authenticated
    USING (recipient_id = auth.uid());

CREATE POLICY "Mark own notifications read"
    ON notifications FOR UPDATE TO authenticated
    USING (recipient_id = auth.uid())
    WITH CHECK (recipient_id = auth.uid());

CREATE POLICY "Delete own notifications"
    ON notifications FOR DELETE TO authenticated
    USING (recipient_id = auth.uid());

CREATE POLICY "Staff notify their department"
    ON notifications FOR INSERT TO authenticated
    WITH CHECK (
        get_user_role() = 'admin'
        OR (get_user_role() IN ('coordinator', 'hod') AND user_department(recipient_id) = get_user_department())
    );

-- ============================================
-- CLASS ATTENDANCE, MISSED-HOURS CONFIG
-- ============================================

CREATE POLICY "Coordinator and HOD read attendance"
    ON class_attendance FOR SELECT TO authenticated
    USING (
        get_user_role() = 'admin'
        OR (get_user_role() IN ('coordinator', 'hod') AND EXISTS (
            SELECT 1 FROM timetable_slots ts
            WHERE ts.id = class_attendance.timetable_slot_id
              AND section_department(ts.section_id) = get_user_department()
        ))
    );

CREATE POLICY "Coordinator manages attendance"
    ON class_attendance FOR ALL TO authenticated
    USING (
        get_user_role() = 'admin'
        OR (get_user_role() = 'coordinator' AND EXISTS (
            SELECT 1 FROM timetable_slots ts
            WHERE ts.id = class_attendance.timetable_slot_id
              AND section_department(ts.section_id) = get_user_department()
        ))
    )
    WITH CHECK (
        get_user_role() = 'admin'
        OR (get_user_role() = 'coordinator' AND EXISTS (
            SELECT 1 FROM timetable_slots ts
            WHERE ts.id = class_attendance.timetable_slot_id
              AND section_department(ts.section_id) = get_user_department()
        ))
    );

CREATE POLICY "Department reads missed-hours config"
    ON missed_hours_config FOR SELECT TO authenticated
    USING (get_user_role() = 'admin' OR department_id = get_user_department());

CREATE POLICY "Coordinator manages missed-hours config"
    ON missed_hours_config FOR ALL TO authenticated
    USING (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()))
    WITH CHECK (get_user_role() = 'admin' OR (get_user_role() = 'coordinator' AND department_id = get_user_department()));

-- ============================================
-- NOT USED BY THE APP YET: admin only
-- ============================================
-- Leave, makeup classes, the system audit log and availability refresh
-- requests have tables but no screens. They stay closed to everyone but
-- admins until those features are built.

CREATE POLICY "Admin only" ON leave_requests FOR ALL TO authenticated
    USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');

CREATE POLICY "Admin only" ON makeup_classes FOR ALL TO authenticated
    USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');

CREATE POLICY "Admin only" ON makeup_requests FOR ALL TO authenticated
    USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');

CREATE POLICY "Admin only" ON audit_log FOR ALL TO authenticated
    USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');

CREATE POLICY "Admin only" ON availability_refresh_requests FOR ALL TO authenticated
    USING (get_user_role() = 'admin') WITH CHECK (get_user_role() = 'admin');
