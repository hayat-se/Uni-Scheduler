# 🔍 Diagnostic Checklist - Fix All Issues

Follow these steps IN ORDER to diagnose and fix your issues.

---

## ✅ Step 1: Verify Supabase Configuration

### 1.1 Check Authentication Settings

Go to **Supabase Dashboard → Authentication → URL Configuration**

**Required Settings:**
- [ ] Site URL: `http://localhost:3000`
- [ ] Redirect URLs: `http://localhost:3000/**`

**Click Save after setting these!**

### 1.2 Disable Email Confirmation

Go to **Authentication → Providers → Email**

- [ ] "Confirm email" toggle is **OFF**
- [ ] Click Save

### 1.3 Verify Your Credentials

Go to **Settings → API**

Copy these values:
- Project URL: `https://xxxxx.supabase.co`
- anon/public key: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`

---

## ✅ Step 2: Fix .env File

### 2.1 Check .env File Exists

```bash
# Check if file exists
ls -la .env

# If not, create it
cp .env.example .env
```

### 2.2 Verify .env Content

Open `.env` file and make sure it looks EXACTLY like this:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.your-key-here
```

**Important:**
- ❌ NO spaces around `=`
- ❌ NO quotes around values
- ❌ NO extra lines
- ✅ Replace with YOUR actual values

---

## ✅ Step 3: Reset RLS Policies

### 3.1 Run Complete RLS Reset

Go to **Supabase Dashboard → SQL Editor**

Copy and run the entire content of `reset-rls-policies.sql`:

```sql
-- Drop all existing policies
DO $$ 
DECLARE 
    r RECORD;
BEGIN
    FOR r IN (SELECT policyname FROM pg_policies WHERE tablename = 'departments') LOOP
        EXECUTE 'DROP POLICY IF EXISTS ' || quote_ident(r.policyname) || ' ON departments';
    END LOOP;
END $$;

-- Create new simple policies
CREATE POLICY "allow_public_read_active_departments"
    ON departments FOR SELECT
    TO public
    USING (is_active = true);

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
```

### 3.2 Verify Policies

Run this to check:

```sql
SELECT policyname, cmd FROM pg_policies WHERE tablename = 'departments';
```

Should show 2 policies.

### 3.3 Test Departments Access

```sql
SELECT id, name, short_code FROM departments WHERE is_active = true;
```

Should return your departments.

---

## ✅ Step 4: Restart Development Server

```bash
# Stop the server (Ctrl+C)

# Clear cache
rm -rf node_modules/.vite

# Start again
npm run dev
```

---

## ✅ Step 5: Test in Browser

### 5.1 Check Console for Errors

1. Open http://localhost:3000
2. Press F12 to open DevTools
3. Go to Console tab
4. Look for any errors

**You should see:**
```
Supabase initialized with URL: https://xxxxx.supabase.co
```

### 5.2 Test Login Page

1. Go to http://localhost:3000/login
2. Check console - any errors?
3. Try logging in with admin credentials

**Expected:** Should login successfully

### 5.3 Test Registration Page

1. Go to http://localhost:3000/register
2. Check if department dropdown loads
3. Check console - any errors?

**Expected:** Departments should load in dropdown

---

## 🔍 Debugging - If Still Not Working

### Debug 1: Check Browser Console

Press F12 → Console tab

Look for these specific errors:

**Error: "Failed to load departments"**
- Cause: RLS policy issue
- Fix: Re-run Step 3 (RLS Reset)

**Error: "Invalid path specified in request URL"**
- Cause: Auth configuration issue
- Fix: Re-check Step 1 (Supabase Configuration)

**Error: "Missing Supabase environment variables"**
- Cause: .env file issue
- Fix: Re-check Step 2 (.env File)

### Debug 2: Test Supabase Connection

Open browser console (F12) and paste this:

```javascript
// Test connection
fetch('https://YOUR-PROJECT-ID.supabase.co/rest/v1/departments?is_active=eq.true', {
  headers: {
    'apikey': 'YOUR-ANON-KEY',
    'Authorization': 'Bearer YOUR-ANON-KEY'
  }
})
.then(r => r.json())
.then(data => console.log('Departments:', data))
.catch(err => console.error('Error:', err))
```

Replace YOUR-PROJECT-ID and YOUR-ANON-KEY with your actual values.

**Expected:** Should return array of departments

### Debug 3: Check Network Tab

1. Press F12 → Network tab
2. Reload the page
3. Look for failed requests (red)
4. Click on failed request
5. Check Response tab for error details

---

## 📊 Verification Queries

Run these in Supabase SQL Editor:

### Check if departments exist:
```sql
SELECT * FROM departments;
```

### Check if admin user exists:
```sql
SELECT id, email, role, is_active FROM users WHERE role = 'admin';
```

### Check RLS policies:
```sql
SELECT tablename, policyname, cmd, roles
FROM pg_policies 
WHERE tablename IN ('departments', 'users')
ORDER BY tablename, policyname;
```

### Check if RLS is enabled:
```sql
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' 
AND tablename IN ('departments', 'users');
```

---

## 🎯 Expected Results

After completing all steps:

- ✅ Login page loads without errors
- ✅ Can login as admin
- ✅ Registration page loads
- ✅ Department dropdown shows departments
- ✅ Can register as teacher
- ✅ No console errors
- ✅ No "Invalid path" errors

---

## 🆘 Still Having Issues?

### Provide This Information:

1. **Browser Console Output:**
   - Press F12 → Console
   - Copy ALL error messages

2. **Network Tab:**
   - Press F12 → Network
   - Screenshot of failed requests

3. **Supabase Logs:**
   - Dashboard → Logs
   - Copy recent errors

4. **Your .env file** (hide the actual keys):
   ```
   VITE_SUPABASE_URL=https://xxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ... (present)
   ```

5. **SQL Query Results:**
   ```sql
   SELECT * FROM departments;
   SELECT policyname FROM pg_policies WHERE tablename = 'departments';
   ```

---

## ✅ Final Checklist

Before asking for help, verify:

- [ ] Supabase Auth URL Configuration set correctly
- [ ] Email confirmation disabled
- [ ] .env file has correct credentials (no spaces, no quotes)
- [ ] RLS policies reset and recreated
- [ ] Dev server restarted
- [ ] Browser cache cleared (Ctrl+Shift+R)
- [ ] Checked browser console for errors
- [ ] Checked Supabase logs for errors
- [ ] Departments exist in database
- [ ] Admin user exists and is active

---

**Follow these steps carefully and your issues should be resolved!** 🚀
