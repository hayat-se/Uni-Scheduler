-- ============================================
-- UniScheduler Database Schema
-- Version: 1.1
-- Description: Tables, indexes and updated_at triggers.
--   Functions and auth triggers are in 20261007000002_functions.sql,
--   row-level security in 20261007000003_rls.sql.
--
-- Changes from v1.0 (supabase/history/original-schema.sql):
--   * ids use the built-in gen_random_uuid(), so uuid-ossp is not needed
--   * notifications.link added (page to open when the notification is clicked)
--   * timetable_changes: section_id added, more change types allowed, and the
--     history row is kept when its slot is deleted
-- ============================================

-- ============================================
-- CORE TABLES
-- ============================================

-- 1. Departments Table
CREATE TABLE departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    short_code VARCHAR(10) NOT NULL UNIQUE,
    hod_id UUID,
    coordinator_id UUID,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Users Table (extends Supabase auth.users)
CREATE TABLE users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(255) NOT NULL,
    title_prefix VARCHAR(50), -- Dr., Engr., Prof., Mr., Ms., etc.
    role VARCHAR(50) NOT NULL CHECK (role IN ('admin', 'hod', 'coordinator', 'teacher')),
    department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    is_active BOOLEAN DEFAULT false, -- Admin must activate
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Rooms Table
CREATE TABLE rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_number VARCHAR(50) NOT NULL,
    type VARCHAR(20) NOT NULL CHECK (type IN ('classroom', 'lab')),
    capacity INTEGER NOT NULL,
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(room_number, department_id)
);

-- 4. Courses Table
CREATE TABLE courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    short_code VARCHAR(20) NOT NULL,
    credit_hours INTEGER NOT NULL CHECK (credit_hours IN (1, 2, 3)),
    course_type VARCHAR(20) NOT NULL CHECK (course_type IN ('theory', 'lab')),
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(short_code, department_id)
);

-- 5. Semesters Table
CREATE TABLE semesters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL, -- e.g., "Spring 2026"
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_active BOOLEAN DEFAULT false, -- Only one active semester per department
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Sections Table
CREATE TABLE sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(50) NOT NULL, -- e.g., "BSE 4A", "BSE 4B"
    semester_number INTEGER NOT NULL CHECK (semester_number BETWEEN 1 AND 8),
    semester_id UUID REFERENCES semesters(id) ON DELETE CASCADE,
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(name, semester_id)
);

-- 7. Special Groups Table (for prerequisite/special courses)
CREATE TABLE special_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    type VARCHAR(30) NOT NULL CHECK (type IN ('prerequisite', 'special_course')),
    student_count INTEGER CHECK (student_count BETWEEN 10 AND 25),
    source_semester INTEGER, -- Which semester students are from
    semester_id UUID REFERENCES semesters(id) ON DELETE CASCADE,
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 8. Teacher Availability Table
CREATE TABLE teacher_availability (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    semester_id UUID REFERENCES semesters(id) ON DELETE CASCADE,
    day VARCHAR(10) NOT NULL CHECK (day IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday')),
    slot_number INTEGER NOT NULL CHECK (slot_number BETWEEN 1 AND 9),
    is_available BOOLEAN DEFAULT true,
    special_case_note TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(teacher_id, semester_id, day, slot_number)
);

-- 9. Course Assignments Table (HOD assigns courses to teachers)
CREATE TABLE course_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    section_id UUID REFERENCES sections(id) ON DELETE CASCADE,
    special_group_id UUID REFERENCES special_groups(id) ON DELETE CASCADE,
    semester_id UUID REFERENCES semesters(id) ON DELETE CASCADE,
    assigned_by UUID REFERENCES users(id), -- HOD who assigned
    assigned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CHECK (
        (section_id IS NOT NULL AND special_group_id IS NULL) OR
        (section_id IS NULL AND special_group_id IS NOT NULL)
    )
);

-- 10. Timetable Slots Table
CREATE TABLE timetable_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    semester_id UUID REFERENCES semesters(id) ON DELETE CASCADE,
    section_id UUID REFERENCES sections(id) ON DELETE CASCADE,
    special_group_id UUID REFERENCES special_groups(id) ON DELETE CASCADE,
    course_assignment_id UUID REFERENCES course_assignments(id) ON DELETE CASCADE,
    room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
    day VARCHAR(10) NOT NULL CHECK (day IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday')),
    start_slot INTEGER NOT NULL CHECK (start_slot BETWEEN 1 AND 9),
    end_slot INTEGER NOT NULL CHECK (end_slot BETWEEN 1 AND 9),
    slot_type VARCHAR(20) NOT NULL CHECK (slot_type IN ('theory_1ch', 'theory_2ch', 'theory_3ch', 'lab')),
    is_published BOOLEAN DEFAULT false,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CHECK (end_slot >= start_slot),
    CHECK (
        (section_id IS NOT NULL AND special_group_id IS NULL) OR
        (section_id IS NULL AND special_group_id IS NOT NULL)
    )
);

-- 11. Timetable Changes Table (for HOD review when autonomy is OFF)
CREATE TABLE timetable_changes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    timetable_slot_id UUID REFERENCES timetable_slots(id) ON DELETE SET NULL, -- NULL for section-wide events
    section_id UUID REFERENCES sections(id) ON DELETE CASCADE,
    change_type VARCHAR(20) NOT NULL CHECK (change_type IN (
        'create', 'update', 'delete',
        'publish', 'unpublish', 'bulk_delete', 'auto_generate', 'duplicate'
    )),
    old_values JSONB,
    new_values JSONB,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    changed_by UUID REFERENCES users(id),
    reviewed_by UUID REFERENCES users(id),
    review_note TEXT,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 12. Class Attendance Table (track conducted/missed classes)
CREATE TABLE class_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    timetable_slot_id UUID REFERENCES timetable_slots(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('conducted', 'missed', 'cancelled', 'makeup')),
    marked_by UUID REFERENCES users(id),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(timetable_slot_id, date)
);

-- 13. Missed Hours Configuration Table
CREATE TABLE missed_hours_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    semester_id UUID REFERENCES semesters(id) ON DELETE CASCADE,
    warning_threshold INTEGER DEFAULT 2,
    alert_threshold INTEGER DEFAULT 5,
    critical_threshold INTEGER DEFAULT 8,
    set_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(department_id, semester_id)
);

-- 14. Leave Requests Table
CREATE TABLE leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    timetable_slot_id UUID REFERENCES timetable_slots(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    leave_type VARCHAR(20) NOT NULL CHECK (leave_type IN ('planned', 'emergency')),
    reason TEXT NOT NULL,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    submitted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMP WITH TIME ZONE,
    coordinator_note TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 15. Makeup Classes Table
CREATE TABLE makeup_classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    original_slot_id UUID REFERENCES timetable_slots(id) ON DELETE CASCADE,
    missed_date DATE NOT NULL,
    new_slot_day VARCHAR(10) NOT NULL CHECK (new_slot_day IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday')),
    new_slot_start INTEGER NOT NULL CHECK (new_slot_start BETWEEN 1 AND 9),
    new_slot_end INTEGER NOT NULL CHECK (new_slot_end BETWEEN 1 AND 9),
    new_slot_date DATE NOT NULL,
    room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('recommended', 'manual')),
    recommendation_expires_at TIMESTAMP WITH TIME ZONE,
    teacher_response VARCHAR(20) CHECK (teacher_response IN ('accepted', 'declined', 'pending')),
    teacher_decline_reason TEXT,
    arranged_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 16. Makeup Requests Table (teachers request makeup)
CREATE TABLE makeup_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    course_assignment_id UUID REFERENCES course_assignments(id) ON DELETE CASCADE,
    missed_date DATE NOT NULL,
    preferred_slots JSONB, -- Array of {day, slot_number}
    message TEXT,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'arranged', 'cancelled')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 17. Department Settings Table
CREATE TABLE department_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE UNIQUE,
    coordinator_autonomy BOOLEAN DEFAULT false,
    autonomy_granted_by UUID REFERENCES users(id),
    autonomy_granted_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 18. Notifications Table
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    reference_id UUID, -- ID of related entity (timetable_slot, leave_request, etc.)
    reference_type VARCHAR(50), -- Type of related entity
    link TEXT, -- In-app path to open when the notification is clicked
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 19. Audit Log Table (track all important actions)
CREATE TABLE audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID,
    old_values JSONB,
    new_values JSONB,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 20. Availability Refresh Requests Table
CREATE TABLE availability_refresh_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    semester_id UUID REFERENCES semesters(id) ON DELETE CASCADE,
    deadline TIMESTAMP WITH TIME ZONE NOT NULL,
    requested_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================
-- INDEXES FOR PERFORMANCE
-- ============================================

-- Users indexes
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_department ON users(department_id);
CREATE INDEX idx_users_email ON users(email);

-- Timetable slots indexes
CREATE INDEX idx_timetable_slots_semester ON timetable_slots(semester_id);
CREATE INDEX idx_timetable_slots_section ON timetable_slots(section_id);
CREATE INDEX idx_timetable_slots_day ON timetable_slots(day);
CREATE INDEX idx_timetable_slots_published ON timetable_slots(is_published);

-- Timetable changes indexes
CREATE INDEX idx_timetable_changes_section ON timetable_changes(section_id, created_at DESC);
CREATE INDEX idx_timetable_changes_status ON timetable_changes(status);

-- Course assignments indexes
CREATE INDEX idx_course_assignments_teacher ON course_assignments(teacher_id);
CREATE INDEX idx_course_assignments_semester ON course_assignments(semester_id);

-- Leave requests indexes
CREATE INDEX idx_leave_requests_teacher ON leave_requests(teacher_id);
CREATE INDEX idx_leave_requests_status ON leave_requests(status);
CREATE INDEX idx_leave_requests_date ON leave_requests(date);

-- Notifications indexes
CREATE INDEX idx_notifications_recipient ON notifications(recipient_id);
CREATE INDEX idx_notifications_read ON notifications(is_read);
CREATE INDEX idx_notifications_created ON notifications(created_at DESC);

-- Teacher availability indexes
CREATE INDEX idx_teacher_availability_teacher ON teacher_availability(teacher_id);
CREATE INDEX idx_teacher_availability_semester ON teacher_availability(semester_id);

-- Makeup classes indexes
CREATE INDEX idx_makeup_classes_original_slot ON makeup_classes(original_slot_id);
CREATE INDEX idx_makeup_classes_date ON makeup_classes(new_slot_date);

-- ============================================
-- FOREIGN KEY CONSTRAINTS (Add after tables are created)
-- ============================================

-- Add HOD and Coordinator foreign keys to departments
ALTER TABLE departments 
    ADD CONSTRAINT fk_departments_hod 
    FOREIGN KEY (hod_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE departments 
    ADD CONSTRAINT fk_departments_coordinator 
    FOREIGN KEY (coordinator_id) REFERENCES users(id) ON DELETE SET NULL;

-- ============================================
-- FUNCTIONS AND TRIGGERS
-- ============================================

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at trigger to all relevant tables
CREATE TRIGGER update_departments_updated_at BEFORE UPDATE ON departments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_rooms_updated_at BEFORE UPDATE ON rooms
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_courses_updated_at BEFORE UPDATE ON courses
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_semesters_updated_at BEFORE UPDATE ON semesters
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_sections_updated_at BEFORE UPDATE ON sections
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_timetable_slots_updated_at BEFORE UPDATE ON timetable_slots
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_leave_requests_updated_at BEFORE UPDATE ON leave_requests
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_makeup_classes_updated_at BEFORE UPDATE ON makeup_classes
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- SEED DATA - Default Admin Account
-- ============================================

-- Note: This will be created after first user signs up through Supabase Auth
-- Then we'll update their role to 'admin' manually or through a migration

-- ============================================
-- COMMENTS FOR DOCUMENTATION
-- ============================================

COMMENT ON TABLE departments IS 'University departments (e.g., Software Engineering, Computer Science)';
COMMENT ON TABLE users IS 'All system users - extends Supabase auth.users';
COMMENT ON TABLE rooms IS 'Classrooms and labs for scheduling';
COMMENT ON TABLE courses IS 'Academic courses offered by departments';
COMMENT ON TABLE semesters IS 'Academic semesters (Spring 2026, Fall 2026, etc.)';
COMMENT ON TABLE sections IS 'Student sections within a semester (BSE 4A, BSE 4B)';
COMMENT ON TABLE special_groups IS 'Special/prerequisite course groups (10-25 students)';
COMMENT ON TABLE teacher_availability IS 'Teacher availability grid per semester';
COMMENT ON TABLE course_assignments IS 'HOD assigns courses to teachers';
COMMENT ON TABLE timetable_slots IS 'Actual timetable entries';
COMMENT ON TABLE timetable_changes IS 'Track changes for HOD review when autonomy is OFF';
COMMENT ON TABLE class_attendance IS 'Track conducted/missed/cancelled classes';
COMMENT ON TABLE missed_hours_config IS 'Configurable thresholds for missed hours alerts';
COMMENT ON TABLE leave_requests IS 'Teacher leave requests (planned/emergency)';
COMMENT ON TABLE makeup_classes IS 'Makeup class arrangements';
COMMENT ON TABLE makeup_requests IS 'Teachers request makeup slots';
COMMENT ON TABLE department_settings IS 'Department-specific settings (autonomy toggle, etc.)';
COMMENT ON TABLE notifications IS 'In-app notifications for all users';
COMMENT ON TABLE audit_log IS 'System-wide audit trail';

-- ============================================
-- END OF SCHEMA
-- ============================================