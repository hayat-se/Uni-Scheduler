import { useNavigate } from 'react-router-dom'
import { Shield, GraduationCap, BookOpen, Users, LogIn, UserPlus } from 'lucide-react'

const roles = [
  {
    key: 'admin',
    title: 'Admin',
    subtitle: 'System Administration',
    description: 'Manage departments, users & system settings',
    icon: Shield,
    bg: 'bg-[#1e3a5f]',
    hover: 'hover:bg-[#16304f]',
    iconBg: 'bg-[#16304f]',
    canRegister: false, // Admin cannot self-register
  },
  {
    key: 'hod',
    title: 'Head of Department',
    subtitle: 'HOD Portal',
    description: 'Review timetables, assign courses & manage staff',
    icon: GraduationCap,
    bg: 'bg-[#2d6a4f]',
    hover: 'hover:bg-[#245a42]',
    iconBg: 'bg-[#245a42]',
    canRegister: true,
    approvalNote: 'Requires Admin approval',
  },
  {
    key: 'coordinator',
    title: 'Coordinator',
    subtitle: 'Scheduling Portal',
    description: 'Create timetables, manage leaves & makeup classes',
    icon: Users,
    bg: 'bg-[#1a4971]',
    hover: 'hover:bg-[#143d60]',
    iconBg: 'bg-[#143d60]',
    canRegister: true,
    approvalNote: 'Requires HOD approval',
  },
  {
    key: 'teacher',
    title: 'Teacher',
    subtitle: 'Faculty Portal',
    description: 'View schedule, submit leave & manage makeup classes',
    icon: BookOpen,
    bg: 'bg-[#0e7490]',
    hover: 'hover:bg-[#0b6278]',
    iconBg: 'bg-[#0b6278]',
    canRegister: true,
    approvalNote: 'Requires Coordinator approval',
  },
]

const RoleSelectPage = () => {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">

      {/* Header */}
      <header className="bg-white border-b border-gray-200 py-4 px-6 flex items-center justify-between shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 bg-primary-600 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">US</span>
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900 leading-tight">UniScheduler</h1>
            <p className="text-xs text-gray-500 leading-tight">University Timetable Management System</p>
          </div>
        </div>
        <p className="text-xs text-gray-400 hidden sm:block">Bahria University · Dept. of Software Engineering</p>
      </header>

      {/* Main */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-12">

        {/* Title */}
        <div className="text-center mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-gray-800">Welcome to UniScheduler</h2>
          <p className="text-gray-500 mt-2 text-sm sm:text-base">
            Select your role to sign in or create an account
          </p>
        </div>

        {/* Role Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 w-full max-w-2xl">
          {roles.map((role) => (
            <div
              key={role.key}
              className={`
                ${role.bg} text-white rounded-xl p-5
                shadow-md transition-all duration-200
              `}
            >
              {/* Icon + Title */}
              <div className="flex items-center space-x-3 mb-3">
                <div className={`${role.iconBg} p-2.5 rounded-lg flex-shrink-0`}>
                  <role.icon className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold leading-tight">{role.title}</h3>
                  <p className="text-xs text-white/70 leading-tight">{role.subtitle}</p>
                </div>
              </div>

              {/* Description */}
              <p className="text-xs text-white/75 mb-4 leading-relaxed">
                {role.description}
              </p>

              {/* Buttons */}
              <div className={`grid ${role.canRegister ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                {/* Sign In */}
                <button
                  onClick={() => navigate(`/login?role=${role.key}`)}
                  className="flex items-center justify-center bg-white/20 hover:bg-white/30 text-white text-sm font-medium px-3 py-2 rounded-lg transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 mr-1.5" />
                  Sign In
                </button>

                {/* Register — only for non-admin roles */}
                {role.canRegister && (
                  <button
                    onClick={() => navigate(`/register?role=${role.key}`)}
                    className="flex items-center justify-center bg-white/10 hover:bg-white/20 border border-white/30 text-white text-sm font-medium px-3 py-2 rounded-lg transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5 mr-1.5" />
                    Register
                  </button>
                )}
              </div>

              {/* Approval note */}
              {role.canRegister && (
                <p className="text-xs text-white/50 mt-2 text-center">
                  ⓘ {role.approvalNote}
                </p>
              )}
            </div>
          ))}
        </div>
      </main>

      {/* Footer */}
      <footer className="py-4 text-center text-xs text-gray-400">
        © 2026 UniScheduler. All rights reserved.
      </footer>
    </div>
  )
}

export default RoleSelectPage
