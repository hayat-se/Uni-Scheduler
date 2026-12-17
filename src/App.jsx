import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './contexts/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import PublicRoute from './components/PublicRoute'

// Auth Pages
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import RoleSelectPage from './pages/auth/RoleSelectPage'
import PendingApprovalPage from './pages/auth/PendingApprovalPage'

// Admin Pages
import AdminLayout from './layouts/AdminLayout'
import AdminDashboard from './pages/admin/AdminDashboard'
import DepartmentsPage from './pages/admin/DepartmentsPage'
import UsersPage from './pages/admin/UsersPage'
import AdminApprovalsPage from './pages/admin/ApprovalsPage'

// HOD Pages
import HODLayout from './layouts/HODLayout'
import HODDashboard from './pages/hod/HODDashboard'
import TimetablePage from './pages/hod/TimetablePage'
import CourseAssignmentPage from './pages/hod/CourseAssignmentPage'
import TeacherProfilesPage from './pages/hod/TeacherProfilesPage'
import HODSettingsPage from './pages/hod/HODSettingsPage'
import ApprovalsPage from './pages/hod/ApprovalsPage'

// Coordinator Pages
import CoordinatorLayout from './layouts/CoordinatorLayout'
import CoordinatorDashboard from './pages/coordinator/CoordinatorDashboard'
import CoordinatorTimetablePage from './pages/coordinator/TimetablePage'
import SemestersPage from './pages/coordinator/SemestersPage'
import SectionsPage from './pages/coordinator/SectionsPage'
import CoursesPage from './pages/coordinator/CoursesPage'
import RoomsPage from './pages/coordinator/RoomsPage'
import TeachersPage from './pages/coordinator/TeachersPage'
import CoordinatorApprovalsPage from './pages/coordinator/ApprovalsPage'

// Teacher Pages
import TeacherLayout from './layouts/TeacherLayout'
import TeacherDashboard from './pages/teacher/TeacherDashboard'
import MyTimetablePage from './pages/teacher/MyTimetablePage'
import AvailabilityPage from './pages/teacher/AvailabilityPage'

function App() {
  return (
    <Router>
      <AuthProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: {
              background: '#363636',
              color: '#fff',
            },
            success: {
              duration: 3000,
              iconTheme: {
                primary: '#10b981',
                secondary: '#fff',
              },
            },
            error: {
              duration: 4000,
              iconTheme: {
                primary: '#ef4444',
                secondary: '#fff',
              },
            },
          }}
        />
        
        <Routes>
          {/* Public Routes */}
          <Route element={<PublicRoute />}>
            <Route path="/" element={<RoleSelectPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/register/pending" element={<PendingApprovalPage />} />
          </Route>

          {/* Admin Routes */}
          <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboard />} />
              <Route path="departments" element={<DepartmentsPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="approvals" element={<AdminApprovalsPage />} />
            </Route>
          </Route>

          {/* HOD Routes */}
          <Route element={<ProtectedRoute allowedRoles={['hod']} />}>
            <Route path="/hod" element={<HODLayout />}>
              <Route index element={<HODDashboard />} />
              <Route path="timetable" element={<TimetablePage />} />
              <Route path="courses" element={<CourseAssignmentPage />} />
              <Route path="teachers" element={<TeacherProfilesPage />} />
              <Route path="approvals" element={<ApprovalsPage />} />
              <Route path="settings" element={<HODSettingsPage />} />
            </Route>
          </Route>

          {/* Coordinator Routes */}
          <Route element={<ProtectedRoute allowedRoles={['coordinator']} />}>
            <Route path="/coordinator" element={<CoordinatorLayout />}>
              <Route index element={<CoordinatorDashboard />} />
              <Route path="timetable" element={<CoordinatorTimetablePage />} />
              <Route path="approvals" element={<CoordinatorApprovalsPage />} />
              <Route path="semesters" element={<SemestersPage />} />
              <Route path="sections" element={<SectionsPage />} />
              <Route path="courses" element={<CoursesPage />} />
              <Route path="rooms" element={<RoomsPage />} />
              <Route path="teachers" element={<TeachersPage />} />
            </Route>
          </Route>

          {/* Teacher Routes */}
          <Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
            <Route path="/teacher" element={<TeacherLayout />}>
              <Route index element={<TeacherDashboard />} />
              <Route path="timetable" element={<MyTimetablePage />} />
              <Route path="availability" element={<AvailabilityPage />} />
            </Route>
          </Route>

          {/* Default redirect */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </Router>
  )
}

export default App
