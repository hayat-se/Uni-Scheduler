# 🔧 Fix "Invalid path specified in request URL" Error

This error occurs during signup because Supabase Auth is trying to send a confirmation email, but the redirect URL is not configured properly.

## Solution: Disable Email Confirmation

Since we're using an admin approval workflow (not email confirmation), we need to disable email confirmation in Supabase.

---

## Step 1: Update Supabase Auth Settings

1. **Go to your Supabase Dashboard**
   - https://supabase.com/dashboard

2. **Navigate to Authentication Settings**
   - Click on **Authentication** in the left sidebar
   - Click on **Providers** tab
   - Scroll down to **Email** provider

3. **Disable Email Confirmation**
   - Find the setting: **"Confirm email"**
   - **Toggle it OFF** (disable it)
   - Click **Save**

---

## Step 2: Update Auth Settings (Optional but Recommended)

While you're in Authentication settings:

1. **Go to Authentication → Settings**

2. **Disable Email Confirmations:**
   - Find **"Enable email confirmations"**
   - **Toggle it OFF**

3. **Set Site URL (Important for production):**
   - Find **"Site URL"**
   - Set it to: `http://localhost:3000` (for development)
   - Later change to your production URL

4. **Add Redirect URLs (Optional):**
   - Find **"Redirect URLs"**
   - Add: `http://localhost:3000/**`
   - This allows any localhost redirect

5. **Click Save**

---

## Step 3: Test Signup Again

1. **Restart your dev server:**
   ```bash
   # Stop the server (Ctrl+C)
   # Start it again
   npm run dev
   ```

2. **Try registering again:**
   - Go to http://localhost:3000/register
   - Fill in the form
   - Click "Register"
   - ✅ Should work now!

---

## Alternative Solution: Manual User Creation

If you still have issues, you can create users manually:

### For Teachers:

1. **Go to Supabase Dashboard → Authentication → Users**
2. **Click "Add user"**
3. **Fill in:**
   - Email: teacher@test.com
   - Password: test123456
   - ✅ Check "Auto Confirm User"
4. **Click "Create user"**
5. **Copy the User ID**

6. **Go to SQL Editor and run:**
   ```sql
   INSERT INTO users (id, email, full_name, title_prefix, role, department_id, is_active)
   VALUES (
       'PASTE_USER_ID_HERE',
       'teacher@test.com',
       'Test Teacher',
       'Mr.',
       'teacher',
       (SELECT id FROM departments WHERE short_code = 'BSE' LIMIT 1),
       false  -- Admin must activate
   );
   ```

---

## Why This Happens

Supabase Auth by default:
1. Sends a confirmation email when users sign up
2. Requires a valid redirect URL for the confirmation link
3. Throws an error if the redirect URL is not configured

Since UniScheduler uses **admin approval** instead of email confirmation, we disable this feature.

---

## Verification

After making these changes, test the signup flow:

1. ✅ Go to /register
2. ✅ Fill in the form
3. ✅ Click "Register"
4. ✅ Should see: "Registration successful! Please wait for admin approval."
5. ✅ Should redirect to login page
6. ✅ Cannot login yet (account not activated)
7. ✅ Admin can activate the account

---

## Security Note

Disabling email confirmation is fine for this use case because:
- ✅ We have admin approval workflow
- ✅ Only teachers can self-register
- ✅ Admin must activate all accounts
- ✅ This is more secure than email confirmation alone

---

## Still Having Issues?

### Check Browser Console:
1. Press F12
2. Go to Console tab
3. Look for error messages
4. Share the error message

### Check Supabase Logs:
1. Go to Supabase Dashboard
2. Click on **Logs** in sidebar
3. Look for recent errors
4. Check what went wrong

### Common Issues:

**Issue: "User already exists"**
- Solution: Use a different email address

**Issue: "Invalid department_id"**
- Solution: Make sure departments exist in database

**Issue: "Failed to create user profile"**
- Solution: Check RLS policies are applied correctly

---

## Quick Test Script

Run this in Supabase SQL Editor to verify everything:

```sql
-- Check if departments exist
SELECT * FROM departments;

-- Check if users table is accessible
SELECT * FROM users;

-- Check RLS policies
SELECT tablename, policyname 
FROM pg_policies 
WHERE schemaname = 'public' 
AND tablename = 'users';
```

---

## ✅ Success Checklist

- [ ] Disabled email confirmation in Supabase
- [ ] Set Site URL to http://localhost:3000
- [ ] Restarted dev server
- [ ] Tested signup - no errors
- [ ] User appears in Supabase Auth Users
- [ ] User appears in users table
- [ ] User is_active = false
- [ ] Admin can activate user

---

**After completing these steps, signup should work perfectly!** 🎉
