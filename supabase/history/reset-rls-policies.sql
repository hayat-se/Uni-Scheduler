-- ============================================
-- COMPLETE RLS RESET - Use this if nothing else works
-- ============================================

-- STEP 1: Drop ALL existing policies for departments
DO $$ 
DECLARE 
    r RECORD;
BEGIN
    FOR r IN (SELECT policyname FROM pg_policies WHERE tablename = 'departments') LOOP
        EXECUTE 'DROP POLICY IF EXISTS ' || quote_ident(r.policyname) || ' ON departments';
    END LOOP;
END $$;

-- STEP 2: Create simple, permissive policies

-- Allow anyone to view active departments (for registration)
CREATE POLICY "allow_public_read_active_departments"
    ON departments FOR SELECT
    TO public
    USING (is_active = true);

-- Allow authenticated users with admin role to do everything
CREATE POLICY "allow_admin_all_departments"
    ON departments FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = auth.uid() 
            AND users.role = 'admin'
        )
    );

-- STEP 3: Verify policies were created
SELECT 
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd
FROM pg_policies 
WHERE tablename = 'departments'
ORDER BY policyname;

-- STEP 4: Test if departments are accessible
SELECT id, name, short_code, is_active FROM departments WHERE is_active = true;
