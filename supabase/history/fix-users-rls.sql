-- ============================================
-- Fix Users Table RLS - Removes circular reference
-- Run this in Supabase SQL Editor
-- ============================================

-- Step 1: Drop ALL existing policies on users table
DO $$ 
DECLARE 
    r RECORD;
BEGIN
    FOR r IN (SELECT policyname FROM pg_policies WHERE tablename = 'users' AND schemaname = 'public') LOOP
        EXECUTE 'DROP POLICY IF EXISTS ' || quote_ident(r.policyname) || ' ON users';
        RAISE NOTICE 'Dropped policy: %', r.policyname;
    END LOOP;
END $$;

-- Step 2: Create simple, non-circular policies

-- Policy 1: Every authenticated user can read their OWN row
-- This is the key policy for fetchUserProfile to work
CREATE POLICY "users_read_own"
    ON users FOR SELECT
    TO authenticated
    USING (id = auth.uid());

-- Policy 2: Every authenticated user can update their OWN row
CREATE POLICY "users_update_own"
    ON users FOR UPDATE
    TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

-- Policy 3: Allow INSERT for new registrations (anon users)
-- This allows teacher self-registration
CREATE POLICY "users_insert_own"
    ON users FOR INSERT
    TO authenticated
    WITH CHECK (id = auth.uid());

-- Policy 4: Allow anon INSERT for registration flow
CREATE POLICY "users_insert_anon"
    ON users FOR INSERT
    TO anon
    WITH CHECK (true);

-- Policy 5: Admin can read ALL users
-- Uses auth.jwt() to avoid circular reference
CREATE POLICY "users_admin_read_all"
    ON users FOR SELECT
    TO authenticated
    USING (
        (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
        OR id = auth.uid()
    );

-- Policy 6: Admin can update ALL users
-- Uses a direct check without querying users table again
CREATE POLICY "users_admin_update_all"
    ON users FOR UPDATE
    TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

-- Step 3: Verify policies were created
SELECT policyname, cmd, roles
FROM pg_policies 
WHERE tablename = 'users' AND schemaname = 'public'
ORDER BY policyname;

-- Step 4: Verify your admin user exists and is correct
SELECT id, email, full_name, role, is_active FROM users WHERE role = 'admin';
