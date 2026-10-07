-- Insert admin profile
INSERT INTO users (id, email, full_name, title_prefix, role, is_active)
VALUES (
    'ae355bf9-8c35-4de4-8c6b-a5e7a62b1034',
    'admin@unischeduler.com',
    'System Administrator',
    'Mr.',
    'admin',
    true
)
ON CONFLICT (id) DO UPDATE 
SET role = 'admin', is_active = true, full_name = 'System Administrator';

-- Insert Muddasir's profile (teacher/coordinator — update role as needed)
INSERT INTO users (id, email, full_name, title_prefix, role, is_active)
VALUES (
    '53fd5a74-9b00-4a0c-aef2-434e94065898',
    'muddasir@uni',
    'Muddasir',
    'Mr.',
    'teacher',   -- change to 'coordinator' or 'hod' if needed
    true
)
ON CONFLICT (id) DO UPDATE 
SET is_active = true;

-- Verify both users exist
SELECT id, email, full_name, role, is_active FROM users;
