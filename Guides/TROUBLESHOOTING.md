# 🔧 Troubleshooting Guide - Common Issues

Quick fixes for common problems you might encounter.

---

## 🚨 Registration Issues

### Issue 1: "Failed to load departments"

**Error:** Department dropdown doesn't load on registration page

**Cause:** RLS policy blocking unauthenticated users

**Fix:**
1. Go to Supabase Dashboard → SQL Editor
2. Run this SQL:
```sql
DROP POLICY IF EXISTS "Teachers can view their department" ON departments;

CREATE POLICY "Anyone can view active departments"
    ON departments FOR SELECT
    USING (is_active = true);
```
3. Refresh registration page

📖 **Detailed guide:** `FIX-DEPARTMENTS-ERROR.md`

---

### Issue 2: "Invalid path specified in request URL"

**Error:** Occurs when clicking "Register" button

**Cause:** Email confirmation is enabled in Supabase

**Fix:**
1. Go to Supabase Dashboard → Authentication → Providers
2. Find "Email" provider
3. Disable "Confirm email" (toggle OFF)
4. Click Save
5. Restart dev server: `npm run dev`

📖 **Detailed guide:** `FIX-SIGNUP-ERROR.md`

---

## 🔐 Authentication Issues

### Issue 3: "Cannot sign in"

**Possible causes:**

**A. User not activated**
- Check: `SELECT * FROM users WHERE email = 'your@email.com';`
- Fix: Set `is_active = true` or activate via Admin portal

**B. Wrong password**
- Fix: Reset password in Supabase Dashboard → Authentication → Users

**C. User doesn't exist in users table**
- Check: User exists in auth.users but not in public.users
- Fix: Run this SQL (replace USER_ID):
```sql
INSERT INTO users (id, email, full_name, role, is_active)
VALUES (
    'USER_ID_FROM_AUTH_USERS',
    'email@example.com',
    'Full Name',
    'admin',
    true
);
```

---

### Issue 4: "Account Pending Activation"

**This is expected behavior!**

Teachers must be activated by Admin:
1. Login as Admin
2. Go to Users page
3. Find the teacher
4. Click "Activate"

---

## 🗄️ Database Issues

### Issue 5: "Missing Supabase environment variables"

**Error:** App won't start

**Fix:**
1. Check if `.env` file exists
2. Make sure it has:
```env
VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```
3. Restart dev server

---

### Issue 6: "Failed to load [table_name]"

**Cause:** RLS policy issue or table doesn't exist

**Fix:**
1. Check if table exists:
```sql
SELECT * FROM [table_name] LIMIT 1;
```

2. Check RLS policies:
```sql
SELECT * FROM pg_policies WHERE tablename = '[table_name]';
```

3. If no policies, add appropriate policy

---

### Issue 7: "Row-level security policy violation"

**Cause:** Trying to access data without permission

**Fix:**
1. Check your role: `SELECT role FROM users WHERE id = auth.uid();`
2. Check RLS policies for that table
3. Add policy if needed

---

## 💻 Development Server Issues

### Issue 8: "Port 3000 already in use"

**Fix (Windows):**
```bash
netstat -ano | findstr :3000
taskkill /PID <PID> /F
```

**Fix (Mac/Linux):**
```bash
lsof -ti:3000 | xargs kill -9
```

---

### Issue 9: "Module not found"

**Cause:** Dependencies not installed

**Fix:**
```bash
rm -rf node_modules
rm package-lock.json
npm install
```

---

### Issue 10: Styles not loading / Tailwind not working

**Fix:**
```bash
# Stop server
# Delete .vite cache
rm -rf node_modules/.vite

# Restart
npm run dev
```

---

## 🎨 UI Issues

### Issue 11: Icons not showing

**Cause:** Lucide React not installed

**Fix:**
```bash
npm install lucide-react
```

---

### Issue 12: Toast notifications not appearing

**Cause:** React Hot Toast not installed

**Fix:**
```bash
npm install react-hot-toast
```

---

## 🔍 Debugging Tips

### Check Browser Console
```
Press F12 → Console tab
Look for red error messages
```

### Check Network Tab
```
Press F12 → Network tab
Look for failed requests (red)
Click on failed request to see details
```

### Check Supabase Logs
```
Dashboard → Logs
Filter by error level
Look for recent errors
```

### Check Terminal Output
```
Look at terminal where npm run dev is running
Check for compilation errors
```

---

## 📊 Verification Queries

Run these in Supabase SQL Editor to verify setup:

### Check if tables exist:
```sql
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public'
ORDER BY table_name;
```

### Check if RLS is enabled:
```sql
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public'
ORDER BY tablename;
```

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
SELECT tablename, policyname, cmd
FROM pg_policies 
WHERE schemaname = 'public'
ORDER BY tablename;
```

---

## 🆘 Still Stuck?

### Step-by-step debugging:

1. **Check browser console** (F12 → Console)
   - What's the exact error message?

2. **Check Supabase logs** (Dashboard → Logs)
   - Any database errors?

3. **Check terminal** (where npm run dev runs)
   - Any compilation errors?

4. **Verify environment variables**
   - Is `.env` file correct?

5. **Verify database setup**
   - Did all SQL scripts run successfully?

6. **Test with fresh data**
   - Try creating a new test user

---

## 📋 Quick Health Check

Run this checklist:

- [ ] Supabase project created
- [ ] All SQL scripts executed
- [ ] `.env` file configured
- [ ] `npm install` completed
- [ ] Dev server running
- [ ] No console errors
- [ ] Departments load on /register
- [ ] Can login as admin
- [ ] Can create departments
- [ ] Can register as teacher
- [ ] Can activate users

---

## 🎯 Common Workflow Issues

### "I can't see the data I just created"

**Possible causes:**
1. RLS policy blocking access
2. Wrong user role
3. Data in different department

**Fix:** Check RLS policies and user role

---

### "Changes not reflecting in UI"

**Fix:**
1. Hard refresh: Ctrl+Shift+R (Windows) or Cmd+Shift+R (Mac)
2. Clear browser cache
3. Check if data actually saved in database

---

### "Getting 401 Unauthorized"

**Cause:** Session expired or invalid token

**Fix:**
1. Logout and login again
2. Check if user is still active
3. Verify Supabase credentials in `.env`

---

## 📞 Getting Help

When asking for help, provide:

1. **Exact error message** (from console)
2. **What you were doing** when error occurred
3. **Browser and version** you're using
4. **Screenshots** of the error
5. **Relevant code** if you made changes

---

## ✅ Prevention Tips

1. **Test after each change** - Don't wait until the end
2. **Commit often** - Save your work to Git
3. **Read error messages** - They usually tell you what's wrong
4. **Check documentation** - Review the guides
5. **Use browser DevTools** - Your best debugging friend

---

**Most issues can be solved by checking the browser console and Supabase logs!** 🔍
