import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import {
  UserCheck, UserX, Clock, CheckCircle,
  Search, Mail, GraduationCap
} from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'
import { formatDistanceToNow } from 'date-fns'

const AdminApprovalsPage = () => {
  const [pending, setPending] = useState([])
  const [approved, setApproved] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('pending')
  const [searchTerm, setSearchTerm] = useState('')
  const [processing, setProcessing] = useState(null)
  const [deptsMap, setDeptsMap] = useState({})

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      // Admin approves HODs
      const { data: hodUsers, error } = await supabase
        .from('users')
        .select('id, full_name, title_prefix, email, role, is_active, created_at, department_id')
        .eq('role', 'hod')
        .order('created_at', { ascending: false })

      if (error) throw error

      // Fetch departments
      const deptIds = [...new Set((hodUsers || []).map(u => u.department_id).filter(Boolean))]
      let map = {}
      if (deptIds.length > 0) {
        const { data: depts } = await supabase
          .from('departments')
          .select('id, name, short_code')
          .in('id', deptIds)
        ;(depts || []).forEach(d => { map[d.id] = d })
      }
      setDeptsMap(map)

      setPending((hodUsers || []).filter(u => !u.is_active))
      setApproved((hodUsers || []).filter(u => u.is_active))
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
      // Get the user's department_id
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('department_id, role')
        .eq('id', userId)
        .single()

      if (userError) throw userError

      // Activate the user
      const { error: updateError } = await supabase
        .from('users')
        .update({ is_active: true })
        .eq('id', userId)
      
      if (updateError) throw updateError

      // Update the department to link this user as HOD or Coordinator
      if (user.department_id && user.role === 'hod') {
        const { error: deptError } = await supabase
          .from('departments')
          .update({ hod_id: userId })
          .eq('id', user.department_id)
        
        if (deptError) {
          console.error('Failed to update department hod_id:', deptError)
          // Don't throw - user is still approved, just log the error
        }
      } else if (user.department_id && user.role === 'coordinator') {
        const { error: deptError } = await supabase
          .from('departments')
          .update({ coordinator_id: userId })
          .eq('id', user.department_id)
        
        if (deptError) {
          console.error('Failed to update department coordinator_id:', deptError)
          // Don't throw - user is still approved, just log the error
        }
      }

      toast.success(`${userName} approved!`)
      fetchData()
    } catch (err) {
      console.error('Approval error:', err)
      toast.error('Failed to approve')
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
      // Get the user's department_id and role
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('department_id, role')
        .eq('id', userId)
        .single()

      if (userError) throw userError

      // Deactivate the user
      const { error: updateError } = await supabase
        .from('users')
        .update({ is_active: false })
        .eq('id', userId)
      
      if (updateError) throw updateError

      // Remove the user from department if they were HOD or Coordinator
      if (user.department_id && user.role === 'hod') {
        const { error: deptError } = await supabase
          .from('departments')
          .update({ hod_id: null })
          .eq('id', user.department_id)
          .eq('hod_id', userId) // Only clear if this user is the current HOD
        
        if (deptError) {
          console.error('Failed to clear department hod_id:', deptError)
        }
      } else if (user.department_id && user.role === 'coordinator') {
        const { error: deptError } = await supabase
          .from('departments')
          .update({ coordinator_id: null })
          .eq('id', user.department_id)
          .eq('coordinator_id', userId) // Only clear if this user is the current coordinator
        
        if (deptError) {
          console.error('Failed to clear department coordinator_id:', deptError)
        }
      }

      toast.success(`${userName} deactivated.`)
      fetchData()
    } catch (err) {
      console.error('Deactivation error:', err)
      toast.error('Failed to deactivate')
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
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-11 h-11 bg-primary-100 rounded-full flex items-center justify-center flex-shrink-0">
            <span className="text-primary-700 font-semibold">
              {user.full_name?.charAt(0) || '?'}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 truncate">
              {user.title_prefix} {user.full_name}
            </p>
            <div className="flex items-center text-xs text-gray-500 mt-0.5 space-x-1">
              <Mail className="w-3 h-3" />
              <span className="truncate">{user.email}</span>
            </div>
            {user.department_id && deptsMap[user.department_id] && (
              <div className="flex items-center text-xs text-gray-400 mt-0.5 space-x-1">
                <GraduationCap className="w-3 h-3" />
                <span>{deptsMap[user.department_id].name}</span>
              </div>
            )}
            <div className="flex items-center text-xs text-gray-400 mt-0.5 space-x-1">
              <Clock className="w-3 h-3" />
              <span>Registered {formatDistanceToNow(new Date(user.created_at), { addSuffix: true })}</span>
            </div>
          </div>
        </div>
        <span className="badge badge-info text-xs flex-shrink-0">HOD</span>
      </div>

      <div className="mt-4 flex items-center space-x-2">
        {isPending ? (
          <>
            <button
              onClick={() => handleApprove(user.id, user.full_name)}
              disabled={processing === user.id}
              className="flex-1 flex items-center justify-center text-sm font-medium text-green-700 bg-green-50 hover:bg-green-100 px-3 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              {processing === user.id
                ? <div className="w-4 h-4 border-2 border-green-600 border-t-transparent rounded-full animate-spin" />
                : <><UserCheck className="w-4 h-4 mr-1.5" />Approve</>
              }
            </button>
            <button
              onClick={() => handleReject(user.id, user.full_name)}
              disabled={processing === user.id}
              className="flex-1 flex items-center justify-center text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 px-3 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              <UserX className="w-4 h-4 mr-1.5" />Reject
            </button>
          </>
        ) : (
          <button
            onClick={() => handleDeactivate(user.id, user.full_name)}
            disabled={processing === user.id}
            className="flex items-center text-sm font-medium text-red-600 hover:text-red-800 transition-colors disabled:opacity-50"
          >
            <UserX className="w-4 h-4 mr-1" />Deactivate
          </button>
        )}
      </div>
    </div>
  )

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">HOD Approvals</h1>
        <p className="text-gray-500 text-sm mt-1">Review and approve HOD registrations</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500 font-medium">Pending</p>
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
              <p className="text-xs text-gray-500 font-medium">Active HODs</p>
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
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${activeTab === 'pending' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}
        >
          Pending
          {pending.length > 0 && (
            <span className="ml-1.5 bg-yellow-500 text-white text-xs px-1.5 py-0.5 rounded-full">{pending.length}</span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('approved')}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${activeTab === 'approved' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}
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
      <div className="space-y-3">
        {activeTab === 'pending' && (
          filterList(pending).length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <CheckCircle className="w-12 h-12 text-green-400 mx-auto mb-3" />
              <p className="text-gray-500 font-medium">No pending HOD approvals</p>
            </div>
          ) : filterList(pending).map(u => <UserCard key={u.id} user={u} isPending={true} />)
        )}
        {activeTab === 'approved' && (
          filterList(approved).length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <p className="text-gray-500">No approved HODs yet</p>
            </div>
          ) : filterList(approved).map(u => <UserCard key={u.id} user={u} isPending={false} />)
        )}
      </div>
    </div>
  )
}

export default AdminApprovalsPage
