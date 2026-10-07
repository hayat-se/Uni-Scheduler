import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import {
  UserCheck, UserX, Clock, CheckCircle,
  Users, Mail, Search
} from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'
import { formatDistanceToNow } from 'date-fns'

const ApprovalsPage = () => {
  const { profile } = useAuth()
  const [pending, setPending] = useState([])
  const [approved, setApproved] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('pending')
  const [searchTerm, setSearchTerm] = useState('')
  const [processing, setProcessing] = useState(null) // userId being processed

  useEffect(() => {
    if (profile?.department_id) fetchUsers()
  }, [profile])

  const fetchUsers = async () => {
    try {
      // HOD approves Coordinators from their department
      const { data, error } = await supabase
        .from('users')
        .select('id, full_name, title_prefix, email, role, is_active, created_at, department_id')
        .eq('department_id', profile.department_id)
        .eq('role', 'coordinator')
        .order('created_at', { ascending: false })

      if (error) throw error

      setPending((data || []).filter(u => !u.is_active))
      setApproved((data || []).filter(u => u.is_active))
    } catch (err) {
      console.error(err)
      toast.error('Failed to load users')
    } finally {
      setLoading(false)
    }
  }

  const handleApprove = async (userId, userName) => {
    setProcessing(userId)
    try {
      const { error } = await supabase
        .from('users')
        .update({ is_active: true })
        .eq('id', userId)

      if (error) throw error

      toast.success(`${userName} approved successfully!`)
      fetchUsers()
    } catch {
      toast.error('Failed to approve user')
    } finally {
      setProcessing(null)
    }
  }

  const handleReject = async (userId, userName) => {
    if (!confirm(`Reject ${userName}'s registration? Their account will be deleted.`)) return
    setProcessing(userId)
    try {
      // Checked and carried out by the database (reject_user function)
      const { error } = await supabase.rpc('reject_user', { target: userId })
      if (error) throw error
      setPending(prev => prev.filter(u => u.id !== userId))
      toast.success(`${userName}'s registration rejected.`)
    } catch (err) {
      console.error('Reject error:', err)
      toast.error(err.message || 'Failed to reject')
    } finally {
      setProcessing(null)
    }
  }

  const handleDeactivate = async (userId, userName) => {
    if (!confirm(`Deactivate ${userName}?`)) return
    setProcessing(userId)
    try {
      const { error } = await supabase
        .from('users')
        .update({ is_active: false })
        .eq('id', userId)

      if (error) throw error

      toast.success(`${userName} deactivated.`)
      fetchUsers()
    } catch {
      toast.error('Failed to deactivate user')
    } finally {
      setProcessing(null)
    }
  }

  const filterList = (list) =>
    list.filter(u =>
      u.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email?.toLowerCase().includes(searchTerm.toLowerCase())
    )

  const UserCard = ({ user, isPending }) => (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        {/* Avatar + Info */}
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-11 h-11 bg-indigo-100 rounded-full flex items-center justify-center flex-shrink-0">
            <span className="text-indigo-700 font-semibold">
              {user.full_name?.charAt(0) || '?'}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 truncate">
              {user.title_prefix} {user.full_name}
            </p>
            <div className="flex items-center text-xs text-gray-500 mt-0.5 space-x-2">
              <Mail className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{user.email}</span>
            </div>
            <div className="flex items-center text-xs text-gray-400 mt-0.5 space-x-2">
              <Clock className="w-3 h-3 flex-shrink-0" />
              <span>
                Registered {formatDistanceToNow(new Date(user.created_at), { addSuffix: true })}
              </span>
            </div>
          </div>
        </div>

        {/* Role badge */}
        <span className="badge badge-warning text-xs flex-shrink-0">
          COORDINATOR
        </span>
      </div>

      {/* Actions */}
      <div className="mt-4 flex items-center space-x-2">
        {isPending ? (
          <>
            <button
              onClick={() => handleApprove(user.id, user.full_name)}
              disabled={processing === user.id}
              className="flex-1 flex items-center justify-center text-sm font-medium text-green-700 bg-green-50 hover:bg-green-100 px-3 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              {processing === user.id ? (
                <div className="w-4 h-4 border-2 border-green-600 border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <UserCheck className="w-4 h-4 mr-1.5" />
                  Approve
                </>
              )}
            </button>
            <button
              onClick={() => handleReject(user.id, user.full_name)}
              disabled={processing === user.id}
              className="flex-1 flex items-center justify-center text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 px-3 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              <UserX className="w-4 h-4 mr-1.5" />
              Reject
            </button>
          </>
        ) : (
          <button
            onClick={() => handleDeactivate(user.id, user.full_name)}
            disabled={processing === user.id}
            className="flex items-center text-sm font-medium text-red-600 hover:text-red-800 transition-colors disabled:opacity-50"
          >
            <UserX className="w-4 h-4 mr-1" />
            Deactivate
          </button>
        )}
      </div>
    </div>
  )

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <LoadingSpinner size="lg" />
    </div>
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Account Approvals</h1>
        <p className="text-gray-500 text-sm mt-1">
          Review and approve Coordinator registrations for your department
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500 font-medium">Pending Approval</p>
              <p className="text-3xl font-bold text-yellow-600 mt-1">{pending.length}</p>
            </div>
            <div className="bg-yellow-50 p-3 rounded-lg">
              <Clock className="w-6 h-6 text-yellow-600" />
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500 font-medium">Active Coordinators</p>
              <p className="text-3xl font-bold text-green-600 mt-1">{approved.length}</p>
            </div>
            <div className="bg-green-50 p-3 rounded-lg">
              <CheckCircle className="w-6 h-6 text-green-600" />
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-1 bg-gray-100 p-1 rounded-xl w-fit">
        <button
          onClick={() => setActiveTab('pending')}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors relative ${
            activeTab === 'pending'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          Pending
          {pending.length > 0 && (
            <span className="ml-1.5 bg-yellow-500 text-white text-xs px-1.5 py-0.5 rounded-full">
              {pending.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('approved')}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            activeTab === 'approved'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          Approved
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
        <input
          type="text"
          placeholder="Search by name or email..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="input-field pl-9 text-sm"
        />
      </div>

      {/* List */}
      {activeTab === 'pending' && (
        <div className="space-y-3">
          {filterList(pending).length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <CheckCircle className="w-12 h-12 text-green-400 mx-auto mb-3" />
              <p className="text-gray-500 font-medium">No pending approvals</p>
              <p className="text-sm text-gray-400 mt-1">
                All coordinator registrations have been reviewed
              </p>
            </div>
          ) : (
            filterList(pending).map(user => (
              <UserCard key={user.id} user={user} isPending={true} />
            ))
          )}
        </div>
      )}

      {activeTab === 'approved' && (
        <div className="space-y-3">
          {filterList(approved).length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <Users className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">No approved coordinators yet</p>
            </div>
          ) : (
            filterList(approved).map(user => (
              <UserCard key={user.id} user={user} isPending={false} />
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default ApprovalsPage
