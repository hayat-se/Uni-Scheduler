# 🎓 UniScheduler - University Timetable Management System

A comprehensive web-based timetable management system for universities, featuring automated scheduling, conflict detection, leave management, and real-time notifications.

## 📋 Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [User Roles](#user-roles)
- [Development Roadmap](#development-roadmap)
- [Documentation](#documentation)

---

## 🎯 Overview

UniScheduler eliminates the inefficiencies of manual timetable scheduling by providing:
- **Automated timetable generation** with real-time conflict detection
- **Role-based portals** for Admin, HOD, Coordinator, and Teacher
- **Leave management** and makeup class coordination workflows
- **Real-time notifications** and email reminders
- **PDF timetable export** matching institutional format standards

**Pilot Client:** Bahria University, Department of Software Engineering

---

## ✨ Features

### Core Features (V1)
- ✅ **Smart Auto-Generation Engine** - Genetic Algorithm generates conflict-free timetables in <30 seconds
- ✅ **Real-Time Conflict Detection** - Instant validation of teacher, room, and section conflicts
- ✅ **Role-Based Portals** - Separate interfaces for Admin, HOD, Coordinator, and Teacher
- ✅ **Leave & Makeup Workflow** - Complete leave request and makeup class management
- ✅ **Teacher Hours Monitoring** - Track missed hours with configurable alert thresholds
- ✅ **Automated Notifications** - In-app and email notifications for all key events
- ✅ **PDF Export** - Export timetables in institutional format

### Scheduling Rules
- **Lab courses:** 3 consecutive 55-minute slots on a single day
- **Theory 2 CH:** 2 consecutive slots on a single day
- **Theory 3 CH:** Split across two days (1 slot + 2 consecutive slots)
- **Jumma Break:** Friday 12:30 PM - 2:30 PM (no classes)
- **Special Groups:** Support for prerequisite and special course groups (10-25 students)

---

## 🛠 Tech Stack

### Frontend
- **React 18** - UI library
- **Vite** - Build tool and dev server
- **Tailwind CSS** - Utility-first CSS framework
- **React Router** - Client-side routing
- **Lucide React** - Icon library
- **React Hot Toast** - Toast notifications

### Backend & Database
- **Supabase** - Backend-as-a-Service
  - PostgreSQL database
  - Authentication (JWT)
  - Row-Level Security (RLS)
  - Realtime subscriptions
  - Edge Functions

### Algorithm Engine (Coming in Phase 4)
- **Python FastAPI** - REST API framework
- **Genetic Algorithm** - Timetable optimization
- **Render.com** - Hosting (free tier)

### Email & PDF
- **Resend.com** - Email delivery (3,000/month free)
- **jsPDF** - PDF generation

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v18 or higher)
- npm or yarn
- Supabase account
- Git

### Installation

#### 1. Clone the Repository
```bash
git clone https://github.com/yourusername/unischeduler.git
cd unischeduler
```

#### 2. Database Setup
Follow the detailed guide in `DATABASE-SETUP-GUIDE.md`:

```bash
# 1. Create Supabase project
# 2. Run database-schema.sql
# 3. Run database-rls-policies.sql
# 4. Run database-seed.sql
# 5. Create first admin user
```

#### 3. Frontend Setup
Follow the detailed guide in `REACT-SETUP-GUIDE.md`:

```bash
# Install dependencies
npm install

# Create .env file
cp .env.example .env

# Add your Supabase credentials to .env
# VITE_SUPABASE_URL=your_url
# VITE_SUPABASE_ANON_KEY=your_key

# Start development server
npm run dev
```

#### 4. Access the Application
Open your browser and go to: **http://localhost:3000**

**Default Admin Login:**
- Email: `admin@unischeduler.com`
- Password: (set during database setup)

---

## 📁 Project Structure

```
unischeduler/
├── database-schema.sql           # Database tables and relationships
├── database-rls-policies.sql     # Row-Level Security policies
├── database-seed.sql             # Initial seed data
├── DATABASE-SETUP-GUIDE.md       # Database setup instructions
├── REACT-SETUP-GUIDE.md          # Frontend setup instructions
├── README.md                     # This file
├── package.json                  # Dependencies
├── .env.example                  # Environment variables template
├── .gitignore                    # Git ignore rules
├── index.html                    # HTML template
├── vite.config.js                # Vite configuration
├── tailwind.config.js            # Tailwind configuration
└── src/
    ├── components/               # Reusable components
    ├── contexts/                 # React contexts (Auth, etc.)
    ├── layouts/                  # Layout components
    ├── lib/                      # Utilities (Supabase client)
    ├── pages/                    # Page components
    │   ├── auth/                 # Login, Register
    │   ├── admin/                # Admin portal pages
    │   ├── hod/                  # HOD portal pages
    │   ├── coordinator/          # Coordinator portal pages
    │   └── teacher/              # Teacher portal pages
    ├── App.jsx                   # Main app component
    ├── main.jsx                  # Entry point
    └── index.css                 # Global styles
```

---

## 👥 User Roles

### 1. Admin (System Administrator)
**Scope:** System-wide

**Capabilities:**
- Create and manage departments
- Activate/deactivate user accounts
- Assign HOD and Coordinator roles
- View system-wide statistics

### 2. HOD (Head of Department)
**Scope:** Department-level

**Capabilities:**
- View complete department timetable
- Review and approve/reject timetable changes
- Assign courses to teachers
- Toggle Coordinator autonomy
- Monitor teacher profiles and missed hours

### 3. Coordinator (Scheduling Manager)
**Scope:** Department-level

**Capabilities:**
- Create and generate timetables (manual or auto)
- Process leave requests
- Arrange makeup classes (Recommended or Manual mode)
- Monitor teacher hours with configurable thresholds
- Send availability refresh requests

### 4. Teacher (Academic Staff)
**Scope:** Personal

**Capabilities:**
- View personal timetable
- Submit leave requests (Planned or Emergency)
- Accept or decline makeup class recommendations
- Request makeup slots
- View missed hours warnings

---

## 🗓 Development Roadmap

### ✅ Phase 1: Foundation & Setup (COMPLETED)
- [x] Database schema with 20+ tables
- [x] Row-Level Security policies
- [x] React project setup
- [x] Authentication system
- [x] Admin portal (Dashboard, Departments, Users)

### 🚧 Phase 2: HOD Portal (Week 8)
- [ ] Timetable review and approval
- [ ] Coordinator autonomy toggle
- [ ] Course assignment to teachers
- [ ] Teacher profile management

### 📅 Phase 3: Core Timetable Infrastructure (Week 4-5)
- [ ] Timetable grid component
- [ ] Real-time conflict detection
- [ ] Conflict heatmap
- [ ] Manual timetable creation

### 📅 Phase 4: Algorithm Engine (Week 6-7)
- [ ] FastAPI setup
- [ ] Genetic Algorithm implementation
- [ ] Hard constraint validation
- [ ] Soft constraint optimization
- [ ] Frontend integration

### 📅 Phase 5: Coordinator Portal (Week 10)
- [ ] Leave request management
- [ ] Makeup class management (Recommended + Manual)
- [ ] Teams announcement generator
- [ ] Teacher hours monitoring

### 📅 Phase 6: Teacher Portal (Week 9)
- [ ] Teacher registration & onboarding
- [ ] Availability management
- [ ] Personal timetable view
- [ ] Leave requests
- [ ] Makeup class responses

### 📅 Phase 7: Notifications (Week 12)
- [ ] In-app notification system
- [ ] Email notifications (Resend.com)
- [ ] 27 notification triggers

### 📅 Phase 8: PDF Export (Week 13)
- [ ] jsPDF integration
- [ ] Institutional format matching
- [ ] Multi-section export

### 📅 Phase 9: Testing & Polish (Week 14-15)
- [ ] End-to-end testing
- [ ] Bug fixes
- [ ] Performance optimization
- [ ] UI/UX improvements

### 📅 Phase 10: Deployment (Week 16)
- [ ] Vercel deployment (Frontend)
- [ ] Render.com deployment (Algorithm)
- [ ] Documentation
- [ ] Pilot preparation

---

## 📚 Documentation

- **[DATABASE-SETUP-GUIDE.md](./DATABASE-SETUP-GUIDE.md)** - Complete database setup instructions
- **[REACT-SETUP-GUIDE.md](./REACT-SETUP-GUIDE.md)** - Frontend setup and development guide
- **[UniScheduler-SRS-v1-0.docx](./UniScheduler-SRS-v1-0.docx)** - Complete Software Requirements Specification

---

## 🔐 Security

- **Row-Level Security (RLS)** - Database-level access control
- **JWT Authentication** - Secure session management
- **Password Hashing** - bcrypt via Supabase Auth
- **Data Isolation** - Each university has separate Supabase project
- **HTTPS Only** - All communications encrypted

---

## 📊 Performance Targets

- **Timetable Generation:** <30 seconds for full department
- **Conflict Heatmap Update:** <2 seconds
- **Page Load Time:** <3 seconds on standard broadband
- **Concurrent Users:** 50+ per deployment
- **System Uptime:** 99.5% (aligned with Supabase SLA)

---

## 🤝 Contributing

This is a private project for Bahria University pilot. Contributions are currently limited to the development team.

---

## 📄 License

© 2026 UniScheduler. All rights reserved.

This software is proprietary and confidential. Unauthorized copying, distribution, or use is strictly prohibited.

---

## 👨‍💻 Development Team

- **Developers:** Mudassir Zaman & Hayat Nabi
- **Pilot Client:** Bahria University, Dept. of Software Engineering
- **Version:** V1 - Initial Release
- **Date:** April 2026

---

## 📞 Support

For issues or questions:
1. Check the documentation files
2. Review the troubleshooting sections
3. Contact the development team

---

## 🎉 Status

**Current Phase:** Phase 1 Complete ✅

**Next Steps:**
1. Test the Admin portal thoroughly
2. Create test data (departments, users)
3. Begin Phase 2: HOD Portal development

---

**Built with ❤️ for universities**
