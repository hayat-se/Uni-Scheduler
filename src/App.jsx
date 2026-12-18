import { lazy, Suspense } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './contexts/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import PublicRoute from './components/PublicRoute'
import LoadingSpinner from './components/LoadingSpinner'

// Auth Pages
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import RoleSelectPage from './pages/auth/RoleSelectPage'
import PendingApprovalPage from './pages/auth/PendingApprovalPage'

// Admin Pages
import AdminLayout from './layouts/AdminLayout'
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'))
const DepartmentsPage = lazy(() => import('./pages/admin/DepartmentsPage'))
const UsersPage = lazy(() => import('./pages/admin/UsersPage'))
const AdminApprovalsPage = lazy(() => import('./pages/admin/ApprovalsPage'))
const ActivityLogPage = lazy(() => import('./pages/admin/ActivityLogPage'))

// HOD Pages
import HODLayout from './layouts/HODLayout'
const HODDashboard = lazy(() => import('./pages/hod/HODDashboard'))
const TimetablePage = lazy(() => import('./pages/hod/TimetablePage'))
const CourseAssignmentPage = lazy(() => import('./pages/hod/CourseAssignmentPage'))
const TeacherProfilesPage = lazy(() => import('./pages/hod/TeacherProfilesPage'))
const HODSettingsPage = lazy(() => import('./pages/hod/HODSettingsPage'))
const ApprovalsPage = lazy(() => import('./pages/hod/ApprovalsPage'))

// Coordinator Pages
import CoordinatorLayout from './layouts/CoordinatorLayout'
const CoordinatorDashboard = lazy(() => import('./pages/coordinator/CoordinatorDashboard'))
const CoordinatorTimetablePage = lazy(() => import('./pages/coordinator/TimetablePage'))
const SemestersPage = lazy(() => import('./pages/coordinator/SemestersPage'))
const SectionsPage = lazy(() => import('./pages/coordinator/SectionsPage'))
const CoursesPage = lazy(() => import('./pages/coordinator/CoursesPage'))
const RoomsPage = lazy(() => import('./pages/coordinator/RoomsPage'))
const TeachersPage = lazy(() => import('./pages/coordinator/TeachersPage'))
const CoordinatorApprovalsPage = lazy(() => import('./pages/coordinator/ApprovalsPage'))
const GroupsPage = lazy(() => import('./pages/coordinator/GroupsPage'))
const LeaveRequestsPage = lazy(() => import('./pages/coordinator/LeaveRequestsPage'))
const CoordinatorMakeupPage = lazy(() => import('./pages/coordinator/MakeupPage'))
const AttendancePage = lazy(() => import('./pages/coordinator/AttendancePage'))
const MissedHoursPage = lazy(() => import('./pages/coordinator/MissedHoursPage'))

// Teacher Pages
import TeacherLayout from './layouts/TeacherLayout'
const TeacherDashboard = lazy(() => import('./pages/teacher/TeacherDashboard'))
const MyTimetablePage = lazy(() => import('./pages/teacher/MyTimetablePage'))
const AvailabilityPage = lazy(() => import('./pages/teacher/AvailabilityPage'))
const LeavePage = lazy(() => import('./pages/teacher/LeavePage'))
const TeacherMakeupPage = lazy(() => import('./pages/teacher/MakeupPage'))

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
        
        <Suspense fallback={<LoadingSpinner fullScreen size="lg" />}>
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
              <Route path="activity" element={<ActivityLogPage />} />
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
              <Route path="groups" element={<GroupsPage />} />
              <Route path="leave" element={<LeaveRequestsPage />} />
              <Route path="makeup" element={<CoordinatorMakeupPage />} />
              <Route path="attendance" element={<AttendancePage />} />
              <Route path="hours" element={<MissedHoursPage />} />
            </Route>
          </Route>

          {/* Teacher Routes */}
          <Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
            <Route path="/teacher" element={<TeacherLayout />}>
              <Route index element={<TeacherDashboard />} />
              <Route path="timetable" element={<MyTimetablePage />} />
              <Route path="availability" element={<AvailabilityPage />} />
              <Route path="leave" element={<LeavePage />} />
              <Route path="makeup" element={<TeacherMakeupPage />} />
            </Route>
          </Route>

          {/* Default redirect */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </AuthProvider>
    </Router>
  )
}

export default App
