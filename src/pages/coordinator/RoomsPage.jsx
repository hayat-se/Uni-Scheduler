import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { Plus, Edit2, Trash2, DoorOpen, Search, X } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'

const RoomsPage = () => {
  const { profile } = useAuth()
  const [rooms, setRooms] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [form, setForm] = useState({ room_number: '', type: 'classroom', capacity: 40 })

  useEffect(() => { if (profile?.department_id) fetchRooms() }, [profile])

  const fetchRooms = async () => {
    try {
      const { data, error } = await supabase.from('rooms').select('*')
        .eq('department_id', profile.department_id).order('room_number')
      if (error) throw error
      setRooms(data || [])
    } catch { toast.error('Failed to load rooms') }
    finally { setLoading(false) }
  }

  const openModal = (room = null) => {
    setEditing(room)
    setForm(room
      ? { room_number: room.room_number, type: room.type, capacity: room.capacity }
      : { room_number: '', type: 'classroom', capacity: 40 })
    setShowModal(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editing) {
        const { error } = await supabase.from('rooms').update(form).eq('id', editing.id)
        if (error) throw error
        toast.success('Room updated!')
      } else {
        const { error } = await supabase.from('rooms')
          .insert([{ ...form, department_id: profile.department_id, is_active: true }])
        if (error) throw error
        toast.success('Room added!')
      }
      setShowModal(false)
      fetchRooms()
    } catch (err) { toast.error(err.message || 'Failed to save') }
    finally { setSaving(false) }
  }

  const handleDelete = async (id) => {
    if (!confirm('Remove this room?')) return
    try {
      const { error } = await supabase.from('rooms').update({ is_active: false }).eq('id', id)
      if (error) throw error
      toast.success('Room removed!')
      fetchRooms()
    } catch { toast.error('Failed to remove') }
  }

  const filtered = rooms.filter(r => {
    const matchSearch = r.room_number.toLowerCase().includes(searchTerm.toLowerCase())
    const matchType = typeFilter === 'all' || r.type === typeFilter
    return matchSearch && matchType
  })

  const classrooms = rooms.filter(r => r.type === 'classroom').length
  const labs = rooms.filter(r => r.type === 'lab').length

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Rooms</h1>
          <p className="text-gray-500 text-sm mt-1">Manage classrooms and labs</p>
        </div>
        <button onClick={() => openModal()} className="btn-primary flex items-center text-sm px-3 py-2 sm:px-4">
          <Plus className="w-4 h-4 sm:mr-2" /><span className="hidden sm:inline">Add Room</span>
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Total', value: rooms.length, color: 'text-gray-700' },
          { label: 'Classrooms', value: classrooms, color: 'text-blue-600' },
          { label: 'Labs', value: labs, color: 'text-orange-600' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-gray-200 p-3 text-center shadow-sm">
            <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input type="text" placeholder="Search rooms..." value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)} className="input-field pl-9 text-sm" />
          </div>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="input-field text-sm">
            <option value="all">All Types</option>
            <option value="classroom">Classrooms</option>
            <option value="lab">Labs</option>
          </select>
        </div>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <DoorOpen className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">No rooms yet</p>
          </div>
        ) : filtered.map(r => (
          <div key={r.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                  r.type === 'lab' ? 'bg-orange-100' : 'bg-blue-100'}`}>
                  <DoorOpen className={`w-5 h-5 ${r.type === 'lab' ? 'text-orange-600' : 'text-blue-600'}`} />
                </div>
                <div>
                  <p className="font-semibold text-gray-900 text-sm">{r.room_number}</p>
                  <div className="flex items-center space-x-2 mt-0.5">
                    <span className={`badge text-xs ${r.type === 'lab' ? 'badge-warning' : 'badge-info'}`}>{r.type}</span>
                    <span className="text-xs text-gray-500">Cap: {r.capacity}</span>
                  </div>
                </div>
              </div>
              <div className="flex space-x-1">
                <button onClick={() => openModal(r)} className="p-1.5 text-primary-600 hover:bg-primary-50 rounded-lg"><Edit2 className="w-4 h-4" /></button>
                <button onClick={() => handleDelete(r.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden sm:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              {['Room', 'Type', 'Capacity', 'Actions'].map(h => (
                <th key={h} className={`px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider ${h === 'Actions' ? 'text-right' : 'text-left'}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {filtered.length === 0 ? (
              <tr><td colSpan="4" className="px-6 py-12 text-center">
                <DoorOpen className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                <p className="text-gray-500">No rooms yet</p>
              </td></tr>
            ) : filtered.map(r => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-6 py-4">
                  <div className="flex items-center space-x-3">
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${r.type === 'lab' ? 'bg-orange-100' : 'bg-blue-100'}`}>
                      <DoorOpen className={`w-4 h-4 ${r.type === 'lab' ? 'text-orange-600' : 'text-blue-600'}`} />
                    </div>
                    <span className="text-sm font-medium text-gray-900">{r.room_number}</span>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <span className={`badge ${r.type === 'lab' ? 'badge-warning' : 'badge-info'}`}>{r.type}</span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{r.capacity} students</td>
                <td className="px-6 py-4 text-right">
                  <button onClick={() => openModal(r)} className="text-primary-600 hover:text-primary-800 mr-3"><Edit2 className="w-4 h-4" /></button>
                  <button onClick={() => handleDelete(r.id)} className="text-red-500 hover:text-red-700"><Trash2 className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-6 py-3 border-t border-gray-100 text-xs text-gray-500">{filtered.length} room{filtered.length !== 1 ? 's' : ''}</div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">{editing ? 'Edit Room' : 'Add Room'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Room Number</label>
                <input type="text" required value={form.room_number}
                  onChange={(e) => setForm({ ...form, room_number: e.target.value })}
                  className="input-field" placeholder="e.g. Room-301 or Lab-401" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Room Type</label>
                <div className="grid grid-cols-2 gap-3">
                  {['classroom', 'lab'].map(type => (
                    <button key={type} type="button"
                      onClick={() => setForm({ ...form, type })}
                      className={`py-2.5 rounded-lg text-sm font-medium border-2 transition-colors capitalize ${
                        form.type === type
                          ? 'border-primary-500 bg-primary-50 text-primary-700'
                          : 'border-gray-200 text-gray-600 hover:border-gray-300'
                      }`}>
                      {type}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Capacity</label>
                <input type="number" required min={1} max={200} value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: parseInt(e.target.value) })}
                  className="input-field" />
              </div>
              <div className="flex space-x-3 pt-2 pb-2">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary disabled:opacity-50">
                  {saving ? 'Saving...' : editing ? 'Update' : 'Add Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default RoomsPage
