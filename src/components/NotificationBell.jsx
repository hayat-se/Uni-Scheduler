import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, Mail } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { formatDistanceToNow } from 'date-fns'

const NotificationBell = () => {
  const { user, profile } = useAuth()
  // Email copies of notifications (sent by the send-notification-email function)
  const [emailOn, setEmailOn] = useState(true)
  useEffect(() => { if (profile) setEmailOn(profile.email_notifications !== false) }, [profile])
  const toggleEmail = async () => {
    const next = !emailOn
    setEmailOn(next)
    const { error } = await supabase.from('users').update({ email_notifications: next }).eq('id', user.id)
    if (error) setEmailOn(!next)
  }
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState([])
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  const unreadCount = notifications.filter(n => !n.is_read).length

  useEffect(() => {
    if (!user) return
    fetchNotifications()

    // Realtime subscription
    const channel = supabase
      .channel('notifications')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${user.id}`,
      }, (payload) => {
        setNotifications(prev => [payload.new, ...prev].slice(0, 10))
      })
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [user])

  // Close on outside click
  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const fetchNotifications = async () => {
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', user.id)
      .order('created_at', { ascending: false })
      .limit(10)
    setNotifications(data || [])
  }

  const markAllRead = async () => {
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', user.id)
      .eq('is_read', false)
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
  }

  const markRead = async (id) => {
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
    setNotifications(prev =>
      prev.map(n => n.id === id ? { ...n, is_read: true } : n)
    )
  }

  // Mark as read, then open the page the notification points to (if any)
  const handleOpen = (n) => {
    if (!n.is_read) markRead(n.id)
    if (n.link) {
      setOpen(false)
      navigate(n.link)
    }
  }

  const typeIcon = (type) => {
    const icons = {
      timetable_published: '📅',
      timetable_unpublished: '📅',
      timetable_change: '✏️',
      timetable_change_requested: '📝',
      timetable_change_reviewed: '✅',
      change_approved: '✅',
      change_rejected: '❌',
      course_assigned: '📚',
      course_unassigned: '📚',
      leave_request: '🏖️',
      leave_submitted: '🏖️',
      leave_emergency: '🚑',
      leave_approved: '✅',
      leave_rejected: '❌',
      leave_cancelled: '↩️',
      class_missed: '⛔',
      makeup_assigned: '🔄',
      makeup_requested: '🔄',
      makeup_proposed: '🗓️',
      makeup_scheduled: '🗓️',
      makeup_accepted: '✅',
      makeup_declined: '❌',
      makeup_request_declined: '❌',
      makeup_cancelled: '↩️',
      missed_hours_warning: '⚠️',
      missed_hours_alert: '⚠️',
      missed_hours_critical: '🚨',
      availability_refresh_requested: '🕑',
      account_approved: '👋',
      account_deactivated: '🔒',
      registration_pending: '🧾',
      autonomy_changed: '⚙️',
    }
    return icons[type] || '🔔'
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="relative p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 w-4 h-4 bg-red-500 text-white text-xs rounded-full flex items-center justify-center font-bold">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 lg:right-auto lg:left-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-xl border border-gray-200 z-50">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <h3 className="text-sm font-semibold text-gray-900">Notifications</h3>
            <button onClick={toggleEmail} title={emailOn ? 'Email copies are on' : 'Email copies are off'}
              className={`ml-auto mr-3 text-xs flex items-center px-2 py-1 rounded-md border ${emailOn ? 'border-primary-200 text-primary-700 bg-primary-50' : 'border-gray-200 text-gray-500'}`}>
              <Mail className="w-3.5 h-3.5 mr-1" /> Email {emailOn ? 'on' : 'off'}
            </button>
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="text-xs text-primary-600 hover:text-primary-700 font-medium"
              >
                Mark all read
              </button>
            )}
          </div>

          {/* List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-gray-50">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-500">No notifications yet</p>
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => handleOpen(n)}
                  className={`px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors ${
                    !n.is_read ? 'bg-blue-50' : ''
                  }`}
                >
                  <div className="flex items-start space-x-3">
                    <span className="text-lg flex-shrink-0">{typeIcon(n.type)}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{n.title}</p>
                      <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.body}</p>
                      <p className="text-xs text-gray-400 mt-1">
                        {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                      </p>
                    </div>
                    {!n.is_read && (
                      <div className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0 mt-1" />
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default NotificationBell
