-- ============================================
-- FINAL RLS FIX - Run this in Supabase SQL Editor
-- ============================================

-- 1. Drop ALL existing policies on users table
DO $$ 
DECLARE r RECORD;
BEGIN
    FOR r IN (
        SELECT policyname FROM pg_policies 
        WHERE tablename = 'users' AND schemaname = 'public'
    ) LOOP
        EXECUTE 'DROP POLICY IF EXISTS ' || quote_ident(r.policyname) || ' ON users';
    END LOOP;
END $$;

-- 2. Simple policies that CANNOT cause infinite loops

-- Any authenticated user can read ALL users
-- (role-based filtering is handled in the app, not DB)
CREATE POLICY "authenticated_read_users"
    ON users FOR SELECT
    TO authenticated
    USING (true);

-- Users can only update their own row
CREATE POLICY "users_update_own"
    ON users FOR UPDATE
    TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

-- Authenticated users can insert (needed for admin creating users)
CREATE POLICY "authenticated_insert_users"
    ON users FOR INSERT
    TO authenticated
    WITH CHECK (true);

-- Anon can insert (needed for teacher self-registration)
CREATE POLICY "anon_insert_users"
    ON users FOR INSERT
    TO anon
    WITH CHECK (true);

-- 3. Verify policies
SELECT policyname, cmd, roles
FROM pg_policies 
WHERE tablename = 'users'
ORDER BY policyname;

-- 4. Verify your admin user exists
SELECT id, email, full_name, role, is_active FROM users;
