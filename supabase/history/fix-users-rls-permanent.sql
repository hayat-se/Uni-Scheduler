-- ============================================
-- PERMANENT FIX: Users table RLS
-- Run this in Supabase SQL Editor
-- ============================================

-- Step 1: Drop ALL existing policies on users table
DO $$ 
DECLARE r RECORD;
BEGIN
    FOR r IN (
        SELECT policyname FROM pg_policies 
        WHERE tablename = 'users' AND schemaname = 'public'
    ) LOOP
        EXECUTE 'DROP POLICY IF EXISTS ' || quote_ident(r.policyname) || ' ON users';
        RAISE NOTICE 'Dropped: %', r.policyname;
    END LOOP;
END $$;

-- Step 2: Disable RLS on users table entirely
-- We handle access control at the application level
ALTER TABLE users DISABLE ROW LEVEL SECURITY;

-- Step 3: Verify RLS is disabled
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' AND tablename = 'users';
-- Should show: rowsecurity = false

-- Step 4: Verify admin user exists and is correct
SELECT id, email, full_name, role, is_active FROM users;
