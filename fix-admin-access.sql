-- ============================================
-- Simplest possible RLS fix - works for all roles
-- Run this AFTER fix-users-rls.sql
-- ============================================

-- Drop all policies again cleanly
DO $$ 
DECLARE 
    r RECORD;
BEGIN
    FOR r IN (SELECT policyname FROM pg_policies WHERE tablename = 'users' AND schemaname = 'public') LOOP
        EXECUTE 'DROP POLICY IF EXISTS ' || quote_ident(r.policyname) || ' ON users';
    END LOOP;
END $$;

-- Single simple policy: authenticated users can see their own row
-- This is all we need for the app to work
CREATE POLICY "authenticated_users_own_row"
    ON users FOR ALL
    TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

-- Allow anon to insert (for registration)
CREATE POLICY "anon_can_register"
    ON users FOR INSERT
    TO anon
    WITH CHECK (true);

-- Allow authenticated users to read ALL users in same department
-- (needed for admin, hod, coordinator to see other users)
CREATE POLICY "read_same_department_users"
    ON users FOR SELECT
    TO authenticated
    USING (
        id = auth.uid()
        OR department_id = (SELECT department_id FROM users WHERE id = auth.uid())
        OR (SELECT role FROM users WHERE id = auth.uid()) = 'admin'
    );

-- Verify
SELECT policyname, cmd FROM pg_policies WHERE tablename = 'users';

-- Test: Check your admin user
SELECT id, email, role, is_active FROM users;
