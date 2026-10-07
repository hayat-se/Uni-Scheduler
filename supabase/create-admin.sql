-- ============================================
-- Create the first admin
-- ============================================
-- Admins cannot register through the app. To create one:
--
--   1. Supabase Dashboard → Authentication → Users → Add user.
--      Enter the email and a password, and tick "Auto Confirm User".
--   2. Put the same email in the line marked below.
--   3. Run this file in Dashboard → SQL Editor.
--
-- Safe to run again: it promotes the existing profile instead of failing.
-- ============================================

INSERT INTO public.users (id, email, full_name, title_prefix, role, is_active)
SELECT id, email, 'System Administrator', NULL, 'admin', true
FROM auth.users
WHERE email = 'admin@unischeduler.com'   -- <-- change this to the admin's email
ON CONFLICT (id) DO UPDATE
    SET role = 'admin', is_active = true;

-- Should list exactly the admin you just created
SELECT id, email, full_name, role, is_active FROM public.users WHERE role = 'admin';
