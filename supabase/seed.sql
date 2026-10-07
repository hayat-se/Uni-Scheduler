-- ============================================
-- UniScheduler Database Seed Script
-- Version: 1.0
-- Description: Initial data for testing and development
-- ============================================

-- This file creates no users. The first admin is created by hand:
-- see supabase/create-admin.sql.

-- ============================================
-- SEED DATA
-- ============================================

-- Insert a sample department (Software Engineering)
INSERT INTO departments (id, name, short_code, is_active)
VALUES 
    ('11111111-1111-1111-1111-111111111111', 'Software Engineering', 'BSE', true),
    ('22222222-2222-2222-2222-222222222222', 'Computer Science', 'BCS', true)
ON CONFLICT DO NOTHING;

-- ============================================
-- Sample Rooms (for testing)
-- ============================================
INSERT INTO rooms (room_number, type, capacity, department_id)
VALUES 
    ('Room-301', 'classroom', 40, '11111111-1111-1111-1111-111111111111'),
    ('Room-302', 'classroom', 40, '11111111-1111-1111-1111-111111111111'),
    ('Room-303', 'classroom', 35, '11111111-1111-1111-1111-111111111111'),
    ('Lab-401', 'lab', 30, '11111111-1111-1111-1111-111111111111'),
    ('Lab-402', 'lab', 30, '11111111-1111-1111-1111-111111111111'),
    ('Lab-403', 'lab', 25, '11111111-1111-1111-1111-111111111111')
ON CONFLICT DO NOTHING;

-- ============================================
-- Sample Courses (for testing)
-- ============================================
INSERT INTO courses (name, short_code, credit_hours, course_type, department_id)
VALUES 
    ('Software Design & Architecture', 'SDA', 3, 'theory', '11111111-1111-1111-1111-111111111111'),
    ('Database Systems', 'DBS', 3, 'theory', '11111111-1111-1111-1111-111111111111'),
    ('Database Lab', 'DBS-Lab', 1, 'lab', '11111111-1111-1111-1111-111111111111'),
    ('Software Engineering', 'SE', 3, 'theory', '11111111-1111-1111-1111-111111111111'),
    ('Web Technologies', 'WT', 2, 'theory', '11111111-1111-1111-1111-111111111111'),
    ('Web Technologies Lab', 'WT-Lab', 1, 'lab', '11111111-1111-1111-1111-111111111111'),
    ('Operating Systems', 'OS', 3, 'theory', '11111111-1111-1111-1111-111111111111'),
    ('Computer Networks', 'CN', 3, 'theory', '11111111-1111-1111-1111-111111111111'),
    ('Artificial Intelligence', 'AI', 3, 'theory', '11111111-1111-1111-1111-111111111111'),
    ('Mobile App Development', 'MAD', 2, 'theory', '11111111-1111-1111-1111-111111111111')
ON CONFLICT DO NOTHING;

-- ============================================
-- Sample Semester (for testing)
-- ============================================
INSERT INTO semesters (name, start_date, end_date, is_active, department_id)
VALUES 
    ('Fall 2026', '2026-09-01', '2027-01-31', true, '11111111-1111-1111-1111-111111111111')
ON CONFLICT DO NOTHING;

-- ============================================
-- Sample Sections (for testing)
-- ============================================
INSERT INTO sections (name, semester_number, semester_id, department_id)
VALUES 
    ('BSE 4A', 4, (SELECT id FROM semesters WHERE name = 'Fall 2026' LIMIT 1), '11111111-1111-1111-1111-111111111111'),
    ('BSE 4B', 4, (SELECT id FROM semesters WHERE name = 'Fall 2026' LIMIT 1), '11111111-1111-1111-1111-111111111111'),
    ('BSE 6A', 6, (SELECT id FROM semesters WHERE name = 'Fall 2026' LIMIT 1), '11111111-1111-1111-1111-111111111111'),
    ('BSE 6B', 6, (SELECT id FROM semesters WHERE name = 'Fall 2026' LIMIT 1), '11111111-1111-1111-1111-111111111111')
ON CONFLICT DO NOTHING;

-- ============================================
-- Sample Special Group (for testing)
-- ============================================
INSERT INTO special_groups (name, type, student_count, source_semester, semester_id, department_id)
VALUES 
    ('Prerequisite Group - DBS', 'prerequisite', 15, 3, 
     (SELECT id FROM semesters WHERE name = 'Fall 2026' LIMIT 1), 
     '11111111-1111-1111-1111-111111111111')
ON CONFLICT DO NOTHING;

-- ============================================
-- Default Department Settings
-- ============================================
INSERT INTO department_settings (department_id, coordinator_autonomy)
VALUES 
    ('11111111-1111-1111-1111-111111111111', false),
    ('22222222-2222-2222-2222-222222222222', false)
ON CONFLICT DO NOTHING;

-- ============================================
-- Default Missed Hours Configuration
-- ============================================
INSERT INTO missed_hours_config (department_id, semester_id, warning_threshold, alert_threshold, critical_threshold)
VALUES 
    ('11111111-1111-1111-1111-111111111111', 
     (SELECT id FROM semesters WHERE name = 'Fall 2026' LIMIT 1),
     2, 5, 8)
ON CONFLICT DO NOTHING;

-- ============================================
-- VERIFICATION QUERIES
-- ============================================
-- Run these to verify the seed data was inserted correctly

-- Check departments
-- SELECT * FROM departments;

-- Check rooms
-- SELECT * FROM rooms;

-- Check courses
-- SELECT * FROM courses;

-- Check semesters
-- SELECT * FROM semesters;

-- Check sections
-- SELECT * FROM sections;

-- Check users (should show your admin user after manual update)
-- SELECT id, email, full_name, role, is_active FROM users;

-- ============================================
-- END OF SEED SCRIPT
-- ============================================
