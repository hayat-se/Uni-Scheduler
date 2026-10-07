-- ============================================
-- UniScheduler Row-Level Security (RLS) Policies
-- Version: 1.0
-- Description: Security policies for all tables
-- ============================================

-- Enable RLS on all tables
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
-- HELPER FUNCTION - Get Current User Role
-- ============================================

CREATE OR REPLACE FUNCTION get_user_role()
RETURNS VARCHAR AS $$
BEGIN
    RETURN (SELECT role FROM users WHERE id = auth.uid());
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION get_user_department()
RETURNS UUID AS $$
BEGIN
    RETURN (SELECT department_id FROM users WHERE id = auth.uid());
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- DEPARTMENTS TABLE POLICIES
-- ============================================

-- Admin can do everything
CREATE POLICY "Admin full access to departments"
    ON departments FOR ALL
    USING (get_user_role() = 'admin')
    WITH CHECK (get_user_role() = 'admin');

-- HOD and Coordinator can view their own department
CREATE POLICY "HOD and Coordinator can view their department"
    ON departments FOR SELECT
    USING (
        get_user_role() IN ('hod', 'coordinator') 
        AND id = get_user_department()
    );

-- Teachers can view their department
CREATE POLICY "Teachers can view their department"
    ON departments FOR SELECT
    USING (
        get_user_role() = 'teacher' 
        AND id = get_user_department()
    );

-- ============================================
-- USERS TABLE POLICIES
-- ============================================

-- Admin can view and manage all users
CREATE POLICY "Admin full access to users"
    ON users FOR ALL
    USING (get_user_role() = 'admin')
    WITH CHECK (get_user_role() = 'admin');

-- Users can view their own profile
CREATE POLICY "Users can view own profile"
    ON users FOR SELECT
    USING (id = auth.uid());

-- Users can update their own profile (limited fields)
CREATE POLICY "Users can update own profile"
    ON users FOR UPDATE
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

-- HOD can view all users in their department
CREATE POLICY "HOD can view department users"
    ON users FOR SELECT
    USING (
        get_user_role() = 'hod' 
        AND department_id = get_user_department()
    );

-- Coordinator can view all users in their department
CREATE POLICY "Coordinator can view department users"
    ON users FOR SELECT
    USING (
        get_user_role() = 'coordinator' 
        AND department_id = get_user_department()
    );

-- Teachers can insert (self-registration)
CREATE POLICY "Teachers can self-register"
    ON users FOR INSERT
    WITH CHECK (role = 'teacher');

-- ============================================
-- ROOMS TABLE POLICIES
-- ============================================

-- Admin can manage all rooms
CREATE POLICY "Admin full access to rooms"
    ON rooms FOR ALL
    USING (get_user_role() = 'admin')
    WITH CHECK (get_user_role() = 'admin');

-- Coordinator can manage rooms in their department
CREATE POLICY "Coordinator can manage department rooms"
    ON rooms FOR ALL
    USING (
        get_user_role() = 'coordinator' 
        AND department_id = get_user_department()
    )
    WITH CHECK (
        get_user_role() = 'coordinator' 
        AND department_id = get_user_department()
    );

-- HOD and Teachers can view rooms in their department
CREATE POLICY "HOD and Teachers can view department rooms"
    ON rooms FOR SELECT
    USING (
        get_user_role() IN ('hod', 'teacher') 
        AND department_id = get_user_department()
    );

-- ============================================
-- COURSES TABLE POLICIES
-- ============================================

-- Admin can manage all courses
CREATE POLICY "Admin full access to courses"
    ON courses FOR ALL
    USING (get_user_role() = 'admin')
    WITH CHECK (get_user_role() = 'admin');

-- Coordinator can manage courses in their department
CREATE POLICY "Coordinator can manage department courses"
    ON courses FOR ALL
    USING (
        get_user_role() = 'coordinator' 
        AND department_id = get_user_department()
    )
    WITH CHECK (
        get_user_role() = 'coordinator' 
        AND department_id = get_user_department()
    );

-- HOD and Teachers can view courses in their department
CREATE POLICY "HOD and Teachers can view department courses"
    ON courses FOR SELECT
    USING (
        get_user_role() IN ('hod', 'teacher') 
        AND department_id = get_user_department()
    );

-- ============================================
-- SEMESTERS TABLE POLICIES
-- ============================================

-- Coordinator can manage semesters in their department
CREATE POLICY "Coordinator can manage department semesters"
    ON semesters FOR ALL
    USING (
        get_user_role() = 'coordinator' 
        AND department_id = get_user_department()
    )
    WITH CHECK (
        get_user_role() = 'coordinator' 
        AND department_id = get_user_department()
    );

-- HOD and Teachers can view semesters in their department
CREATE POLICY "HOD and Teachers can view department semesters"
    ON semesters FOR SELECT
    USING (
        get_user_role() IN ('hod', 'teacher') 
        AND department_id = get_user_department()
    );

-- ============================================
-- SECTIONS TABLE POLICIES
-- ============================================

-- Coordinator can manage sections
CREATE POLICY "Coordinator can manage sections"
    ON sections FOR ALL
    USING (
        get_user_role() = 'coordinator' 
        AND department_id = get_user_department()
    )
    WITH CHECK (
        get_user_role() = 'coordinator' 
        AND department_id = get_user_department()
    );

-- HOD and Teachers can view sections
CREATE POLICY "HOD and Teachers can view sections"
    ON sections FOR SELECT
    USING (
        get_user_role() IN ('hod', 'teacher') 
        AND department_id = get_user_department()
    );

-- ============================================
-- TEACHER AVAILABILITY TABLE POLICIES
-- ============================================

-- Teachers can manage their own availability
CREATE POLICY "Teachers can manage own availability"
    ON teacher_availability FOR ALL
    USING (teacher_id = auth.uid())
    WITH CHECK (teacher_id = auth.uid());

-- Coordinator and HOD can view all teacher availability in their department
CREATE POLICY "Coordinator and HOD can view department teacher availability"
    ON teacher_availability FOR SELECT
    USING (
        get_user_role() IN ('coordinator', 'hod')
        AND EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = teacher_availability.teacher_id 
            AND users.department_id = get_user_department()
        )
    );

-- ============================================
-- COURSE ASSIGNMENTS TABLE POLICIES
-- ============================================

-- HOD can manage course assignments in their department
CREATE POLICY "HOD can manage course assignments"
    ON course_assignments FOR ALL
    USING (
        get_user_role() = 'hod'
        AND EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = course_assignments.teacher_id 
            AND users.department_id = get_user_department()
        )
    )
    WITH CHECK (
        get_user_role() = 'hod'
        AND EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = course_assignments.teacher_id 
            AND users.department_id = get_user_department()
        )
    );

-- Coordinator can view course assignments
CREATE POLICY "Coordinator can view course assignments"
    ON course_assignments FOR SELECT
    USING (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = course_assignments.teacher_id 
            AND users.department_id = get_user_department()
        )
    );

-- Teachers can view their own assignments
CREATE POLICY "Teachers can view own assignments"
    ON course_assignments FOR SELECT
    USING (
        get_user_role() = 'teacher' 
        AND teacher_id = auth.uid()
    );

-- ============================================
-- TIMETABLE SLOTS TABLE POLICIES
-- ============================================

-- Coordinator can manage timetable slots
CREATE POLICY "Coordinator can manage timetable slots"
    ON timetable_slots FOR ALL
    USING (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM semesters 
            WHERE semesters.id = timetable_slots.semester_id 
            AND semesters.department_id = get_user_department()
        )
    )
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM semesters 
            WHERE semesters.id = timetable_slots.semester_id 
            AND semesters.department_id = get_user_department()
        )
    );

-- HOD can view all timetable slots in their department
CREATE POLICY "HOD can view department timetable slots"
    ON timetable_slots FOR SELECT
    USING (
        get_user_role() = 'hod'
        AND EXISTS (
            SELECT 1 FROM semesters 
            WHERE semesters.id = timetable_slots.semester_id 
            AND semesters.department_id = get_user_department()
        )
    );

-- Teachers can view their own timetable slots
CREATE POLICY "Teachers can view own timetable slots"
    ON timetable_slots FOR SELECT
    USING (
        get_user_role() = 'teacher'
        AND EXISTS (
            SELECT 1 FROM course_assignments 
            WHERE course_assignments.id = timetable_slots.course_assignment_id 
            AND course_assignments.teacher_id = auth.uid()
        )
    );

-- ============================================
-- LEAVE REQUESTS TABLE POLICIES
-- ============================================

-- Teachers can manage their own leave requests
CREATE POLICY "Teachers can manage own leave requests"
    ON leave_requests FOR ALL
    USING (teacher_id = auth.uid())
    WITH CHECK (teacher_id = auth.uid());

-- Coordinator can view and manage leave requests in their department
CREATE POLICY "Coordinator can manage department leave requests"
    ON leave_requests FOR ALL
    USING (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = leave_requests.teacher_id 
            AND users.department_id = get_user_department()
        )
    )
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = leave_requests.teacher_id 
            AND users.department_id = get_user_department()
        )
    );

-- ============================================
-- MAKEUP CLASSES TABLE POLICIES
-- ============================================

-- Coordinator can manage makeup classes
CREATE POLICY "Coordinator can manage makeup classes"
    ON makeup_classes FOR ALL
    USING (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN semesters ON semesters.id = timetable_slots.semester_id
            WHERE timetable_slots.id = makeup_classes.original_slot_id 
            AND semesters.department_id = get_user_department()
        )
    )
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN semesters ON semesters.id = timetable_slots.semester_id
            WHERE timetable_slots.id = makeup_classes.original_slot_id 
            AND semesters.department_id = get_user_department()
        )
    );

-- Teachers can view and respond to their makeup classes
CREATE POLICY "Teachers can view and respond to own makeup classes"
    ON makeup_classes FOR SELECT
    USING (
        get_user_role() = 'teacher'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN course_assignments ON course_assignments.id = timetable_slots.course_assignment_id
            WHERE timetable_slots.id = makeup_classes.original_slot_id 
            AND course_assignments.teacher_id = auth.uid()
        )
    );

CREATE POLICY "Teachers can update makeup response"
    ON makeup_classes FOR UPDATE
    USING (
        get_user_role() = 'teacher'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN course_assignments ON course_assignments.id = timetable_slots.course_assignment_id
            WHERE timetable_slots.id = makeup_classes.original_slot_id 
            AND course_assignments.teacher_id = auth.uid()
        )
    )
    WITH CHECK (
        get_user_role() = 'teacher'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN course_assignments ON course_assignments.id = timetable_slots.course_assignment_id
            WHERE timetable_slots.id = makeup_classes.original_slot_id 
            AND course_assignments.teacher_id = auth.uid()
        )
    );

-- ============================================
-- MAKEUP REQUESTS TABLE POLICIES
-- ============================================

-- Teachers can manage their own makeup requests
CREATE POLICY "Teachers can manage own makeup requests"
    ON makeup_requests FOR ALL
    USING (teacher_id = auth.uid())
    WITH CHECK (teacher_id = auth.uid());

-- Coordinator can view and manage makeup requests
CREATE POLICY "Coordinator can manage makeup requests"
    ON makeup_requests FOR ALL
    USING (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = makeup_requests.teacher_id 
            AND users.department_id = get_user_department()
        )
    )
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = makeup_requests.teacher_id 
            AND users.department_id = get_user_department()
        )
    );

-- ============================================
-- NOTIFICATIONS TABLE POLICIES
-- ============================================

-- Users can view their own notifications
CREATE POLICY "Users can view own notifications"
    ON notifications FOR SELECT
    USING (recipient_id = auth.uid());

-- Users can update their own notifications (mark as read)
CREATE POLICY "Users can update own notifications"
    ON notifications FOR UPDATE
    USING (recipient_id = auth.uid())
    WITH CHECK (recipient_id = auth.uid());

-- System can insert notifications (via service role)
CREATE POLICY "System can insert notifications"
    ON notifications FOR INSERT
    WITH CHECK (true);

-- ============================================
-- DEPARTMENT SETTINGS TABLE POLICIES
-- ============================================

-- HOD can manage department settings
CREATE POLICY "HOD can manage department settings"
    ON department_settings FOR ALL
    USING (
        get_user_role() = 'hod'
        AND department_id = get_user_department()
    )
    WITH CHECK (
        get_user_role() = 'hod'
        AND department_id = get_user_department()
    );

-- Coordinator can view department settings
CREATE POLICY "Coordinator can view department settings"
    ON department_settings FOR SELECT
    USING (
        get_user_role() = 'coordinator'
        AND department_id = get_user_department()
    );

-- ============================================
-- AUDIT LOG TABLE POLICIES
-- ============================================

-- Admin can view all audit logs
CREATE POLICY "Admin can view all audit logs"
    ON audit_log FOR SELECT
    USING (get_user_role() = 'admin');

-- HOD can view audit logs for their department
CREATE POLICY "HOD can view department audit logs"
    ON audit_log FOR SELECT
    USING (
        get_user_role() = 'hod'
        AND EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = audit_log.user_id 
            AND users.department_id = get_user_department()
        )
    );

-- System can insert audit logs
CREATE POLICY "System can insert audit logs"
    ON audit_log FOR INSERT
    WITH CHECK (true);

-- ============================================
-- SPECIAL GROUPS TABLE POLICIES
-- ============================================

-- Coordinator can manage special groups
CREATE POLICY "Coordinator can manage special groups"
    ON special_groups FOR ALL
    USING (
        get_user_role() = 'coordinator'
        AND department_id = get_user_department()
    )
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND department_id = get_user_department()
    );

-- HOD and Teachers can view special groups
CREATE POLICY "HOD and Teachers can view special groups"
    ON special_groups FOR SELECT
    USING (
        get_user_role() IN ('hod', 'teacher')
        AND department_id = get_user_department()
    );

-- ============================================
-- TIMETABLE CHANGES TABLE POLICIES
-- ============================================

-- HOD can view and manage timetable changes
CREATE POLICY "HOD can manage timetable changes"
    ON timetable_changes FOR ALL
    USING (
        get_user_role() = 'hod'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN semesters ON semesters.id = timetable_slots.semester_id
            WHERE timetable_slots.id = timetable_changes.timetable_slot_id 
            AND semesters.department_id = get_user_department()
        )
    )
    WITH CHECK (
        get_user_role() = 'hod'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN semesters ON semesters.id = timetable_slots.semester_id
            WHERE timetable_slots.id = timetable_changes.timetable_slot_id 
            AND semesters.department_id = get_user_department()
        )
    );

-- Coordinator can view and create timetable changes
CREATE POLICY "Coordinator can create timetable changes"
    ON timetable_changes FOR INSERT
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN semesters ON semesters.id = timetable_slots.semester_id
            WHERE timetable_slots.id = timetable_changes.timetable_slot_id 
            AND semesters.department_id = get_user_department()
        )
    );

CREATE POLICY "Coordinator can view timetable changes"
    ON timetable_changes FOR SELECT
    USING (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN semesters ON semesters.id = timetable_slots.semester_id
            WHERE timetable_slots.id = timetable_changes.timetable_slot_id 
            AND semesters.department_id = get_user_department()
        )
    );

-- ============================================
-- CLASS ATTENDANCE TABLE POLICIES
-- ============================================

-- Coordinator can manage class attendance
CREATE POLICY "Coordinator can manage class attendance"
    ON class_attendance FOR ALL
    USING (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN semesters ON semesters.id = timetable_slots.semester_id
            WHERE timetable_slots.id = class_attendance.timetable_slot_id 
            AND semesters.department_id = get_user_department()
        )
    )
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN semesters ON semesters.id = timetable_slots.semester_id
            WHERE timetable_slots.id = class_attendance.timetable_slot_id 
            AND semesters.department_id = get_user_department()
        )
    );

-- HOD and Teachers can view class attendance
CREATE POLICY "HOD and Teachers can view class attendance"
    ON class_attendance FOR SELECT
    USING (
        (get_user_role() = 'hod' AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN semesters ON semesters.id = timetable_slots.semester_id
            WHERE timetable_slots.id = class_attendance.timetable_slot_id 
            AND semesters.department_id = get_user_department()
        ))
        OR
        (get_user_role() = 'teacher' AND EXISTS (
            SELECT 1 FROM timetable_slots 
            JOIN course_assignments ON course_assignments.id = timetable_slots.course_assignment_id
            WHERE timetable_slots.id = class_attendance.timetable_slot_id 
            AND course_assignments.teacher_id = auth.uid()
        ))
    );

-- ============================================
-- MISSED HOURS CONFIG TABLE POLICIES
-- ============================================

-- Coordinator can manage missed hours config
CREATE POLICY "Coordinator can manage missed hours config"
    ON missed_hours_config FOR ALL
    USING (
        get_user_role() = 'coordinator'
        AND department_id = get_user_department()
    )
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND department_id = get_user_department()
    );

-- HOD can view missed hours config
CREATE POLICY "HOD can view missed hours config"
    ON missed_hours_config FOR SELECT
    USING (
        get_user_role() = 'hod'
        AND department_id = get_user_department()
    );

-- ============================================
-- AVAILABILITY REFRESH REQUESTS TABLE POLICIES
-- ============================================

-- Coordinator can manage availability refresh requests
CREATE POLICY "Coordinator can manage availability refresh"
    ON availability_refresh_requests FOR ALL
    USING (
        get_user_role() = 'coordinator'
        AND department_id = get_user_department()
    )
    WITH CHECK (
        get_user_role() = 'coordinator'
        AND department_id = get_user_department()
    );

-- Teachers can view availability refresh requests
CREATE POLICY "Teachers can view availability refresh"
    ON availability_refresh_requests FOR SELECT
    USING (
        get_user_role() = 'teacher'
        AND department_id = get_user_department()
    );

-- ============================================
-- END OF RLS POLICIES
-- ============================================
