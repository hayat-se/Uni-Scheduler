# ⚡ Quick Start Guide - UniScheduler

Get up and running in 15 minutes!

---

## 🎯 Prerequisites Check

Before starting, verify you have:

```bash
# Check Node.js version (should be v18+)
node --version

# Check npm version
npm --version

# Check if you have Supabase account
# Go to: https://supabase.com
```

---

## 🚀 5-Step Setup

### Step 1: Database Setup (5 minutes)

1. **Create Supabase Project**
   - Go to https://supabase.com/dashboard
   - Click "New Project"
   - Name: `unischeduler`
   - Generate strong password
   - Choose region closest to you
   - Wait 2-3 minutes

2. **Get Credentials**
   - Go to Settings → API
   - Copy **Project URL**
   - Copy **anon/public key**
   - Save these somewhere safe!

3. **Run SQL Scripts**
   - Go to SQL Editor
   - Create new query
   - Copy content from `database-schema.sql`
   - Click Run
   - Repeat for `database-rls-policies.sql`
   - Repeat for `database-seed.sql`

4. **Create Admin User**
   - Go to Authentication → Users
   - Click "Add user"
   - Email: `admin@unischeduler.com`
   - Password: (create strong password)
   - Check "Auto Confirm User"
   - Copy the User ID

5. **Make User Admin**
   - Go to SQL Editor
   - Run this (replace YOUR_USER_ID):
   ```sql
   INSERT INTO users (id, email, full_name, title_prefix, role, is_active)
   VALUES (
       'YOUR_USER_ID',
       'admin@unischeduler.com',
       'System Administrator',
       'Mr.',
       'admin',
       true
   );
   ```

✅ **Database setup complete!**

---

### Step 2: Install Dependencies (2 minutes)

```bash
# Install all packages
npm install
```

Wait for installation to complete...

---

### Step 3: Configure Environment (1 minute)

```bash
# Copy example env file
cp .env.example .env
```

Open `.env` and add your credentials:

```env
VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

---

### Step 4: Start Development Server (1 minute)

```bash
npm run dev
```

You should see:
```
➜  Local:   http://localhost:3000/
```

---

### Step 5: Test Login (1 minute)

1. Open http://localhost:3000
2. Login with:
   - Email: `admin@unischeduler.com`
   - Password: (your admin password)
3. You should see the Admin Dashboard!

---

## 🎉 Success!

You should now see:
- ✅ Admin Dashboard with statistics
- ✅ Departments page
- ✅ Users page
- ✅ Working navigation

---

## 🧪 Quick Test

### Test 1: Create a Department

1. Go to **Departments** page
2. Click **"Add Department"**
3. Name: `Computer Science`
4. Short Code: `BCS`
5. Click **"Create"**
6. ✅ Should see new department in list

### Test 2: Register a Teacher

1. Logout (click Sign Out)
2. Click **"Register as Teacher"**
3. Fill in form:
   - Full Name: `John Doe`
   - Title: `Mr.`
   - Department: `Software Engineering`
   - Email: `teacher@test.com`
   - Password: `test123456`
4. Click **"Register"**
5. ✅ Should see success message

### Test 3: Activate Teacher

1. Login as Admin again
2. Go to **Users** page
3. Find `John Doe`
4. Click **"Activate"**
5. ✅ Status should change to "Active"

### Test 4: Login as Teacher

1. Logout
2. Login with:
   - Email: `teacher@test.com`
   - Password: `test123456`
3. ✅ Should see Teacher Portal

---

## 🐛 Troubleshooting

### Issue: "Missing Supabase environment variables"
**Fix:** Check your `.env` file has correct credentials

### Issue: "Failed to load departments"
**Fix:** Make sure you ran all SQL scripts in Supabase

### Issue: "Cannot sign in"
**Fix:** 
1. Check if admin user exists in database
2. Make sure `is_active = true`
3. Verify password is correct

### Issue: Port 3000 already in use
**Fix:**
```bash
# Windows
netstat -ano | findstr :3000
taskkill /PID <PID> /F

# Mac/Linux
lsof -ti:3000 | xargs kill -9
```

---

## 📚 Next Steps

1. ✅ **Explore Admin Portal**
   - Create more departments
   - Add more test users
   - Familiarize yourself with the UI

2. ✅ **Read Documentation**
   - `README.md` - Project overview
   - `DATABASE-SETUP-GUIDE.md` - Detailed database guide
   - `REACT-SETUP-GUIDE.md` - Detailed frontend guide

3. ✅ **Complete Checklist**
   - Open `PHASE-1-CHECKLIST.md`
   - Check off completed items
   - Test all features

4. ✅ **Start Phase 2**
   - Begin building HOD Portal
   - Follow the roadmap

---

## 💡 Tips

- **Save your work often** - Commit to Git regularly
- **Test as you build** - Don't wait until the end
- **Read error messages** - They usually tell you what's wrong
- **Use browser DevTools** - Check console for errors
- **Ask for help** - If stuck, review documentation

---

## 🎓 Learning Resources

- **React:** https://react.dev
- **Supabase:** https://supabase.com/docs
- **Tailwind CSS:** https://tailwindcss.com/docs
- **React Router:** https://reactrouter.com

---

## ✅ Checklist

- [ ] Database setup complete
- [ ] Admin user created
- [ ] Dependencies installed
- [ ] Environment configured
- [ ] Dev server running
- [ ] Can login as admin
- [ ] Can create departments
- [ ] Can register teachers
- [ ] Can activate users
- [ ] All features working

---

**Total Time:** ~15 minutes

**You're ready to build! 🚀**
