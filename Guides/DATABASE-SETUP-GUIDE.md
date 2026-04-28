# 📊 Database Setup Guide - UniScheduler

## Step-by-Step Instructions

### ✅ Step 1: Open Supabase SQL Editor

1. Go to your Supabase Dashboard: https://supabase.com/dashboard
2. Select your **unischeduler** project
3. Click on **SQL Editor** in the left sidebar (icon looks like `</>`)

---

### ✅ Step 2: Create Database Schema

1. In the SQL Editor, click **"+ New query"**
2. Open the file `database-schema.sql` from this project
3. **Copy ALL the content** from `database-schema.sql`
4. **Paste it** into the Supabase SQL Editor
5. Click **"Run"** button (or press `Ctrl+Enter` / `Cmd+Enter`)
6. ⏳ Wait for execution (should take 5-10 seconds)
7. ✅ You should see: **"Success. No rows returned"**

**What this does:**
- Creates all 20 database tables
- Sets up relationships and foreign keys
- Creates indexes for performance
- Adds triggers for `updated_at` timestamps
- Adds helpful comments to tables

---

### ✅ Step 3: Apply Row-Level Security (RLS) Policies

1. In the SQL Editor, click **"+ New query"** again
2. Open the file `database-rls-policies.sql`
3. **Copy ALL the content** from `database-rls-policies.sql`
4. **Paste it** into the Supabase SQL Editor
5. Click **"Run"** button
6. ⏳ Wait for execution (should take 10-15 seconds)
7. ✅ You should see: **"Success. No rows returned"**

**What this does:**
- Enables Row-Level Security on all tables
- Creates security policies for each role (Admin, HOD, Coordinator, Teacher)
- Ensures users can only access data they're authorized to see
- Protects data at the database level (not just UI)

---

### ✅ Step 4: Insert Seed Data

1. In the SQL Editor, click **"+ New query"** again
2. Open the file `database-seed.sql`
3. **Copy ALL the content** from `database-seed.sql`
4. **Paste it** into the Supabase SQL Editor
5. Click **"Run"** button
6. ✅ You should see: **"Success. No rows returned"**

**What this does:**
- Creates sample departments (Software Engineering, Computer Science)
- Adds sample rooms (classrooms and labs)
- Adds sample courses
- Creates a sample semester (Spring 2026)
- Creates sample sections (BSE 4A, BSE 4B, etc.)
- Sets default configurations

---

### ✅ Step 5: Create First Admin User

**IMPORTANT:** You need to create the first admin user manually.

#### Option A: Using Supabase Dashboard (Recommended)

1. Go to **Authentication** → **Users** in Supabase Dashboard
2. Click **"Add user"** button
3. Select **"Create new user"**
4. Fill in:
   - **Email**: `admin@unischeduler.com` (or your preferred email)
   - **Password**: Create a strong password (save it!)
   - **Auto Confirm User**: ✅ Check this box
5. Click **"Create user"**
6. **Copy the User ID** (UUID) that appears in the users list

#### Option B: Using Your App's Signup Form (Later)

1. Build the signup form first
2. Register as a user
3. Get the UUID from the database
4. Update the role manually

---

### ✅ Step 6: Make First User an Admin

1. Go back to **SQL Editor**
2. Click **"+ New query"**
3. Paste this SQL (replace `YOUR_USER_UUID_HERE` with the actual UUID you copied):

```sql
-- First, insert into users table (extends auth.users)
INSERT INTO users (id, email, full_name, title_prefix, role, is_active)
VALUES (
    'YOUR_USER_UUID_HERE',  -- Replace with actual UUID
    'admin@unischeduler.com',  -- Replace with actual email
    'System Administrator',
    'Mr.',  -- or Ms., Dr., etc.
    'admin',
    true
)
ON CONFLICT (id) DO UPDATE 
SET role = 'admin', is_active = true;
```

4. Click **"Run"**
5. ✅ You should see: **"Success. 1 row affected"**

---

### ✅ Step 7: Verify Everything Works

Run these verification queries one by one:

#### Check Departments
```sql
SELECT * FROM departments;
```
**Expected:** 2 rows (Software Engineering, Computer Science)

#### Check Rooms
```sql
SELECT * FROM rooms;
```
**Expected:** 6 rows (3 classrooms, 3 labs)

#### Check Courses
```sql
SELECT * FROM courses;
```
**Expected:** 10 rows (various courses)

#### Check Semesters
```sql
SELECT * FROM semesters;
```
**Expected:** 1 row (Spring 2026)

#### Check Sections
```sql
SELECT * FROM sections;
```
**Expected:** 4 rows (BSE 4A, 4B, 6A, 6B)

#### Check Admin User
```sql
SELECT id, email, full_name, role, is_active FROM users;
```
**Expected:** 1 row with role = 'admin' and is_active = true

#### Check RLS Policies
```sql
SELECT schemaname, tablename, policyname 
FROM pg_policies 
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
```
**Expected:** Many rows showing all the security policies

---

### ✅ Step 8: Test Database Connection (Optional)

You can test if everything is working by running:

```sql
-- Test: Get all departments (should work for admin)
SELECT * FROM departments;

-- Test: Check if RLS is enabled
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' 
AND rowsecurity = true;
```

---

## 🎉 Success Checklist

After completing all steps, verify:

- [x] All 20 tables created successfully
- [x] RLS policies applied to all tables
- [x] Seed data inserted (departments, rooms, courses, etc.)
- [x] First admin user created and activated
- [x] Admin user has role = 'admin' and is_active = true
- [x] No errors in SQL Editor

---

## 🚨 Troubleshooting

### Error: "relation already exists"
**Solution:** Tables already exist. You can either:
1. Drop all tables and re-run (dangerous - loses data)
2. Skip to the next step

### Error: "permission denied"
**Solution:** Make sure you're using the correct Supabase project and have owner access

### Error: "foreign key constraint"
**Solution:** Make sure you ran `database-schema.sql` BEFORE `database-seed.sql`

### Can't login as admin
**Solution:** 
1. Check if user exists: `SELECT * FROM auth.users;`
2. Check if user is in users table: `SELECT * FROM users;`
3. Make sure `is_active = true` and `role = 'admin'`

---

## 📝 Next Steps

Once database setup is complete, you can move to:

1. ✅ **React Project Setup** - Create the frontend
2. ✅ **Authentication Integration** - Connect Supabase Auth
3. ✅ **Admin Portal** - Build the first portal

---

## 🔐 Important Security Notes

1. **Never commit** your Supabase credentials to Git
2. **Keep your service_role key secret** - it bypasses RLS
3. **Use anon/public key** in your React app
4. **RLS policies protect your data** - even if someone gets your anon key

---

## 📞 Need Help?

If you encounter any issues:
1. Check the Supabase logs (Dashboard → Logs)
2. Verify your SQL syntax
3. Make sure you're in the correct project
4. Check if you have the right permissions

---

**Database setup complete! 🎉**

You're now ready to build the React frontend!
