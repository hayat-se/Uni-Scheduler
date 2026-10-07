-- ============================================
-- Fix: Allow public access to view departments
-- This allows unauthenticated users to see departments
-- during registration
-- ============================================

-- Drop existing restrictive policy for departments SELECT
DROP POLICY IF EXISTS "Teachers can view their department" ON departments;

-- Create new policy: Allow anyone to view active departments
CREATE POLICY "Anyone can view active departments"
    ON departments FOR SELECT
    USING (is_active = true);

-- Verify the policy was created
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual
FROM pg_policies 
WHERE tablename = 'departments' 
AND policyname = 'Anyone can view active departments';
