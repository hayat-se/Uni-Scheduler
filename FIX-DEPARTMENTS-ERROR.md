# 🔧 Fix "Failed to load departments" Error

This error occurs because the Row-Level Security (RLS) policies are blocking unauthenticated users from viewing departments during registration.

---

## Quick Fix (2 minutes)

### Step 1: Run SQL Fix

1. **Go to Supabase Dashboard**
2. **Click on SQL Editor**
3. **Click "+ New query"**
4. **Copy and paste this SQL:**

```sql
-- Allow anyone to view active departments (needed for registration)
DROP POLICY IF EXISTS "Teachers can view their department" ON departments;

CREATE POLICY "Anyone can view active departments"
    ON departments FOR SELECT
    USING (is_active = true);
```

5. **Click "Run"**
6. ✅ Should see: "Success. No rows returned"

### Step 2: Test Registration Page

1. Go to http://localhost:3000/register
2. ✅ Department dropdown should now load!

---

## What This Does

The original RLS policy only allowed authenticated users to view departments. But during registration, users are **not authenticated yet**, so they couldn't see the department list.

This fix allows **anyone** (including unauthenticated users) to view **active departments only** for the registration dropdown.

---

## Security Note

This is **safe** because:
- ✅ Only shows **active** departments (not deactivated ones)
- ✅ Only allows **viewing** (SELECT), not modifying
- ✅ Doesn't expose sensitive data
- ✅ Standard practice for public registration forms

---

## Alternative Solution: Use Service Role

If you prefer not to make departments public, you can use the service role key (but this is less secure):

### Option A: Create a Public API Endpoint (Recommended for Production)

Create a Supabase Edge Function that uses service role to fetch departments.

### Option B: Keep Current Fix (Recommended for Now)

The current fix is perfectly fine for this use case.

---

## Verify It Works

### Test 1: Registration Page
1. Go to http://localhost:3000/register
2. ✅ Department dropdown should show departments
3. ✅ No error messages

### Test 2: Check in Database
Run this in SQL Editor:
```sql
-- This should return departments (even when not logged in)
SELECT id, name, short_code FROM departments WHERE is_active = true;
```

### Test 3: Complete Registration
1. Fill in the registration form
2. Select a department
3. Click "Register"
4. ✅ Should work without errors

---

## Additional RLS Policies to Check

While we're fixing RLS issues, let's make sure other tables are accessible:

### Run this to verify all policies:

```sql
-- Check all RLS policies
SELECT 
    schemaname,
    tablename,
    policyname,
    permissive,
    cmd
FROM pg_policies 
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
```

---

## Common RLS Issues

### Issue: "Failed to load [table_name]"
**Cause:** RLS policy is too restrictive
**Solution:** Add a policy that allows the required access

### Issue: "Row-level security policy violation"
**Cause:** Trying to access data without proper permissions
**Solution:** Check which role needs access and add appropriate policy

### Issue: "Permission denied for table [table_name]"
**Cause:** RLS is enabled but no policies exist
**Solution:** Add at least one policy for the table

---

## Complete RLS Policy for Departments

Here's the complete set of policies for the departments table:

```sql
-- 1. Anyone can view active departments (for registration)
CREATE POLICY "Anyone can view active departments"
    ON departments FOR SELECT
    USING (is_active = true);

-- 2. Admin can do everything
CREATE POLICY "Admin full access to departments"
    ON departments FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = auth.uid() 
            AND users.role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = auth.uid() 
            AND users.role = 'admin'
        )
    );

-- 3. HOD and Coordinator can view their own department
CREATE POLICY "HOD and Coordinator can view their department"
    ON departments FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = auth.uid() 
            AND users.role IN ('hod', 'coordinator')
            AND users.department_id = departments.id
        )
    );
```

---

## Troubleshooting

### Still seeing "Failed to load departments"?

1. **Check if RLS is enabled:**
   ```sql
   SELECT tablename, rowsecurity 
   FROM pg_tables 
   WHERE schemaname = 'public' 
   AND tablename = 'departments';
   ```
   Should show `rowsecurity = true`

2. **Check if departments exist:**
   ```sql
   SELECT * FROM departments WHERE is_active = true;
   ```
   Should return at least 1 row

3. **Check browser console:**
   - Press F12
   - Go to Console tab
   - Look for detailed error messages

4. **Check Supabase logs:**
   - Go to Dashboard → Logs
   - Look for recent errors

---

## Test All Registration Steps

After fixing, test the complete flow:

1. ✅ Go to /register
2. ✅ Department dropdown loads
3. ✅ Fill in all fields
4. ✅ Click "Register"
5. ✅ See success message
6. ✅ Redirect to login
7. ✅ User appears in Supabase Auth
8. ✅ User appears in users table
9. ✅ User is_active = false

---

## Prevention

To avoid similar issues in the future:

1. **Think about unauthenticated access** when creating RLS policies
2. **Test registration flow** before deploying
3. **Use anon key** (not service role) in frontend
4. **Check browser console** for RLS errors

---

## ✅ Success Checklist

- [ ] Ran the SQL fix
- [ ] Departments dropdown loads on /register
- [ ] No error messages
- [ ] Can complete registration
- [ ] User created successfully

---

**After running the SQL fix, the registration page should work perfectly!** 🎉

**Next:** Make sure to also fix the signup email confirmation issue (see FIX-SIGNUP-ERROR.md)
