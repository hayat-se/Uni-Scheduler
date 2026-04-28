# 🚀 React Project Setup Guide - UniScheduler

## Prerequisites

Before starting, make sure you have:
- ✅ Node.js (v18 or higher) installed
- ✅ npm or yarn package manager
- ✅ Supabase project created and database setup completed
- ✅ Supabase credentials (URL and anon key)

---

## Step 1: Install Dependencies

Open your terminal in the project directory and run:

```bash
npm install
```

This will install all required packages:
- React & React DOM
- React Router for navigation
- Supabase JS client
- Tailwind CSS for styling
- React Hot Toast for notifications
- Lucide React for icons
- Vite for development server

⏳ **Wait time:** 1-2 minutes

---

## Step 2: Configure Environment Variables

1. **Copy the example environment file:**

```bash
cp .env.example .env
```

2. **Open `.env` file and add your Supabase credentials:**

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key-here
```

**Where to find these:**
- Go to your Supabase Dashboard
- Click on **Settings** (gear icon) → **API**
- Copy **Project URL** → paste as `VITE_SUPABASE_URL`
- Copy **anon/public key** → paste as `VITE_SUPABASE_ANON_KEY`

⚠️ **IMPORTANT:** Never commit the `.env` file to Git!

---

## Step 3: Start Development Server

```bash
npm run dev
```

You should see:

```
  VITE v5.0.11  ready in 500 ms

  ➜  Local:   http://localhost:3000/
  ➜  Network: use --host to expose
  ➜  press h to show help
```

🎉 **Your app is now running!**

Open your browser and go to: **http://localhost:3000**

---

## Step 4: Test the Application

### 4.1 Test Login Page

1. You should see the login page automatically
2. Try logging in with your admin credentials (created in database setup)

**Default Admin Credentials:**
- Email: `admin@unischeduler.com`
- Password: (the password you set during database setup)

### 4.2 Test Teacher Registration

1. Click **"Register as Teacher"** link
2. Fill in the registration form:
   - Full Name: Test Teacher
   - Title: Mr./Ms./Dr.
   - Department: Select from dropdown
   - Email: teacher@test.com
   - Password: test123456
3. Click **"Register"**
4. You should see: "Registration successful! Please wait for admin approval."

### 4.3 Test Admin Portal

After logging in as admin, you should see:
- ✅ Admin Dashboard with statistics
- ✅ Departments page (manage departments)
- ✅ Users page (activate/deactivate users)

---

## Step 5: Activate Test Teacher

1. Login as **Admin**
2. Go to **Users** page
3. Find the teacher you just registered
4. Click **"Activate"** button
5. Logout
6. Login as the teacher
7. You should see the Teacher Portal

---

## Project Structure

```
unischeduler-frontend/
├── src/
│   ├── components/          # Reusable components
│   │   ├── LoadingSpinner.jsx
│   │   ├── ProtectedRoute.jsx
│   │   └── PublicRoute.jsx
│   ├── contexts/            # React contexts
│   │   └── AuthContext.jsx  # Authentication state
│   ├── layouts/             # Layout components
│   │   ├── AdminLayout.jsx
│   │   ├── HODLayout.jsx
│   │   ├── CoordinatorLayout.jsx
│   │   └── TeacherLayout.jsx
│   ├── lib/                 # Utilities
│   │   └── supabase.js      # Supabase client
│   ├── pages/               # Page components
│   │   ├── auth/
│   │   │   ├── LoginPage.jsx
│   │   │   └── RegisterPage.jsx
│   │   ├── admin/
│   │   │   ├── AdminDashboard.jsx
│   │   │   ├── DepartmentsPage.jsx
│   │   │   └── UsersPage.jsx
│   │   ├── hod/
│   │   │   └── HODDashboard.jsx
│   │   ├── coordinator/
│   │   │   └── CoordinatorDashboard.jsx
│   │   └── teacher/
│   │       └── TeacherDashboard.jsx
│   ├── App.jsx              # Main app component
│   ├── main.jsx             # Entry point
│   └── index.css            # Global styles
├── public/                  # Static assets
├── .env                     # Environment variables (DO NOT COMMIT)
├── .env.example             # Example environment file
├── .gitignore               # Git ignore rules
├── index.html               # HTML template
├── package.json             # Dependencies
├── tailwind.config.js       # Tailwind configuration
├── vite.config.js           # Vite configuration
└── postcss.config.js        # PostCSS configuration
```

---

## Available Scripts

### Development
```bash
npm run dev
```
Starts the development server at http://localhost:3000

### Build for Production
```bash
npm run build
```
Creates an optimized production build in the `dist/` folder

### Preview Production Build
```bash
npm run preview
```
Preview the production build locally

### Lint Code
```bash
npm run lint
```
Check code for errors and style issues

---

## Features Implemented ✅

### Authentication System
- ✅ Login page with email/password
- ✅ Teacher self-registration (3-step form)
- ✅ Protected routes based on roles
- ✅ Session management with Supabase Auth
- ✅ Account activation workflow

### Admin Portal
- ✅ Dashboard with statistics
- ✅ Department management (CRUD)
- ✅ User management (activate/deactivate)
- ✅ Role-based access control
- ✅ Search and filter functionality

### UI/UX
- ✅ Responsive design (desktop + tablet)
- ✅ Tailwind CSS styling
- ✅ Loading states
- ✅ Toast notifications
- ✅ Modal dialogs
- ✅ Icon system (Lucide React)

---

## Next Steps

Now that the foundation is complete, you can proceed to:

1. ✅ **Phase 2: HOD Portal** - Build HOD features
2. ✅ **Phase 3: Coordinator Portal** - Build timetable management
3. ✅ **Phase 4: Teacher Portal** - Build teacher features
4. ✅ **Phase 5: Algorithm Engine** - Build auto-generation

---

## Troubleshooting

### Issue: "Missing Supabase environment variables"
**Solution:** Make sure you created the `.env` file and added your Supabase credentials

### Issue: "Failed to load departments/users"
**Solution:** 
1. Check if database tables are created
2. Check if RLS policies are applied
3. Check browser console for errors

### Issue: "Cannot sign in"
**Solution:**
1. Make sure admin user exists in database
2. Check if user is activated (`is_active = true`)
3. Verify Supabase credentials in `.env`

### Issue: Port 3000 already in use
**Solution:** 
```bash
# Kill the process using port 3000
# On Windows:
netstat -ano | findstr :3000
taskkill /PID <PID> /F

# On Mac/Linux:
lsof -ti:3000 | xargs kill -9
```

### Issue: Styles not loading
**Solution:**
```bash
# Rebuild Tailwind CSS
npm run dev
```

---

## Browser Support

- ✅ Chrome (latest 2 versions)
- ✅ Edge (latest 2 versions)
- ✅ Firefox (latest 2 versions)
- ✅ Safari (latest 2 versions)

---

## Security Notes

1. **Never commit `.env` file** - It contains sensitive credentials
2. **Use anon key in frontend** - Never use service_role key in React
3. **RLS policies protect data** - Even if someone gets your anon key
4. **HTTPS only in production** - Always use HTTPS for production

---

## Performance Tips

1. **Lazy load routes** - Use React.lazy() for code splitting
2. **Optimize images** - Compress images before uploading
3. **Use production build** - Always use `npm run build` for production
4. **Enable caching** - Configure proper cache headers

---

## Deployment (Coming Soon)

We'll deploy to Vercel in Phase 12. For now, focus on development.

---

## 🎉 Congratulations!

You've successfully set up the React frontend with:
- ✅ Authentication system
- ✅ Admin portal
- ✅ Role-based routing
- ✅ Database integration
- ✅ Beautiful UI

**Ready to build more features!** 🚀
