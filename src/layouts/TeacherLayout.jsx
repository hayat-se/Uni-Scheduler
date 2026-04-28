import { Outlet } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

const TeacherLayout = () => {
  const { profile } = useAuth()

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-4">Teacher Portal</h1>
        <p className="text-gray-600 mb-6">Welcome, {profile?.title_prefix} {profile?.full_name}</p>
        <Outlet />
      </div>
    </div>
  )
}

export default TeacherLayout
