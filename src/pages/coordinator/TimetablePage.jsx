import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { CalendarDays, X, History, CheckCircle, XCircle, Trash2, AlertTriangle, Download, Clock, RefreshCw, ShieldCheck, Undo2, Redo2, Copy, BarChart3, Sparkles, Plus } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import TimetableStats from '../../components/TimetableStats'
import CopyTimetableModal from '../../components/CopyTimetableModal'
import AutoGenerateModal from '../../components/AutoGenerateModal'
import toast from 'react-hot-toast'
import { DAYS, SLOTS, COURSE_COLORS, dayLabel, slotRangeLabel, layoutDay } from '../../lib/timetable'
import { exportTimetablePdf, courseTableRows, pdfDate } from '../../lib/pdfExport'
import { computeSectionStats } from '../../lib/timetableStats'
import { planTimetableCopy } from '../../lib/timetableCopy'

// The columns that describe a class, used to undo, redo and copy it
const SLOT_FIELDS = ['section_id', 'day', 'start_slot', 'end_slot', 'room_id', 'course_assignment_id', 'slot_type']
const pickSlot = (row) => ({ ...Object.fromEntries(SLOT_FIELDS.map(f => [f, row[f]])), is_published: false })

// Undo and redo keep the last 20 operations
const HISTORY_LIMIT = 20

// Slots a course usually takes in one session (as pre-selected in the create form)
const recommendedDuration = (course) =>
  course?.course_type === 'lab' || course?.credit_hours === 1 ? 3 : 2

const TimetablePage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [sections, setSections] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [selectedSection, setSelectedSection] = useState('')
  const [timetableSlots, setTimetableSlots] = useState([])
  const [colorMap, setColorMap] = useState({})
  const [loading, setLoading] = useState(false)
  
  // Modal state
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [courseAssignments, setCourseAssignments] = useState([])
  const [rooms, setRooms] = useState([])
  const [createForm, setCreateForm] = useState({
    course_assignment_id: '',
    room_id: '',
    day: '',
    start_slot: '',
    duration: ''
  })
  const [editForm, setEditForm] = useState({
    slot_id: '',
    course_assignment_id: '',
    room_id: '',
    day: '',
    start_slot: '',
    duration: ''
  })
  const [submitting, setSubmitting] = useState(false)
  const [createAvailabilityWarning, setCreateAvailabilityWarning] = useState(null)
  const [editAvailabilityWarning, setEditAvailabilityWarning] = useState(null)
  
  // Conflict highlighting state
  const [slotConflicts, setSlotConflicts] = useState({}) // { slotId: [array of conflict messages] }
  const [showHeatmap, setShowHeatmap] = useState(false)
  const [heatmapData, setHeatmapData] = useState({}) // { 'monday-1': conflictCount, ... }
  
  // History modal state
  const [showHistoryModal, setShowHistoryModal] = useState(false)
  const [changeHistory, setChangeHistory] = useState([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  
  // Publish/Unpublish state
  const [showPublishWarning, setShowPublishWarning] = useState(false)
  const [publishConflicts, setPublishConflicts] = useState([])
  const [publishing, setPublishing] = useState(false)
  const [isPublished, setIsPublished] = useState(false)

  // Clear All Slots state
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [clearing, setClearing] = useState(false)

  // HOD approval: with autonomy off, changes are sent to the HOD as requests
  const [autonomy, setAutonomy] = useState(true)
  const [pendingChanges, setPendingChanges] = useState([]) // pending requests for the section
  const [pendingModal, setPendingModal] = useState(null)   // request being viewed
  const [withdrawing, setWithdrawing] = useState(false)

  // Statistics: every class of the semester, each with its teacher
  const [semesterSlots, setSemesterSlots] = useState([])
  const [showStats, setShowStats] = useState(true)

  // Undo and redo of changes saved directly (autonomy on)
  const [undoStack, setUndoStack] = useState([])
  const [redoStack, setRedoStack] = useState([])
  const [historyBusy, setHistoryBusy] = useState(false)

  // Copy the timetable to another section
  const [showCopyModal, setShowCopyModal] = useState(false)

  // Auto-generate (genetic algorithm service)
  const [showGenerateModal, setShowGenerateModal] = useState(false)

  // Times the section's teachers marked unavailable: { teacherId: Set of 'monday-3' }
  const [unavailable, setUnavailable] = useState({})

  // Fetch semesters on component mount
  useEffect(() => {
    if (profile?.department_id) {
      fetchSemesters()
    }
  }, [profile])

  // Fetch sections when semester changes
  useEffect(() => {
    if (selectedSemester) {
      fetchSections()
    }
  }, [selectedSemester])

  // Fetch timetable when section changes
  useEffect(() => {
    // Undo and redo belong to one section's timetable
    setUndoStack([])
    setRedoStack([])
    if (selectedSection) {
      fetchTimetable()
      fetchCourseAssignments()
      fetchRooms()
      fetchApprovalState()
    } else {
      // Reset published state when no section is selected
      setIsPublished(false)
    }
  }, [selectedSection])

  // Validate all slots when timetable or course assignments change
  useEffect(() => {
    if (timetableSlots.length > 0 && courseAssignments.length > 0 && rooms.length > 0) {
      validateAllSlots()
    }
  }, [timetableSlots, courseAssignments, rooms])

  // Calculate heatmap data when conflicts change
  useEffect(() => {
    calculateHeatmapData()
  }, [slotConflicts, timetableSlots])

  // Reload the semester's classes for the statistics whenever the timetable changes
  useEffect(() => {
    if (!selectedSection || sections.length === 0) {
      setSemesterSlots([])
      return
    }
    let cancelled = false
    loadValidationContext()
      .then(ctx => { if (!cancelled) setSemesterSlots(ctx.slots) })
      .catch(err => console.error('statistics:', err))
    return () => { cancelled = true }
  }, [timetableSlots, sections])

  // Load the times the section's teachers cannot teach, for the course dropdowns
  useEffect(() => {
    const teacherIds = [...new Set(courseAssignments.map(a => a.teacher_id).filter(Boolean))]
    if (!selectedSemester || teacherIds.length === 0) {
      setUnavailable({})
      return
    }
    let cancelled = false
    supabase
      .from('teacher_availability')
      .select('teacher_id, day, slot_number')
      .eq('semester_id', selectedSemester)
      .eq('is_available', false)
      .in('teacher_id', teacherIds)
      .then(({ data, error }) => {
        if (cancelled || error) return
        const map = {}
        ;(data || []).forEach(r => {
          if (!map[r.teacher_id]) map[r.teacher_id] = new Set()
          map[r.teacher_id].add(`${r.day}-${r.slot_number}`)
        })
        setUnavailable(map)
      })
    return () => { cancelled = true }
  }, [courseAssignments, selectedSemester])

  const fetchSemesters = async () => {
    try {
      const { data, error } = await supabase
        .from('semesters')
        .select('id, name, start_date, end_date')
        .eq('department_id', profile.department_id)
        .order('created_at', { ascending: false })

      if (error) throw error

      setSemesters(data || [])
      // Default to most recent semester
      if (data?.length > 0) {
        setSelectedSemester(data[0].id)
      }
    } catch (err) {
      console.error('fetchSemesters:', err)
      toast.error('Failed to load semesters')
    }
  }

  const fetchSections = async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('sections')
        .select('id, name')
        .eq('semester_id', selectedSemester)
        .order('name')

      if (error) throw error

      setSections(data || [])
      // Default to first section
      if (data?.length > 0) {
        setSelectedSection(data[0].id)
      } else {
        setSelectedSection('')
      }
    } catch (err) {
      console.error('fetchSections:', err)
      toast.error('Failed to load sections')
    } finally {
      setLoading(false)
    }
  }

  const fetchTimetable = async () => {
    if (!selectedSection) {
      setTimetableSlots([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      // Fetch timetable slots for selected section (show all slots, not just published)
      const { data, error } = await supabase
        .from('timetable_slots')
        .select('id, day, start_slot, end_slot, slot_type, is_published, room_id, course_assignment_id, special_group_id')
        .eq('section_id', selectedSection)

      if (error) throw error

      if (!data || data.length === 0) {
        setTimetableSlots([])
        return
      }

      // Fetch rooms separately
      const roomIds = [...new Set(data.map(s => s.room_id).filter(Boolean))]
      let roomsMap = {}
      if (roomIds.length > 0) {
        const { data: rooms } = await supabase
          .from('rooms')
          .select('id, room_number, type')
          .in('id', roomIds)
        ;(rooms || []).forEach(r => { roomsMap[r.id] = r })
      }

      // Fetch course assignments separately
      const assignmentIds = [...new Set(data.map(s => s.course_assignment_id).filter(Boolean))]
      let assignmentsMap = {}
      if (assignmentIds.length > 0) {
        const { data: assignments } = await supabase
          .from('course_assignments')
          .select('id, teacher_id, course_id, special_group_id')
          .in('id', assignmentIds)

        // Fetch teachers and courses
        const teacherIds = [...new Set((assignments || []).map(a => a.teacher_id).filter(Boolean))]
        const courseIds  = [...new Set((assignments || []).map(a => a.course_id).filter(Boolean))]

        let teachersMap = {}
        let coursesMap  = {}
        let groupsMap   = {}

        if (teacherIds.length > 0) {
          const { data: teachers } = await supabase
            .from('users')
            .select('id, full_name, title_prefix')
            .in('id', teacherIds)
          ;(teachers || []).forEach(t => { teachersMap[t.id] = t })
        }

        if (courseIds.length > 0) {
          const { data: courses } = await supabase
            .from('courses')
            .select('id, name, short_code, course_type')
            .in('id', courseIds)
          ;(courses || []).forEach(c => { coursesMap[c.id] = c })
        }

        const groupIds = [...new Set((assignments || []).map(a => a.special_group_id).filter(Boolean))]
        if (groupIds.length > 0) {
          const { data: groups } = await supabase
            .from('special_groups')
            .select('id, name, type')
            .in('id', groupIds)
          ;(groups || []).forEach(g => { groupsMap[g.id] = g })
        }

        ;(assignments || []).forEach(a => {
          assignmentsMap[a.id] = {
            ...a,
            teacher: teachersMap[a.teacher_id] || null,
            course:  coursesMap[a.course_id]   || null,
            group:   groupsMap[a.special_group_id] || null,
          }
        })
      }

      // Enrich slots with nested objects
      const enriched = data.map(s => ({
        ...s,
        room: roomsMap[s.room_id] || null,
        course_assignment: assignmentsMap[s.course_assignment_id] || null,
      }))

      // Build color map for consistent course colors
      const uniqueCodes = [...new Set(enriched.map(s => s.course_assignment?.course?.short_code).filter(Boolean))]
      const map = {}
      uniqueCodes.forEach((c, i) => { map[c] = COURSE_COLORS[i % COURSE_COLORS.length] })
      setColorMap(map)
      setTimetableSlots(enriched)
      
      // Check if timetable is published (if any slot is published, consider the whole timetable published)
      const hasPublishedSlots = enriched.some(s => s.is_published === true)
      setIsPublished(hasPublishedSlots)
    } catch (err) {
      console.error('fetchTimetable:', err)
      toast.error('Failed to load timetable')
      setTimetableSlots([])
      setIsPublished(false)
    } finally {
      setLoading(false)
    }
  }

  // A section's course assignments, each with its course and teacher
  const loadAssignments = async (sectionId) => {
    const { data, error } = await supabase
      .from('course_assignments')
      .select('id, course_id, teacher_id, special_group_id')
      .eq('section_id', sectionId)
    if (error) throw error
    if (!data || data.length === 0) return []

    const courseIds = [...new Set(data.map(a => a.course_id).filter(Boolean))]
    const teacherIds = [...new Set(data.map(a => a.teacher_id).filter(Boolean))]
    const groupIds = [...new Set(data.map(a => a.special_group_id).filter(Boolean))]
    const [coursesRes, teachersRes, groupsRes] = await Promise.all([
      courseIds.length
        ? supabase.from('courses').select('id, name, short_code, credit_hours, course_type').in('id', courseIds)
        : { data: [] },
      teacherIds.length
        ? supabase.from('users').select('id, full_name, title_prefix').in('id', teacherIds)
        : { data: [] },
      groupIds.length
        ? supabase.from('special_groups').select('id, name, type, student_count').in('id', groupIds)
        : { data: [] },
    ])
    if (coursesRes.error) throw coursesRes.error
    if (teachersRes.error) throw teachersRes.error
    if (groupsRes.error) throw groupsRes.error

    const coursesMap = Object.fromEntries((coursesRes.data || []).map(c => [c.id, c]))
    const teachersMap = Object.fromEntries((teachersRes.data || []).map(t => [t.id, t]))
    const groupsMap = Object.fromEntries((groupsRes.data || []).map(g => [g.id, g]))
    return data.map(a => ({
      ...a,
      courses: coursesMap[a.course_id] || null,
      users: teachersMap[a.teacher_id] || null,
      group: groupsMap[a.special_group_id] || null,
    }))
  }

  const fetchCourseAssignments = async () => {
    try {
      setCourseAssignments(await loadAssignments(selectedSection))
    } catch (err) {
      console.error('fetchCourseAssignments error:', err)
      toast.error(`Failed to load course assignments: ${err.message}`)
    }
  }

  const fetchRooms = async () => {
    try {
      const { data, error } = await supabase
        .from('rooms')
        .select('id, room_number, type, capacity')
        .eq('department_id', profile.department_id)
        .eq('is_active', true)
        .order('room_number')

      if (error) throw error

      setRooms(data || [])
    } catch (err) {
      console.error('fetchRooms:', err)
      toast.error('Failed to load rooms')
    }
  }

  // ── HOD approval ────────────────────────────────────────────────────────
  // With Coordinator autonomy off, the database refuses direct edits: each
  // change is saved as a pending request that the HOD approves or rejects.

  const fetchApprovalState = async () => {
    if (!selectedSection || !profile?.department_id) return
    try {
      const [settingsRes, pendingRes] = await Promise.all([
        supabase
          .from('department_settings')
          .select('coordinator_autonomy')
          .eq('department_id', profile.department_id)
          .maybeSingle(),
        supabase
          .from('timetable_changes')
          .select('id, change_type, timetable_slot_id, old_values, new_values, created_at')
          .eq('section_id', selectedSection)
          .eq('status', 'pending')
          .order('created_at'),
      ])
      if (settingsRes.error) throw settingsRes.error
      if (pendingRes.error) throw pendingRes.error
      setAutonomy(!!settingsRes.data?.coordinator_autonomy)
      setPendingChanges(pendingRes.data || [])
    } catch (err) {
      console.error('fetchApprovalState:', err)
    }
  }

  const needsApproval = !autonomy
  const pendingBySlot = Object.fromEntries(
    pendingChanges.filter(c => c.timetable_slot_id).map(c => [c.timetable_slot_id, c])
  )
  const pendingClear = pendingChanges.find(c => c.change_type === 'bulk_delete') || null
  const pendingGenerate = pendingChanges.find(c => c.change_type === 'auto_generate') || null
  // A request that replaces the whole timetable blocks other edits until it is reviewed
  const pendingReplace = pendingClear || pendingGenerate
  const pendingReplaceMessage = pendingClear
    ? 'A request to clear this timetable is waiting for HOD approval'
    : 'A generated timetable for this section is waiting for HOD approval'

  // Requested new classes, shaped like timetable slots so the grid can draw them
  const pendingSlots = pendingChanges
    .filter(c => c.change_type === 'create' && c.new_values?.day)
    .map(c => {
      const v = c.new_values
      const a = courseAssignments.find(x => x.id === v.course_assignment_id)
      return {
        id: `pending-${c.id}`,
        pendingChange: c,
        day: v.day,
        start_slot: v.start_slot,
        end_slot: v.end_slot,
        room_id: v.room_id,
        course_assignment_id: v.course_assignment_id,
        room: rooms.find(r => r.id === v.room_id) || null,
        course_assignment: a ? { ...a, course: a.courses, teacher: a.users } : null,
      }
    })

  // "SDA · Monday 10:30–12:25 · C-201" for a slot's values
  const describeSlotValues = (v) => {
    if (!v) return ''
    const a = courseAssignments.find(x => x.id === v.course_assignment_id)
    const room = rooms.find(r => r.id === v.room_id)
    return [
      a?.courses?.short_code,
      v.day && v.start_slot ? `${dayLabel(v.day)} ${slotRangeLabel(v.start_slot, v.end_slot)}` : null,
      room?.room_number,
    ].filter(Boolean).join(' · ')
  }

  const describeRequest = (change) => {
    const code = (v) => courseAssignments.find(x => x.id === v?.course_assignment_id)?.courses?.short_code || 'a class'
    switch (change.change_type) {
      case 'create': return `add ${code(change.new_values)}`
      case 'update': return `change ${code(change.old_values)}`
      case 'delete': return `remove ${code(change.old_values)}`
      case 'bulk_delete': return 'clear the timetable'
      case 'auto_generate': return `replace the timetable with a generated one (${change.new_values?.slot_count ?? '?'} classes)`
      default: return 'change the timetable'
    }
  }

  // Save a change as a request for the HOD
  const requestChange = async (changeType, slotId, oldValues, newValues) => {
    const change = {
      section_id: selectedSection,
      timetable_slot_id: slotId,
      change_type: changeType,
      old_values: oldValues,
      new_values: newValues,
      changed_by: profile.id,
      status: 'pending',
    }
    const { error } = await supabase.from('timetable_changes').insert([change])
    if (error) {
      if (error.code === '23505') throw new Error('A request for this class is already waiting for HOD approval')
      throw error
    }
    await fetchApprovalState()
  }

  const withdrawRequest = async (change) => {
    setWithdrawing(true)
    try {
      const { data, error } = await supabase
        .from('timetable_changes')
        .delete()
        .eq('id', change.id)
        .eq('status', 'pending')
        .select('id')
      if (error) throw error
      if (!data?.length) {
        toast('The HOD has already reviewed this request')
        await fetchTimetable()
      } else {
        toast.success('Request withdrawn')
      }
      setPendingModal(null)
      await fetchApprovalState()
    } catch (err) {
      console.error('withdrawRequest:', err)
      toast.error(`Failed to withdraw the request: ${err.message}`)
    } finally {
      setWithdrawing(false)
    }
  }

  const refreshApproval = async () => {
    await Promise.all([fetchTimetable(), fetchApprovalState()])
  }

  // A published timetable is read-only
  const ensureEditable = () => {
    if (isPublished) {
      toast.error('This timetable is published. Unpublish it to make changes.')
      return false
    }
    return true
  }

  // Click on a class: show its pending request, or edit it
  const openSlot = (slot) => {
    if (!ensureEditable()) return
    const pending = slot.pendingChange || pendingBySlot[slot.id]
    if (pending) {
      setPendingModal(pending)
      return
    }
    if (pendingReplace) {
      toast.error(pendingReplaceMessage)
      return
    }
    setEditForm({
      slot_id: slot.id,
      course_assignment_id: slot.course_assignment_id,
      room_id: slot.room_id,
      day: slot.day,
      start_slot: slot.start_slot,
      duration: (slot.end_slot - slot.start_slot + 1).toString()
    })
    setShowEditModal(true)
  }

  // Click on an empty cell (or "+" beside group classes): add a class there
  const handleCellClick = (day, slotNum) => {
    if (isFriday12to2(day, slotNum)) return
    if (!ensureEditable()) return
    if (pendingReplace) {
      toast.error(pendingReplaceMessage)
      return
    }
    setCreateForm({
      course_assignment_id: '',
      room_id: '',
      day: day,
      start_slot: slotNum,
      duration: ''
    })
    setShowCreateModal(true)
  }

  const handleCourseChange = (assignmentId) => {
    setCreateForm({ ...createForm, course_assignment_id: assignmentId })
    
    // Auto-populate recommended duration based on credit hours
    const assignment = courseAssignments.find(a => a.id === assignmentId)
    if (assignment?.courses) {
      const creditHours = assignment.courses.credit_hours
      let recommendedDuration = ''
      
      if (creditHours === 1) {
        recommendedDuration = '3' // Lab courses: 3 slots
      } else if (creditHours === 2) {
        recommendedDuration = '2' // 2 CH theory: 2 slots
      } else if (creditHours === 3) {
        recommendedDuration = '2' // 3 CH theory: default to 2 slots (can also be 1)
      }
      
      setCreateForm(prev => ({ ...prev, duration: recommendedDuration }))
    }
  }

  const getDurationOptions = () => {
    const assignment = courseAssignments.find(a => a.id === createForm.course_assignment_id)
    if (!assignment?.courses) return []
    
    const creditHours = assignment.courses.credit_hours
    
    if (creditHours === 1) {
      return [{ value: '3', label: '3 slots (Lab)' }]
    } else if (creditHours === 2) {
      return [{ value: '2', label: '2 slots' }]
    } else if (creditHours === 3) {
      return [
        { value: '1', label: '1 slot' },
        { value: '2', label: '2 slots' }
      ]
    }
    
    return []
  }

  const handleCreateSlot = async (e) => {
    e.preventDefault()
    
    if (!createForm.course_assignment_id || !createForm.room_id || !createForm.duration) {
      toast.error('Please fill in all required fields')
      return
    }

    setSubmitting(true)
    
    try {
      // Get the selected course assignment to extract course info
      const assignment = courseAssignments.find(a => a.id === createForm.course_assignment_id)
      if (!assignment?.courses) {
        throw new Error('Course information not found')
      }

      const course = assignment.courses
      
      // Calculate end_slot from start_slot and duration
      const startSlot = parseInt(createForm.start_slot)
      const duration = parseInt(createForm.duration)
      const endSlot = startSlot + duration - 1

      // Run all validations using master validation function
      const slotData = {
        course_assignment_id: createForm.course_assignment_id,
        room_id: createForm.room_id,
        day: createForm.day,
        start_slot: startSlot,
        end_slot: endSlot
      }

      const validationErrors = await validateSlot(slotData)

      // Requested classes are not in the timetable yet, so check them here
      const clashingRequest = pendingSlots.find(p =>
        p.day === slotData.day && p.start_slot <= endSlot && p.end_slot >= startSlot)
      if (clashingRequest) {
        validationErrors.push(`A requested class (${describeSlotValues(clashingRequest.pendingChange.new_values)}) is already waiting for HOD approval at this time`)
      }

      if (validationErrors.length > 0) {
        // Display all validation errors
        validationErrors.forEach(error => toast.error(error))
        setSubmitting(false)
        return
      }

      // Determine slot_type based on course_type and credit_hours
      // Allowed values: 'theory_1ch', 'theory_2ch', 'theory_3ch', 'lab'
      let slotType = ''
      
      if (course.course_type === 'lab') {
        slotType = 'lab'
      } else if (course.course_type === 'theory') {
        if (course.credit_hours === 1) {
          slotType = 'theory_1ch'
        } else if (course.credit_hours === 2) {
          slotType = 'theory_2ch'
        } else if (course.credit_hours === 3) {
          slotType = 'theory_3ch'
        } else {
          throw new Error(`Unsupported credit hours: ${course.credit_hours}`)
        }
      } else {
        throw new Error(`Unsupported course type: ${course.course_type}`)
      }

      // Prepare slot data for insertion
      const insertData = {
        section_id: selectedSection,
        day: createForm.day,
        start_slot: startSlot,
        end_slot: endSlot,
        room_id: createForm.room_id,
        course_assignment_id: createForm.course_assignment_id,
        slot_type: slotType,
        is_published: false
      }

      const resetCreate = () => {
        setShowCreateModal(false)
        setCreateForm({ course_assignment_id: '', room_id: '', day: '', start_slot: '', duration: '' })
      }

      // Autonomy off: send the new class to the HOD instead of saving it
      if (needsApproval) {
        await requestChange('create', null, null, insertData)
        toast.success('Sent to the HOD for approval')
        resetCreate()
        return
      }

      // Insert into timetable_slots table
      const { data: insertedSlot, error } = await supabase
        .from('timetable_slots')
        .insert([insertData])
        .select()
        .single()

      if (error) throw error

      // Success - refresh the timetable grid
      await fetchTimetable()

      // Log the creation to audit trail (non-blocking) - AFTER refresh so slot exists
      if (insertedSlot) {
        logTimetableChange('create', insertedSlot.id, null, insertData)
        recordOperation({ kind: 'create', slot: { ...pickSlot(insertData), id: insertedSlot.id } })
      }
      
      // Show success toast
      toast.success('Slot created successfully')
      
      // Close modal and reset form
      setShowCreateModal(false)
      setCreateForm({
        course_assignment_id: '',
        room_id: '',
        day: '',
        start_slot: '',
        duration: ''
      })
    } catch (err) {
      console.error('handleCreateSlot error:', err)
      toast.error(`Failed to create slot: ${err.message}`)
      fetchApprovalState() // autonomy may have changed meanwhile
    } finally {
      setSubmitting(false)
    }
  }

  const handleEditCourseChange = (assignmentId) => {
    setEditForm({ ...editForm, course_assignment_id: assignmentId })
    
    // Auto-populate recommended duration based on credit hours
    const assignment = courseAssignments.find(a => a.id === assignmentId)
    if (assignment?.courses) {
      const creditHours = assignment.courses.credit_hours
      let recommendedDuration = ''
      
      if (creditHours === 1) {
        recommendedDuration = '3' // Lab courses: 3 slots
      } else if (creditHours === 2) {
        recommendedDuration = '2' // 2 CH theory: 2 slots
      } else if (creditHours === 3) {
        recommendedDuration = '2' // 3 CH theory: default to 2 slots (can also be 1)
      }
      
      setEditForm(prev => ({ ...prev, duration: recommendedDuration }))
    }
  }

  const getEditDurationOptions = () => {
    const assignment = courseAssignments.find(a => a.id === editForm.course_assignment_id)
    if (!assignment?.courses) return []
    
    const creditHours = assignment.courses.credit_hours
    
    if (creditHours === 1) {
      return [{ value: '3', label: '3 slots (Lab)' }]
    } else if (creditHours === 2) {
      return [{ value: '2', label: '2 slots' }]
    } else if (creditHours === 3) {
      return [
        { value: '1', label: '1 slot' },
        { value: '2', label: '2 slots' }
      ]
    }
    
    return []
  }

  const handleUpdateSlot = async (e) => {
    e.preventDefault()
    
    if (!editForm.course_assignment_id || !editForm.room_id || !editForm.duration) {
      toast.error('Please fill in all required fields')
      return
    }

    setSubmitting(true)
    
    try {
      // Capture old values before updating
      const { data: oldSlot, error: fetchError } = await supabase
        .from('timetable_slots')
        .select('*')
        .eq('id', editForm.slot_id)
        .single()

      if (fetchError) throw fetchError

      // Get the selected course assignment to extract course info
      const assignment = courseAssignments.find(a => a.id === editForm.course_assignment_id)
      if (!assignment?.courses) {
        throw new Error('Course information not found')
      }

      const course = assignment.courses
      
      // Calculate end_slot from start_slot and duration
      const startSlot = parseInt(editForm.start_slot)
      const duration = parseInt(editForm.duration)
      const endSlot = startSlot + duration - 1

      // Run all validations using master validation function (exclude current slot)
      const slotData = {
        course_assignment_id: editForm.course_assignment_id,
        room_id: editForm.room_id,
        day: editForm.day,
        start_slot: startSlot,
        end_slot: endSlot
      }

      const validationErrors = await validateSlot(slotData, editForm.slot_id)

      const clashingRequest = pendingSlots.find(p =>
        p.day === slotData.day && p.start_slot <= endSlot && p.end_slot >= startSlot)
      if (clashingRequest) {
        validationErrors.push(`A requested class (${describeSlotValues(clashingRequest.pendingChange.new_values)}) is already waiting for HOD approval at this time`)
      }

      if (validationErrors.length > 0) {
        // Display all validation errors
        validationErrors.forEach(error => toast.error(error))
        setSubmitting(false)
        return
      }
      
      // Determine slot_type based on course_type and credit_hours
      let slotType = ''
      
      if (course.course_type === 'lab') {
        slotType = 'lab'
      } else if (course.course_type === 'theory') {
        if (course.credit_hours === 1) {
          slotType = 'theory_1ch'
        } else if (course.credit_hours === 2) {
          slotType = 'theory_2ch'
        } else if (course.credit_hours === 3) {
          slotType = 'theory_3ch'
        } else {
          throw new Error(`Unsupported credit hours: ${course.credit_hours}`)
        }
      } else {
        throw new Error(`Unsupported course type: ${course.course_type}`)
      }

      // Prepare update data
      const updateData = {
        day: editForm.day,
        start_slot: startSlot,
        end_slot: endSlot,
        room_id: editForm.room_id,
        course_assignment_id: editForm.course_assignment_id,
        slot_type: slotType
      }

      // Autonomy off: send the change to the HOD instead of saving it
      if (needsApproval) {
        await requestChange('update', editForm.slot_id, oldSlot, updateData)
        toast.success('Sent to the HOD for approval')
        setShowEditModal(false)
        setEditForm({ slot_id: '', course_assignment_id: '', room_id: '', day: '', start_slot: '', duration: '' })
        return
      }

      // Update timetable_slots table
      const { error } = await supabase
        .from('timetable_slots')
        .update(updateData)
        .eq('id', editForm.slot_id)

      if (error) throw error

      // Log the update to audit trail (non-blocking)
      logTimetableChange('update', editForm.slot_id, oldSlot, updateData)
      recordOperation({
        kind: 'update',
        slotId: editForm.slot_id,
        before: pickSlot(oldSlot),
        after: pickSlot({ ...oldSlot, ...updateData }),
      })

      // Success - refresh the timetable grid
      await fetchTimetable()
      
      // Show success toast
      toast.success('Slot updated successfully')
      
      // Close modal and reset form
      setShowEditModal(false)
      setEditForm({
        slot_id: '',
        course_assignment_id: '',
        room_id: '',
        day: '',
        start_slot: '',
        duration: ''
      })
    } catch (err) {
      console.error('handleUpdateSlot error:', err)
      toast.error(`Failed to update slot: ${err.message}`)
      fetchApprovalState()
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteSlot = async () => {
    setSubmitting(true)
    
    try {
      // Capture old values before deleting
      const { data: oldSlot, error: fetchError } = await supabase
        .from('timetable_slots')
        .select('*')
        .eq('id', editForm.slot_id)
        .single()

      if (fetchError) throw fetchError

      // Autonomy off: ask the HOD to remove the class instead
      if (needsApproval) {
        await requestChange('delete', editForm.slot_id, oldSlot, null)
        toast.success('Removal sent to the HOD for approval')
        setShowDeleteConfirm(false)
        setShowEditModal(false)
        setEditForm({ slot_id: '', course_assignment_id: '', room_id: '', day: '', start_slot: '', duration: '' })
        return
      }

      // Log the deletion to audit trail BEFORE deleting (non-blocking)
      // We do this first because after deletion, the foreign key won't exist
      await logTimetableChange('delete', editForm.slot_id, oldSlot, null)

      // Delete from timetable_slots table
      const { error } = await supabase
        .from('timetable_slots')
        .delete()
        .eq('id', editForm.slot_id)

      if (error) throw error
      recordOperation({ kind: 'delete', slot: { ...pickSlot(oldSlot), id: oldSlot.id } })

      // Success - refresh the timetable grid
      await fetchTimetable()
      
      // Show success toast
      toast.success('Slot deleted successfully')
      
      // Close modals and reset form
      setShowDeleteConfirm(false)
      setShowEditModal(false)
      setEditForm({
        slot_id: '',
        course_assignment_id: '',
        room_id: '',
        day: '',
        start_slot: '',
        duration: ''
      })
    } catch (err) {
      console.error('handleDeleteSlot error:', err)
      toast.error(`Failed to delete slot: ${err.message}`)
      fetchApprovalState()
    } finally {
      setSubmitting(false)
    }
  }

  // ── Validation ──────────────────────────────────────────────────────────
  // Every check runs against one snapshot of the selected semester's timetable,
  // loaded with two queries, instead of several queries per check. Clash checks
  // only look at sections of the selected semester, so classes from other
  // semesters cannot cause false clashes.

  const overlaps = (aStart, aEnd, bStart, bEnd) => !(aEnd < bStart || aStart > bEnd)
  const capitalizeDay = (day) => day.charAt(0).toUpperCase() + day.slice(1)
  const slotTimeRange = (slot) => slotRangeLabel(slot.start_slot, slot.end_slot)

  // All slots of the selected semester, each with its teacher and section name
  const loadValidationContext = async () => {
    const sectionIds = sections.map(s => s.id)
    if (sectionIds.length === 0) return { slots: [] }

    const { data: slots, error } = await supabase
      .from('timetable_slots')
      .select('id, day, start_slot, end_slot, room_id, section_id, course_assignment_id, special_group_id')
      .in('section_id', sectionIds)
    if (error) throw error

    const assignmentIds = [...new Set((slots || []).map(s => s.course_assignment_id).filter(Boolean))]
    const teacherByAssignment = {}
    if (assignmentIds.length > 0) {
      const { data: assignments, error: assignmentsError } = await supabase
        .from('course_assignments')
        .select('id, teacher_id')
        .in('id', assignmentIds)
      if (assignmentsError) throw assignmentsError
      ;(assignments || []).forEach(a => { teacherByAssignment[a.id] = a.teacher_id })
    }

    const sectionNames = Object.fromEntries(sections.map(s => [s.id, s.name]))
    return {
      slots: (slots || []).map(s => ({
        ...s,
        teacher_id: teacherByAssignment[s.course_assignment_id] || null,
        section_name: sectionNames[s.section_id],
      })),
    }
  }

  const validateTeacherConflict = (ctx, teacher, teacherId, day, startSlot, endSlot, excludeSlotId = null) => {
    if (!teacherId) return null
    const clash = ctx.slots.find(s =>
      s.id !== excludeSlotId && s.day === day && s.teacher_id === teacherId &&
      overlaps(startSlot, endSlot, s.start_slot, s.end_slot))
    if (!clash) return null
    const teacherName = teacher ? `${teacher.title_prefix} ${teacher.full_name}` : 'Teacher'
    return {
      type: 'teacher_conflict',
      message: `${teacherName} is already scheduled in ${clash.section_name || 'another section'} at ${capitalizeDay(day)} ${slotTimeRange(clash)}`
    }
  }

  const validateRoomConflict = (ctx, roomId, day, startSlot, endSlot, excludeSlotId = null) => {
    const clash = ctx.slots.find(s =>
      s.id !== excludeSlotId && s.day === day && s.room_id === roomId &&
      overlaps(startSlot, endSlot, s.start_slot, s.end_slot))
    if (!clash) return null
    const roomNumber = rooms.find(r => r.id === roomId)?.room_number || 'Room'
    return {
      type: 'room_conflict',
      message: `Room ${roomNumber} is already booked in ${clash.section_name || 'another section'} at ${capitalizeDay(day)} ${slotTimeRange(clash)}`
    }
  }

  // Two classes of a section clash unless both belong to groups, and different ones
  const validateSectionConflict = (ctx, sectionId, groupId, day, startSlot, endSlot, excludeSlotId = null) => {
    const clash = ctx.slots.find(s =>
      s.id !== excludeSlotId && s.section_id === sectionId && s.day === day &&
      overlaps(startSlot, endSlot, s.start_slot, s.end_slot) &&
      !(groupId && s.special_group_id && s.special_group_id !== groupId))
    if (!clash) return null
    const sectionName = sections.find(s => s.id === sectionId)?.name || 'Section'
    return {
      type: 'section_conflict',
      message: groupId && clash.special_group_id
        ? `This group already has a class at ${capitalizeDay(day)} ${slotTimeRange(clash)}`
        : `Section ${sectionName} already has a class at ${capitalizeDay(day)} ${slotTimeRange(clash)}`
    }
  }

  const validateJummaBreak = (day, startSlot, endSlot) => {
    // Check if day is Friday and slot range overlaps with slots 5 or 6 (Jumma Break: 12:30-2:30 PM)
    if (day === 'friday') {
      // Check if the slot range includes slot 5 or 6
      const overlapsJummaBreak = (startSlot <= 6 && endSlot >= 5)
      
      if (overlapsJummaBreak) {
        return {
          type: 'jumma_break_violation',
          message: 'Cannot schedule classes during Jumma Break (Friday 12:30-2:30 PM)'
        }
      }
    }
    
    return null
  }

  const validateLabCourseRules = (course, roomId, startSlot, endSlot, rooms) => {
    // Check if this is a lab course (1 CH, type 'lab')
    if (course.credit_hours === 1 && course.course_type === 'lab') {
      // Rule 1: Must span exactly 3 consecutive time slots
      const slotDuration = endSlot - startSlot + 1
      
      if (slotDuration !== 3) {
        return {
          type: 'lab_course_violation',
          message: 'Lab courses (1 CH) must be exactly 3 consecutive slots on the same day'
        }
      }
      
      // Rule 2: Must be in a lab room
      const selectedRoom = rooms.find(r => r.id === roomId)
      
      if (!selectedRoom || selectedRoom.type !== 'lab') {
        return {
          type: 'lab_course_violation',
          message: 'Lab courses (1 CH) must be scheduled in a lab room'
        }
      }
    }
    
    return null
  }

  const validateTheory2CHRules = (course, startSlot, endSlot) => {
    // Check if this is a 2 CH theory course
    if (course.credit_hours === 2 && course.course_type === 'theory') {
      // Rule: Must span exactly 2 consecutive time slots on the same day
      const slotDuration = endSlot - startSlot + 1
      
      if (slotDuration !== 2) {
        return {
          type: 'theory_2ch_violation',
          message: 'Theory courses (2 CH) must be exactly 2 consecutive slots on the same day'
        }
      }
    }
    
    return null
  }

  const validateTheory3CHRules = (ctx, courseAssignmentId, sectionId, day, startSlot, endSlot, excludeSlotId = null) => {
    const assignment = courseAssignments.find(a => a.id === courseAssignmentId)
    if (!assignment?.courses) return null

    const course = assignment.courses
    if (course.credit_hours !== 3 || course.course_type !== 'theory') return null

    // 3 CH theory is split into a 1-slot and a 2-slot session on different days
    const currentSlotDuration = endSlot - startSlot + 1
    const splitMessage = 'Theory courses (3 CH) must be split: 1 slot on one day and 2 consecutive slots on another day'
    if (currentSlotDuration !== 1 && currentSlotDuration !== 2) {
      return { type: 'theory_3ch_violation', message: splitMessage }
    }

    const existingSlots = ctx.slots.filter(s =>
      s.section_id === sectionId && s.course_assignment_id === courseAssignmentId && s.id !== excludeSlotId)

    // The first session is always allowed; the rule is checked when the second is added
    if (existingSlots.length === 0) return null

    if (existingSlots.length >= 2) {
      return {
        type: 'theory_3ch_violation',
        message: 'Theory courses (3 CH) can only have 2 separate slot entries (1 slot + 2 slots)'
      }
    }

    const existingSlot = existingSlots[0]
    if (existingSlot.day === day) {
      return { type: 'theory_3ch_violation', message: 'Theory courses (3 CH) must be split across different days' }
    }

    const existingDuration = existingSlot.end_slot - existingSlot.start_slot + 1
    const durations = [currentSlotDuration, existingDuration].sort()
    if (durations[0] !== 1 || durations[1] !== 2) {
      return { type: 'theory_3ch_violation', message: splitMessage }
    }
    return null
  }

  // Master validation: returns every broken rule for one slot. Pass `ctx` to
  // reuse a snapshot when validating many slots at once.
  const validateSlot = async (slotData, excludeSlotId = null, ctx = null) => {
    const errors = []
    const { course_assignment_id, room_id, day, start_slot, end_slot } = slotData

    const assignment = courseAssignments.find(a => a.id === course_assignment_id)
    if (!assignment?.courses) {
      errors.push('Course information not found')
      return errors
    }
    const course = assignment.courses

    if (!ctx) {
      try {
        ctx = await loadValidationContext()
      } catch (err) {
        console.error('loadValidationContext:', err)
        return ['Could not load the timetable to check for clashes. Please try again.']
      }
    }

    const checks = [
      validateJummaBreak(day, start_slot, end_slot),
      validateLabCourseRules(course, room_id, start_slot, end_slot, rooms),
      validateTheory2CHRules(course, start_slot, end_slot),
      validateTheory3CHRules(ctx, course_assignment_id, selectedSection, day, start_slot, end_slot, excludeSlotId),
      validateTeacherConflict(ctx, assignment.users, assignment.teacher_id, day, start_slot, end_slot, excludeSlotId),
      validateRoomConflict(ctx, room_id, day, start_slot, end_slot, excludeSlotId),
      validateSectionConflict(ctx, selectedSection, assignment.special_group_id, day, start_slot, end_slot, excludeSlotId),
    ]
    checks.forEach(c => { if (c) errors.push(c.message) })
    return errors
  }

  // Soft constraint: warn (but allow saving) when the teacher marked the time unavailable
  const getAvailabilityWarning = async (assignmentId, day, startSlot, endSlot) => {
    const assignment = courseAssignments.find(a => a.id === assignmentId)
    if (!assignment?.teacher_id || !day || !startSlot || !endSlot || !selectedSemester) return null
    const { data, error } = await supabase
      .from('teacher_availability')
      .select('slot_number')
      .eq('teacher_id', assignment.teacher_id)
      .eq('semester_id', selectedSemester)
      .eq('day', day)
      .eq('is_available', false)
      .gte('slot_number', startSlot)
      .lte('slot_number', endSlot)
      .order('slot_number')
    if (error || !data?.length) return null
    const teacher = assignment.users
    const name = teacher ? `${teacher.title_prefix} ${teacher.full_name}` : 'This teacher'
    const slotsText = data.map(r => `S${r.slot_number}`).join(', ')
    return `${name} has marked ${capitalizeDay(day)} ${slotsText} as unavailable. You can still save this class.`
  }

  // Course dropdown text, marked when the teacher cannot teach at the chosen time
  const courseOptionLabel = (assignment, day, startSlot) => {
    const teacher = [assignment.users?.title_prefix, assignment.users?.full_name].filter(Boolean).join(' ')
    const group = assignment.group ? ` [${assignment.group.name}]` : ''
    const label = `${assignment.courses?.short_code}${group} - ${assignment.courses?.name} (${teacher})`
    const blocked = unavailable[assignment.teacher_id]
    const start = Number(startSlot)
    if (!blocked || !day || !start) return label
    const end = start + recommendedDuration(assignment.courses) - 1
    for (let slot = start; slot <= end; slot++) {
      if (blocked.has(`${day}-${slot}`)) return `${label} — teacher unavailable at this time`
    }
    return label
  }

  // Re-check the teacher's availability whenever the create or edit form changes
  useEffect(() => {
    if (!showCreateModal || !createForm.course_assignment_id || !createForm.duration) {
      setCreateAvailabilityWarning(null)
      return
    }
    let cancelled = false
    const start = parseInt(createForm.start_slot)
    getAvailabilityWarning(createForm.course_assignment_id, createForm.day, start, start + parseInt(createForm.duration) - 1)
      .then(w => { if (!cancelled) setCreateAvailabilityWarning(w) })
    return () => { cancelled = true }
  }, [showCreateModal, createForm.course_assignment_id, createForm.day, createForm.start_slot, createForm.duration])

  useEffect(() => {
    if (!showEditModal || !editForm.course_assignment_id || !editForm.duration) {
      setEditAvailabilityWarning(null)
      return
    }
    let cancelled = false
    const start = parseInt(editForm.start_slot)
    getAvailabilityWarning(editForm.course_assignment_id, editForm.day, start, start + parseInt(editForm.duration) - 1)
      .then(w => { if (!cancelled) setEditAvailabilityWarning(w) })
    return () => { cancelled = true }
  }, [showEditModal, editForm.course_assignment_id, editForm.day, editForm.start_slot, editForm.duration])

  // Audit Trail Logging Function
  const logTimetableChange = async (changeType, slotId, oldValues = null, newValues = null) => {
    try {
      // Don't block the main operation - run asynchronously
      const logData = {
        timetable_slot_id: slotId,
        section_id: selectedSection,
        change_type: changeType,
        old_values: oldValues,
        new_values: newValues,
        changed_by: profile?.id,
        status: 'approved' // A change made directly (autonomy on); requests go through requestChange()
      }

      // Insert audit log record (created_at is auto-generated by database)
      const { error } = await supabase
        .from('timetable_changes')
        .insert([logData])

      if (error) {
        // Log error but don't throw - logging should not block main operation
        console.error('Audit logging error:', error)
        return false
      }
      return true
    } catch (err) {
      // Gracefully handle logging errors without blocking main operation
      console.error('Failed to log timetable change:', err)
      return false
    }
  }

  // Fetch Change History for selected section
  const fetchChangeHistory = async () => {
    if (!selectedSection) return

    setLoadingHistory(true)
    try {
      // Fetch all changes for the selected section
      const { data: changes, error } = await supabase
        .from('timetable_changes')
        .select(`
          id,
          change_type,
          old_values,
          new_values,
          created_at,
          status,
          changed_by,
          timetable_slot_id,
          reviewed_by,
          review_note,
          users:changed_by (full_name, title_prefix),
          reviewer:reviewed_by (full_name, title_prefix)
        `)
        .eq('section_id', selectedSection)
        .order('created_at', { ascending: false })
        .limit(50) // Show last 50 changes

      if (error) throw error

      // Enrich changes with readable information
      const enrichedChanges = await Promise.all((changes || []).map(async (change) => {
        const enriched = { ...change }

        // Get course, teacher, and room info for old_values
        if (change.old_values?.course_assignment_id) {
          const { data: oldAssignment } = await supabase
            .from('course_assignments')
            .select('courses(name, short_code), users!course_assignments_teacher_id_fkey(full_name, title_prefix)')
            .eq('id', change.old_values.course_assignment_id)
            .single()
          enriched.old_course = oldAssignment?.courses
          enriched.old_teacher = oldAssignment?.users
        }

        if (change.old_values?.room_id) {
          const { data: oldRoom } = await supabase
            .from('rooms')
            .select('room_number')
            .eq('id', change.old_values.room_id)
            .single()
          enriched.old_room = oldRoom
        }

        // Get course, teacher, and room info for new_values
        if (change.new_values?.course_assignment_id) {
          const { data: newAssignment } = await supabase
            .from('course_assignments')
            .select('courses(name, short_code), users!course_assignments_teacher_id_fkey(full_name, title_prefix)')
            .eq('id', change.new_values.course_assignment_id)
            .single()
          enriched.new_course = newAssignment?.courses
          enriched.new_teacher = newAssignment?.users
        }

        if (change.new_values?.room_id) {
          const { data: newRoom } = await supabase
            .from('rooms')
            .select('room_number')
            .eq('id', change.new_values.room_id)
            .single()
          enriched.new_room = newRoom
        }

        return enriched
      }))

      setChangeHistory(enrichedChanges)
    } catch (err) {
      console.error('fetchChangeHistory error:', err)
      toast.error('Failed to load change history')
    } finally {
      setLoadingHistory(false)
    }
  }

  // Handle opening history modal
  // Download the section's timetable as an A4 landscape PDF
  const handleExportPdf = async () => {
    const sectionName = sections.find(s => s.id === selectedSection)?.name || 'Section'
    const semester = semesters.find(s => s.id === selectedSemester)
    const semesterName = semester?.name || ''
    const personName = (t) => (t ? `${t.title_prefix || ''} ${t.full_name}`.trim() : '')
    try {
      await exportTimetablePdf({
        title: `Class Timetable: ${sectionName}`,
        details: [
          profile?.department?.name,
          semesterName,
          semester?.start_date ? `${pdfDate(semester.start_date)} to ${pdfDate(semester.end_date)}` : null,
        ],
        status: isPublished ? null : 'DRAFT - NOT PUBLISHED',
        slots: timetableSlots,
        colorKey: (s) => s.course_assignment?.course?.short_code,
        cellLines: (s, { compact }) => {
          const a = s.course_assignment
          const code = a?.course?.short_code
          if (compact) return [a?.group ? `${code} (${a.group.name})` : code, s.room?.room_number]
          return [code, a?.group?.name, personName(a?.teacher), s.room?.room_number]
        },
        table: {
          columns: [
            { header: 'Code', weight: 1 }, { header: 'Course', weight: 3 }, { header: 'For', weight: 1.6 },
            { header: 'Teacher', weight: 2.4 }, { header: 'Room(s)', weight: 1.6 }, { header: 'Periods / week', weight: 1.2 },
          ],
          rows: courseTableRows(timetableSlots, s => ({
            key: s.course_assignment_id,
            code: s.course_assignment?.course?.short_code || '',
            name: s.course_assignment?.course?.name || '',
            group: s.course_assignment?.group?.name || 'Whole section',
            teacher: personName(s.course_assignment?.teacher),
            room: s.room?.room_number,
          })).map(r => [r.code, r.name, r.group, r.teacher, [...r.rooms].join(', '), String(r.hours)]),
        },
        signatures: ['Prepared by (Coordinator)', 'Approved by (Head of Department)'],
        fileName: `${sectionName}_${semesterName}_timetable.pdf`,
      })
    } catch (err) {
      console.error('handleExportPdf:', err)
      toast.error('Failed to export the PDF')
    }
  }

  const handleViewHistory = () => {
    setShowHistoryModal(true)
    fetchChangeHistory()
  }

  // Format change data for display in user-friendly way
  const formatChangeData = (change, isOld = false) => {
    const values = isOld ? change.old_values : change.new_values
    const course = isOld ? change.old_course : change.new_course
    const teacher = isOld ? change.old_teacher : change.new_teacher
    const room = isOld ? change.old_room : change.new_room

    if (!values) return 'No details available'

    const parts = []
    
    // Course name (most important - show first)
    if (course) {
      parts.push(`Course: ${course.short_code} (${course.name})`)
    }
    
    // Day and time (second most important)
    if (values.day) {
      const dayName = values.day.charAt(0).toUpperCase() + values.day.slice(1)
      const timeSlot = values.start_slot && values.end_slot 
        ? `${SLOTS[values.start_slot - 1]?.label} to ${SLOTS[values.end_slot - 1]?.label}`
        : `Slot ${values.start_slot} to ${values.end_slot}`
      parts.push(`Time: ${dayName}, ${timeSlot}`)
    }
    
    // Teacher name
    if (teacher) {
      parts.push(`Teacher: ${teacher.title_prefix} ${teacher.full_name}`)
    }
    
    // Room
    if (room) {
      parts.push(`Room: ${room.room_number}`)
    }
    
    return parts.length > 0 ? parts.join('\n') : 'Details not available'
  }

  // Get a simple description of what changed
  const getChangeDescription = (change) => {
    // Requests sent to the HOD (pending, or reviewed by the HOD)
    if (change.status !== 'approved' || change.reviewed_by) {
      const course = change.new_course || change.old_course
      const what = {
        create: `add ${course?.short_code || 'a class'}`,
        update: `change ${course?.short_code || 'a class'}`,
        delete: `remove ${course?.short_code || 'a class'}`,
        bulk_delete: 'clear the timetable',
        auto_generate: 'replace the timetable with a generated one',
      }[change.change_type]
      if (what) return `Request to ${what}`
    }

    if (change.change_type === 'create') {
      const course = change.new_course
      return course 
        ? `Added ${course.short_code} to the timetable`
        : 'Added a new class to the timetable'
    }
    
    if (change.change_type === 'delete') {
      const course = change.old_course
      return course 
        ? `Removed ${course.short_code} from the timetable`
        : 'Removed a class from the timetable'
    }
    
    if (change.change_type === 'update') {
      const course = change.new_course || change.old_course
      return course 
        ? `Modified ${course.short_code} class details`
        : 'Modified a class in the timetable'
    }
    
    const count = change.new_values?.slot_count ?? change.old_values?.slot_count
    const classes = count != null ? `${count} class${count === 1 ? '' : 'es'}` : 'all classes'

    if (change.change_type === 'publish') return `Published the timetable (${classes})`
    if (change.change_type === 'unpublish') return `Unpublished the timetable (${classes})`
    if (change.change_type === 'bulk_delete') return `Cleared the timetable (${classes} removed)`
    if (change.change_type === 'auto_generate') return `Auto-generated the timetable (${classes})`
    if (change.change_type === 'duplicate') {
      const from = change.new_values?.source_section_name || change.old_values?.source_section_name || 'another section'
      return `Copied the timetable from ${from} (${classes})`
    }

    return 'Made a change to the timetable'
  }

  // Badge label and colour for each kind of history entry
  const CHANGE_BADGES = {
    create:        { label: 'ADDED',       className: 'bg-green-100 text-green-800' },
    update:        { label: 'MODIFIED',    className: 'bg-blue-100 text-blue-800' },
    delete:        { label: 'REMOVED',     className: 'bg-red-100 text-red-800' },
    publish:       { label: 'PUBLISHED',   className: 'bg-green-100 text-green-800' },
    unpublish:     { label: 'UNPUBLISHED', className: 'bg-orange-100 text-orange-800' },
    bulk_delete:   { label: 'CLEARED',     className: 'bg-red-100 text-red-800' },
    auto_generate: { label: 'GENERATED',   className: 'bg-purple-100 text-purple-800' },
    duplicate:     { label: 'COPIED',      className: 'bg-blue-100 text-blue-800' },
  }
  const getChangeBadge = (changeType) =>
    CHANGE_BADGES[changeType] || { label: 'CHANGED', className: 'bg-gray-100 text-gray-800' }
  // Requests the HOD has not approved show their status instead
  const getHistoryBadge = (change) =>
    change.status === 'pending' ? { label: 'PENDING', className: 'bg-amber-100 text-amber-800' }
      : change.status === 'rejected' ? { label: 'REJECTED', className: 'bg-red-100 text-red-800' }
      : getChangeBadge(change.change_type)

  // Handle Publish Timetable
  const handlePublishTimetable = async () => {
    if (!selectedSection || timetableSlots.length === 0) {
      toast.error('No timetable to publish')
      return
    }

    if (pendingChanges.length > 0) {
      toast.error(`${pendingChanges.length} change request(s) are waiting for HOD approval. Publish after they are reviewed.`)
      return
    }

    // Check for unresolved conflicts
    const conflictMessages = []
    Object.entries(slotConflicts).forEach(([slotId, conflicts]) => {
      if (conflicts.length > 0) {
        const slot = timetableSlots.find(s => s.id === slotId)
        if (slot) {
          const course = slot.course_assignment?.course
          const day = slot.day.charAt(0).toUpperCase() + slot.day.slice(1)
          const timeRange = slotTimeRange(slot)
          conflictMessages.push({
            course: course?.short_code || 'Unknown',
            time: `${day} ${timeRange}`,
            conflicts: conflicts
          })
        }
      }
    })

    // If conflicts exist, show warning dialog
    if (conflictMessages.length > 0) {
      setPublishConflicts(conflictMessages)
      setShowPublishWarning(true)
      return
    }

    // No conflicts - proceed with publishing
    await publishTimetable()
  }

  // Publish Timetable (with or without conflicts)
  const publishTimetable = async () => {
    setPublishing(true)
    try {
      // Update all slots in the section to set is_published = true
      const { error } = await supabase
        .from('timetable_slots')
        .update({ is_published: true })
        .eq('section_id', selectedSection)

      if (error) throw error

      // Log publish event to audit trail
      await logPublishEvent('publish')

      // The database notifies the section's teachers and the HOD
      await fetchTimetable()
      toast.success('Timetable published. Its teachers and the HOD have been notified.')

      // Close warning dialog if it was open
      setShowPublishWarning(false)
      setPublishConflicts([])
    } catch (err) {
      console.error('publishTimetable error:', err)
      toast.error(`Failed to publish timetable: ${err.message}`)
      fetchApprovalState()
    } finally {
      setPublishing(false)
    }
  }

  // Handle Unpublish Timetable
  const handleUnpublishTimetable = async () => {
    if (!selectedSection) {
      toast.error('No timetable to unpublish')
      return
    }

    setPublishing(true)
    try {
      // Update all slots in the section to set is_published = false
      const { error } = await supabase
        .from('timetable_slots')
        .update({ is_published: false })
        .eq('section_id', selectedSection)

      if (error) throw error

      // Log unpublish event to audit trail
      await logPublishEvent('unpublish')

      // Refresh timetable to show updated state
      await fetchTimetable()

      // Show success message
      toast.success('Timetable unpublished. You can now make changes')
    } catch (err) {
      console.error('handleUnpublishTimetable error:', err)
      toast.error(`Failed to unpublish timetable: ${err.message}`)
    } finally {
      setPublishing(false)
    }
  }

  // Log publish/unpublish events to audit trail
  const logPublishEvent = async (eventType) => {
    try {
      // Get section name for logging
      const { data: section } = await supabase
        .from('sections')
        .select('name')
        .eq('id', selectedSection)
        .single()

      const logData = {
        timetable_slot_id: null, // Publish/unpublish affects all slots, not a specific one
        section_id: selectedSection,
        change_type: eventType, // 'publish' or 'unpublish'
        old_values: null,
        new_values: {
          section_id: selectedSection,
          section_name: section?.name || 'Unknown',
          slot_count: timetableSlots.length,
          action: eventType
        },
        changed_by: profile?.id,
        status: 'approved'
      }

      const { error } = await supabase
        .from('timetable_changes')
        .insert([logData])

      if (error) {
        console.error('Audit logging error:', error)
      }
    } catch (err) {
      console.error('Failed to log publish event:', err)
    }
  }

  // Handle Clear All Slots
  const handleClearAllSlots = () => {
    if (!selectedSection || timetableSlots.length === 0) {
      toast.error('No slots to clear')
      return
    }

    if (isPublished) {
      toast.error('This timetable is published. Unpublish it to make changes.')
      return
    }

    if (pendingReplace) {
      toast.error(pendingReplaceMessage)
      return
    }

    setShowClearConfirm(true)
  }

  // Clear all slots for the selected section
  const clearAllSlots = async () => {
    setClearing(true)
    try {
      const slotCount = timetableSlots.length

      // Autonomy off: ask the HOD to clear the timetable instead
      if (needsApproval) {
        await requestChange('bulk_delete', null, {
          section_id: selectedSection,
          section_name: sections.find(s => s.id === selectedSection)?.name || 'Unknown',
          slot_count: slotCount,
        }, null)
        toast.success('Request to clear the timetable sent to the HOD')
        setShowClearConfirm(false)
        return
      }

      // Keep the classes so the clear can be undone
      const removed = timetableSlots.map(s => ({ ...pickSlot({ ...s, section_id: selectedSection }), id: s.id }))

      // Log BEFORE deleting to avoid foreign key constraint issues
      await logBulkDeletionEvent(slotCount)

      // Delete all timetable_slots for the selected section
      const { error } = await supabase
        .from('timetable_slots')
        .delete()
        .eq('section_id', selectedSection)

      if (error) throw error
      recordOperation({ kind: 'clear', slots: removed })

      // Refresh timetable to show empty grid
      await fetchTimetable()

      // Show success message
      toast.success(`Successfully cleared ${slotCount} slot(s) from the timetable`)

      // Close confirmation dialog
      setShowClearConfirm(false)
    } catch (err) {
      console.error('clearAllSlots error:', err)
      toast.error(`Failed to clear slots: ${err.message}`)
      fetchApprovalState()
    } finally {
      setClearing(false)
    }
  }

  // Log bulk deletion event to audit trail
  const logBulkDeletionEvent = async (slotCount) => {
    try {
      const { data: section } = await supabase
        .from('sections')
        .select('name')
        .eq('id', selectedSection)
        .single()

      const logData = {
        timetable_slot_id: null,
        section_id: selectedSection,
        change_type: 'bulk_delete',
        old_values: {
          section_id: selectedSection,
          section_name: section?.name || 'Unknown',
          slot_count: slotCount
        },
        new_values: null,
        changed_by: profile?.id,
        status: 'approved'
      }

      const { error } = await supabase
        .from('timetable_changes')
        .insert([logData])

      if (error) {
        console.error('Bulk deletion logging error:', error)
      }
    } catch (err) {
      console.error('Failed to log bulk deletion event:', err)
    }
  }

  // ── Undo and redo ───────────────────────────────────────────────────────
  // Each change saved directly is kept as an operation: create, update, delete
  // or clear. Undo applies it backwards and redo applies it again; both go
  // through the same rule checks as a manual edit and are logged to history.

  const recordOperation = (op) => {
    setUndoStack(prev => [...prev, op].slice(-HISTORY_LIMIT))
    setRedoStack([])
  }

  const describeOperation = (op) => {
    const what = (v) => describeSlotValues(v) || 'a class'
    switch (op.kind) {
      case 'create': return `add ${what(op.slot)}`
      case 'update': return `change ${what(op.before)}`
      case 'delete': return `remove ${what(op.slot)}`
      case 'clear': return `clear the timetable (${op.slots.length} classes)`
      default: return 'the last change'
    }
  }

  // A class that is created again gets a new id: update every operation that refers to it
  const remapIds = (ops, idMap) => ops.map(op => {
    const id = (x) => idMap[x] || x
    if (op.kind === 'update') return { ...op, slotId: id(op.slotId) }
    if (op.kind === 'clear') return { ...op, slots: op.slots.map(s => ({ ...s, id: id(s.id) })) }
    return { ...op, slot: { ...op.slot, id: id(op.slot.id) } }
  })

  // Create classes again after checking them. Returns { idMap: { oldId: newId }, leftOut }.
  // With `partial` (undoing a clear), a class that now breaks a rule is left out
  // instead of stopping the whole undo; the others are restored.
  const restoreSlots = async (slots, partial = false) => {
    const ctx = await loadValidationContext()
    const restorable = []
    const leftOut = []
    for (const s of slots) {
      const errors = await validateSlot(s, null, ctx)
      if (errors.length) {
        if (!partial) throw new Error(errors[0])
        leftOut.push({ slot: s, reason: errors[0] })
        continue
      }
      restorable.push(s)
      ctx.slots.push({
        ...s,
        id: `restoring-${s.id}`,
        teacher_id: courseAssignments.find(a => a.id === s.course_assignment_id)?.teacher_id || null,
        section_name: sections.find(x => x.id === s.section_id)?.name,
      })
    }
    if (restorable.length === 0) throw new Error(leftOut[0]?.reason || 'There is nothing to restore')
    const rows = restorable.map(pickSlot)
    const { data, error } = await supabase.from('timetable_slots').insert(rows).select('id')
    if (error) throw error
    const idMap = {}
    ;(data || []).forEach((row, i) => {
      idMap[restorable[i].id] = row.id
      logTimetableChange('create', row.id, null, rows[i])
    })
    return { idMap, leftOut }
  }

  const removeSlot = async (slot) => {
    await logTimetableChange('delete', slot.id, pickSlot(slot), null) // log first: the row is about to go
    const { data, error } = await supabase.from('timetable_slots').delete().eq('id', slot.id).select('id')
    if (error) throw error
    if (!data?.length) throw new Error('This class is no longer in the timetable')
  }

  const changeSlot = async (slotId, values) => {
    const errors = await validateSlot(values, slotId)
    if (errors.length) throw new Error(errors[0])
    const { data: current, error: readError } = await supabase
      .from('timetable_slots').select('*').eq('id', slotId).maybeSingle()
    if (readError) throw readError
    if (!current) throw new Error('This class is no longer in the timetable')
    const update = Object.fromEntries(SLOT_FIELDS.filter(f => f !== 'section_id').map(f => [f, values[f]]))
    const { error } = await supabase.from('timetable_slots').update(update).eq('id', slotId)
    if (error) throw error
    logTimetableChange('update', slotId, current, update)
  }

  // Apply an operation backwards (undo) or forwards (redo).
  // Returns the ids of re-created classes and any class that could not be restored.
  const applyOperation = async (op, direction) => {
    const undo = direction === 'undo'
    const nothing = { idMap: {}, leftOut: [] }
    if (op.kind === 'update') {
      await changeSlot(op.slotId, undo ? op.before : op.after)
      return nothing
    }
    if (op.kind === 'clear') {
      if (undo) return restoreSlots(op.slots, true)
      await logBulkDeletionEvent(op.slots.length)
      const { error } = await supabase.from('timetable_slots').delete().in('id', op.slots.map(s => s.id))
      if (error) throw error
      return nothing
    }
    // create, delete: one of them adds the class back, the other removes it
    const addsBack = (op.kind === 'create') !== undo
    if (addsBack) return restoreSlots([op.slot])
    await removeSlot(op.slot)
    return nothing
  }

  const canUseHistory = !needsApproval && !isPublished && pendingChanges.length === 0
  const historyOffReason = needsApproval
    ? 'Undo is off while changes need HOD approval: withdraw a request instead'
    : isPublished
      ? 'Unpublish the timetable to make changes'
      : 'Undo is paused while requests are waiting for HOD approval'

  const stepHistory = async (direction) => {
    const from = direction === 'undo' ? undoStack : redoStack
    if (!from.length || historyBusy || !canUseHistory) return
    const op = from[from.length - 1]
    setHistoryBusy(true)
    try {
      const { idMap, leftOut } = await applyOperation(op, direction)
      // A class that could not be restored is no longer part of the operation
      const kept = leftOut.length ? { ...op, slots: op.slots.filter(s => idMap[s.id]) } : op
      const rest = remapIds(from.slice(0, -1), idMap)
      const moved = remapIds([kept], idMap)[0]
      if (direction === 'undo') {
        setUndoStack(rest)
        setRedoStack(prev => remapIds([...prev, moved], idMap))
      } else {
        setRedoStack(rest)
        setUndoStack(prev => remapIds([...prev, moved], idMap).slice(-HISTORY_LIMIT))
      }
      const done = `${direction === 'undo' ? 'Undone' : 'Redone'}: ${describeOperation(op)}`
      if (leftOut.length === 0) {
        toast.success(done)
      } else {
        toast(
          <div className="text-sm">
            <p>{done}. {leftOut.length} of {op.slots.length} classes were left out because they now break a rule:</p>
            <ul className="list-disc ml-4 mt-1">
              {leftOut.map((l, i) => <li key={i}>{describeSlotValues(l.slot)}: {l.reason}</li>)}
            </ul>
          </div>,
          { icon: '⚠️', duration: 10000 }
        )
      }
    } catch (err) {
      console.error(`${direction}:`, err)
      toast.error(`Could not ${direction}: ${err.message}`)
      fetchApprovalState()
    } finally {
      await fetchTimetable()
      setHistoryBusy(false)
    }
  }

  // Ctrl+Z undoes, Ctrl+Y or Ctrl+Shift+Z redoes (not while typing or in a dialog)
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return
      if (showCreateModal || showEditModal || showCopyModal || showGenerateModal || showHistoryModal || showClearConfirm || showPublishWarning || pendingModal) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) { e.preventDefault(); stepHistory('undo') }
      else if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); stepHistory('redo') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ── Copy the timetable to another section ───────────────────────────────

  const copyTargets = sections.filter(s => s.id !== selectedSection)

  // Check every class against the target section (see lib/timetableCopy.js)
  const planCopy = async (targetId) => {
    const target = sections.find(s => s.id === targetId)
    const [ctx, assignments, slotsRes, pendingRes] = await Promise.all([
      loadValidationContext(),
      loadAssignments(targetId),
      supabase.from('timetable_slots').select('id, is_published').eq('section_id', targetId),
      supabase.from('timetable_changes').select('id, change_type, new_values')
        .eq('section_id', targetId).eq('status', 'pending'),
    ])
    if (slotsRes.error) throw slotsRes.error
    if (pendingRes.error) throw pendingRes.error

    const pending = pendingRes.data || []
    const blocked = (slotsRes.data || []).some(s => s.is_published)
      ? `${target.name}'s timetable is published. Unpublish it before copying classes into it.`
      : pending.some(c => c.change_type === 'bulk_delete')
        ? `A request to clear ${target.name}'s timetable is waiting for HOD approval.`
        : null

    // Classes already requested for the target count as taken
    const requested = pending
      .filter(c => c.change_type === 'create' && c.new_values?.day)
      .map(c => ({
        ...c.new_values,
        id: `pending-${c.id}`,
        section_id: targetId,
        section_name: target.name,
        teacher_id: assignments.find(a => a.id === c.new_values.course_assignment_id)?.teacher_id || null,
      }))

    const plan = planTimetableCopy({
      sourceSlots: timetableSlots,
      targetSectionId: targetId,
      targetSectionName: target.name,
      targetAssignments: assignments,
      semesterSlots: [...ctx.slots, ...requested],
      rooms,
    })
    return { ...plan, target, existingCount: (slotsRes.data || []).length, blocked }
  }

  const executeCopy = async (plan) => {
    const { target, planned, skipped } = plan
    const source = sections.find(s => s.id === selectedSection)
    const rows = planned.map(p => p.values)
    const n = rows.length
    const classesText = `${n} class${n === 1 ? '' : 'es'}`

    if (needsApproval) {
      // Each copied class becomes a request the HOD approves on its own
      const { error } = await supabase.from('timetable_changes').insert(rows.map(values => ({
        section_id: target.id,
        timetable_slot_id: null,
        change_type: 'create',
        old_values: null,
        new_values: values,
        changed_by: profile.id,
        status: 'pending',
      })))
      if (error) throw error
      toast.success(`${classesText} sent to the HOD for approval`)
    } else {
      const { error } = await supabase.from('timetable_slots').insert(rows)
      if (error) throw error
      const { error: logError } = await supabase.from('timetable_changes').insert([{
        section_id: target.id,
        timetable_slot_id: null,
        change_type: 'duplicate',
        old_values: { source_section_id: selectedSection, source_section_name: source?.name },
        new_values: { slot_count: n, skipped: skipped.length, source_section_name: source?.name },
        changed_by: profile.id,
        status: 'approved',
      }])
      if (logError) console.error('copy log:', logError)
      toast.success(`Copied ${classesText} to ${target.name}${skipped.length ? ` (${skipped.length} left out)` : ''}`)
    }
    setShowCopyModal(false)
    setSelectedSection(target.id) // show the copied timetable
  }

  // ── Auto-generate ───────────────────────────────────────────────────────

  const generateBlocked = isPublished
    ? 'This timetable is published. Unpublish it before generating a new one.'
    : pendingChanges.length > 0
      ? 'Requests for this timetable are waiting for HOD approval. Generate after they are reviewed or withdrawn.'
      : courseAssignments.length === 0
        ? 'No courses are assigned to this section yet. The HOD assigns them on the Course Assignment page.'
        : rooms.length === 0
          ? 'The department has no active rooms. Add rooms first.'
          : null

  // Replace the section's classes with the generated ones (or ask the HOD to)
  const applyGenerated = async (result) => {
    const slots = result.slots.map(({ course_assignment_id, room_id, day, start_slot, end_slot, slot_type }) =>
      ({ course_assignment_id, room_id, day, start_slot, end_slot, slot_type }))
    const generator = {
      seed: result.stats?.seed ?? null,
      generations: result.stats?.generations ?? null,
      elapsed_ms: result.stats?.elapsed_ms ?? null,
      soft_penalty: result.soft_penalty ?? null,
    }
    if (needsApproval) {
      const { error } = await supabase.from('timetable_changes').insert([{
        section_id: selectedSection,
        timetable_slot_id: null,
        change_type: 'auto_generate',
        old_values: { slot_count: timetableSlots.length },
        new_values: { slot_count: slots.length, slots, generator },
        changed_by: profile.id,
        status: 'pending',
      }])
      if (error) {
        if (error.code === '23505') throw new Error('A generated timetable for this section is already waiting for HOD approval')
        throw error
      }
      toast.success(`Generated timetable (${slots.length} classes) sent to the HOD for approval`)
    } else {
      const { data: count, error } = await supabase.rpc('replace_section_timetable', {
        p_section: selectedSection, p_slots: slots, p_meta: generator,
      })
      if (error) throw error
      toast.success(`Timetable generated: ${count ?? slots.length} classes`)
    }
    setShowGenerateModal(false)
    // The old classes are gone, so earlier steps cannot be undone
    setUndoStack([])
    setRedoStack([])
    await refreshApproval()
  }

  // Validate all displayed slots for conflict highlighting
  const validateAllSlots = async () => {
    if (!timetableSlots || timetableSlots.length === 0) {
      setSlotConflicts({})
      return
    }

    let ctx
    try {
      ctx = await loadValidationContext()
    } catch (err) {
      console.error('validateAllSlots:', err)
      return
    }

    const conflicts = {}

    for (const slot of timetableSlots) {
      const slotData = {
        course_assignment_id: slot.course_assignment_id,
        room_id: slot.room_id,
        day: slot.day,
        start_slot: slot.start_slot,
        end_slot: slot.end_slot
      }

      const errors = await validateSlot(slotData, slot.id, ctx)
      
      if (errors.length > 0) {
        conflicts[slot.id] = errors
      }
    }

    setSlotConflicts(conflicts)
  }

  // Calculate heatmap data: conflict density for each day/slot combination
  const calculateHeatmapData = () => {
    const heatmap = {}

    // Initialize all cells with 0 conflicts
    DAYS.forEach(day => {
      SLOTS.forEach(slot => {
        const key = `${day}-${slot.n}`
        heatmap[key] = 0
      })
    })

    // Count conflicts for each cell
    timetableSlots.forEach(slot => {
      const conflicts = slotConflicts[slot.id] || []
      const conflictCount = conflicts.length

      // Add conflict count to all slots covered by this timetable slot
      for (let slotNum = slot.start_slot; slotNum <= slot.end_slot; slotNum++) {
        const key = `${slot.day}-${slotNum}`
        heatmap[key] += conflictCount
      }
    })

    setHeatmapData(heatmap)
  }

  // Helper function to check if a slot is Friday Jumma Break
  const isFriday12to2 = (day, slotNum) =>
    day === 'friday' && (slotNum === 5 || slotNum === 6)

  // Helper to get heatmap color class based on conflict count
  const getHeatmapColorClass = (conflictCount) => {
    if (conflictCount === 0) {
      return 'bg-green-50 text-green-700'
    } else if (conflictCount >= 1 && conflictCount <= 2) {
      return 'bg-yellow-100 text-yellow-800'
    } else {
      // 3 or more conflicts
      return 'bg-red-200 text-red-900'
    }
  }

  // Helper to find slot data for a given day and slot number
  // (real classes first, then classes requested from the HOD)
  // One class in the grid. Several can share a cell when groups run in parallel.
  const renderClassCard = (slotData) => {
    const course = slotData.course_assignment?.course
    const teacher = slotData.course_assignment?.teacher
    const group = slotData.course_assignment?.group
    const key = slotData.id

    // A requested class, not in the timetable until the HOD approves it
    if (slotData.pendingChange) {
      return (
        <div
          key={key}
          className="rounded-lg border-2 border-dashed border-amber-400 bg-amber-50 text-amber-900 p-1.5 text-xs cursor-pointer hover:bg-amber-100 transition-colors"
          onClick={() => openSlot(slotData)}
          title="Requested: waiting for HOD approval"
        >
          <p className="font-semibold truncate">{course?.short_code || 'Class'}</p>
          {group && <p className="truncate text-[10px] font-medium">{group.name}</p>}
          <p className="truncate opacity-80">{teacher?.title_prefix} {teacher?.full_name}</p>
          <p className="truncate opacity-70">{slotData.room?.room_number}</p>
          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 truncate">Pending HOD approval</p>
        </div>
      )
    }

    const colorClass = colorMap[course?.short_code] || COURSE_COLORS[0]
    const conflicts = slotConflicts[slotData.id] || []
    const hasConflicts = conflicts.length > 0
    const request = pendingBySlot[slotData.id]

    return (
      <div
        key={key}
        className={`rounded-lg border p-1.5 text-xs cursor-pointer hover:opacity-80 transition-opacity relative ${colorClass} ${hasConflicts ? 'border-red-500 border-2' : ''} ${request ? 'ring-2 ring-amber-400 ring-offset-1' : ''}`}
        onClick={() => openSlot(slotData)}
        title={[...conflicts, request ? 'A change is waiting for HOD approval' : null].filter(Boolean).join('\n')}
      >
        {hasConflicts && (
          <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
            {conflicts.length}
          </span>
        )}
        <p className="font-semibold truncate">{course?.short_code}</p>
        {group && <p className="truncate text-[10px] font-medium">{group.name}</p>}
        <p className="truncate opacity-80">{teacher?.title_prefix} {teacher?.full_name}</p>
        <p className="truncate opacity-70">{slotData.room?.room_number}</p>
        {request && (
          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 truncate">
            {request.change_type === 'delete' ? 'Removal pending' : 'Change pending'}
          </p>
        )}
      </div>
    )
  }

  // The cells of one day's row: each block of overlapping classes is one cell
  const renderDayCells = (day) => {
    const blocks = layoutDay([...timetableSlots, ...pendingSlots].filter(s => s.day === day))
    const jummaFree = day !== 'friday' || !blocks.some(b => b.start <= 6 && b.end >= 5)
    const cells = []
    for (let n = 1; n <= SLOTS.length; n++) {
      if (isFriday12to2(day, n) && (jummaFree || showHeatmap)) {
        if (n === 5) {
          cells.push(
            <td key={n} colSpan={2} className="px-2 py-2 text-center border-r border-gray-200 bg-green-50">
              <span className="text-xs text-green-700 font-medium">Jumma Break</span>
            </td>
          )
        }
        continue
      }

      if (showHeatmap) {
        const conflictCount = heatmapData[`${day}-${n}`] || 0
        cells.push(
          <td key={n} className={`px-2 py-2 border-r border-gray-200 min-h-[60px] text-center ${getHeatmapColorClass(conflictCount)}`}>
            <div className="flex items-center justify-center h-full min-h-[60px]">
              <span className="text-lg font-semibold">{conflictCount}</span>
            </div>
          </td>
        )
        continue
      }

      const block = blocks.find(b => b.start === n)
      if (!block) {
        cells.push(
          <td
            key={n}
            className="px-2 py-2 border-r border-gray-200 min-h-[60px] cursor-pointer hover:bg-gray-50 transition-colors"
            onClick={() => handleCellClick(day, n)}
            aria-label={`Add a class on ${dayLabel(day)} at S${n}`}
          />
        )
        continue
      }

      // Only group classes here: another group may have a class at the same time
      const groupsOnly = block.items.every(s => s.course_assignment?.special_group_id)
      cells.push(
        <td key={n} colSpan={block.end - block.start + 1} className="px-1 py-1 border-r border-gray-200 align-top">
          <div className="flex flex-col gap-1">
            {block.items.map(renderClassCard)}
            {groupsOnly && !isPublished && (
              <button
                type="button"
                onClick={() => handleCellClick(day, block.start)}
                className="flex items-center justify-center text-[11px] text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded border border-dashed border-gray-300 py-0.5"
                title="Add a class for another group at the same time"
              >
                <Plus className="w-3 h-3 mr-0.5" /> Parallel class
              </button>
            )}
          </div>
        </td>
      )
      n = block.end
    }
    return cells
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Timetable</h1>
        <p className="text-gray-500 text-sm mt-1">Create and manage section timetables</p>
      </div>

      {/* No semesters state */}
      {semesters.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <CalendarDays className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-600 font-medium">No semesters found</p>
          <p className="text-sm text-gray-400 mt-1">
            Create a semester first to start building timetables
          </p>
        </div>
      ) : (
        <>
          {/* Semester and Section Selection */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Semester
                </label>
                <select
                  value={selectedSemester}
                  onChange={(e) => setSelectedSemester(e.target.value)}
                  className="input-field"
                >
                  {semesters.map((sem) => (
                    <option key={sem.id} value={sem.id}>
                      {sem.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Section
                </label>
                <select
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value)}
                  className="input-field"
                  disabled={sections.length === 0}
                >
                  {sections.length === 0 ? (
                    <option>No sections yet</option>
                  ) : (
                    sections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Loading state */}
          {loading ? (
            <div className="flex items-center justify-center h-48">
              <LoadingSpinner size="lg" />
            </div>
          ) : sections.length === 0 ? (
            /* No sections state */
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <CalendarDays className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-600 font-medium">No sections found</p>
              <p className="text-sm text-gray-400 mt-1">
                Create sections for this semester to start building timetables
              </p>
            </div>
          ) : (
            /* Timetable Grid */
            <>
              {/* Toolbar with Heatmap Toggle */}
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 mb-4">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Undo / Redo */}
                    <button
                      onClick={() => stepHistory('undo')}
                      disabled={!canUseHistory || undoStack.length === 0 || historyBusy}
                      className="p-2 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors disabled:opacity-40"
                      title={!canUseHistory ? historyOffReason : undoStack.length ? `Undo: ${describeOperation(undoStack[undoStack.length - 1])} (Ctrl+Z)` : 'Nothing to undo'}
                      aria-label="Undo"
                    >
                      <Undo2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => stepHistory('redo')}
                      disabled={!canUseHistory || redoStack.length === 0 || historyBusy}
                      className="p-2 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors disabled:opacity-40"
                      title={!canUseHistory ? historyOffReason : redoStack.length ? `Redo: ${describeOperation(redoStack[redoStack.length - 1])} (Ctrl+Y)` : 'Nothing to redo'}
                      aria-label="Redo"
                    >
                      <Redo2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setShowStats(!showStats)}
                      className={`flex items-center space-x-2 px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
                        showStats ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                      aria-pressed={showStats}
                    >
                      <BarChart3 className="w-4 h-4" />
                      <span>Statistics</span>
                    </button>
                    <button
                      onClick={() => setShowHeatmap(!showHeatmap)}
                      className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
                        showHeatmap
                          ? 'bg-blue-600 text-white hover:bg-blue-700'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      {showHeatmap ? 'Hide Heatmap' : 'Show Heatmap'}
                    </button>
                    {showHeatmap && (
                      <div className="flex items-center space-x-3 ml-2">
                        <div className="flex items-center space-x-1.5">
                          <div className="w-4 h-4 bg-green-50 border border-green-200 rounded"></div>
                          <span className="text-xs text-gray-600">0 conflicts</span>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          <div className="w-4 h-4 bg-yellow-100 border border-yellow-200 rounded"></div>
                          <span className="text-xs text-gray-600">1-2 conflicts</span>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          <div className="w-4 h-4 bg-red-200 border border-red-300 rounded"></div>
                          <span className="text-xs text-gray-600">3+ conflicts</span>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Auto-generate with the genetic algorithm */}
                    <button
                      onClick={() => setShowGenerateModal(true)}
                      className="flex items-center space-x-2 px-4 py-2 bg-purple-600 text-white hover:bg-purple-700 rounded-lg font-medium text-sm transition-colors"
                      title="Generate a clash-free timetable for this section"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Auto-generate</span>
                    </button>

                    {/* Publish/Unpublish Button */}
                    {isPublished ? (
                      <button
                        onClick={handleUnpublishTimetable}
                        className="flex items-center space-x-2 px-4 py-2 bg-orange-600 text-white hover:bg-orange-700 rounded-lg font-medium text-sm transition-colors"
                        disabled={timetableSlots.length === 0 || publishing}
                      >
                        <XCircle className="w-4 h-4" />
                        <span>{publishing ? 'Unpublishing...' : 'Unpublish Timetable'}</span>
                      </button>
                    ) : (
                      <button
                        onClick={handlePublishTimetable}
                        className="flex items-center space-x-2 px-4 py-2 bg-green-600 text-white hover:bg-green-700 rounded-lg font-medium text-sm transition-colors"
                        disabled={timetableSlots.length === 0 || publishing}
                      >
                        <CheckCircle className="w-4 h-4" />
                        <span>{publishing ? 'Publishing...' : 'Publish Timetable'}</span>
                      </button>
                    )}
                    
                    {/* Clear All Slots Button */}
                    <button
                      onClick={handleClearAllSlots}
                      className="flex items-center space-x-2 px-4 py-2 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg font-medium text-sm transition-colors disabled:opacity-50"
                      disabled={timetableSlots.length === 0 || isPublished}
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Clear All</span>
                    </button>
                    
                    {/* Copy to another section */}
                    <button
                      onClick={() => setShowCopyModal(true)}
                      className="flex items-center space-x-2 px-4 py-2 bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg font-medium text-sm transition-colors disabled:opacity-50"
                      disabled={timetableSlots.length === 0 || copyTargets.length === 0}
                      title="Copy this timetable to another section"
                    >
                      <Copy className="w-4 h-4" />
                      <span>Copy to...</span>
                    </button>

                    {/* Export PDF Button */}
                    <button
                      onClick={handleExportPdf}
                      className="flex items-center space-x-2 px-4 py-2 bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg font-medium text-sm transition-colors disabled:opacity-50"
                      disabled={timetableSlots.length === 0}
                    >
                      <Download className="w-4 h-4" />
                      <span>Export PDF</span>
                    </button>

                    {/* View History Button */}
                    <button
                      onClick={handleViewHistory}
                      className="flex items-center space-x-2 px-4 py-2 bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg font-medium text-sm transition-colors"
                    >
                      <History className="w-4 h-4" />
                      <span>View History</span>
                    </button>
                  </div>
                </div>
              </div>

              {isPublished && (
                <div className="flex items-center space-x-2 bg-green-50 border border-green-200 text-green-800 rounded-xl px-4 py-3 mb-4 text-sm">
                  <CheckCircle className="w-4 h-4 flex-shrink-0" />
                  <span>This timetable is published and read-only. Unpublish it to make changes.</span>
                </div>
              )}

              {needsApproval && !isPublished && pendingChanges.length === 0 && (
                <div className="flex items-center space-x-2 bg-blue-50 border border-blue-200 text-blue-800 rounded-xl px-4 py-3 mb-4 text-sm">
                  <ShieldCheck className="w-4 h-4 flex-shrink-0" />
                  <span>HOD approval is on: your changes are sent to the HOD and applied once approved.</span>
                </div>
              )}

              {pendingChanges.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 mb-4 text-sm">
                  <Clock className="w-4 h-4 flex-shrink-0" />
                  <span className="flex-1 min-w-[12rem]">
                    {pendingReplace
                      ? `${pendingReplaceMessage}.`
                      : `${pendingChanges.length} change request${pendingChanges.length === 1 ? ' is' : 's are'} waiting for HOD approval (outlined in amber). Click one to see or withdraw it.`}
                  </span>
                  {pendingReplace && (
                    <button onClick={() => setPendingModal(pendingReplace)} className="text-amber-800 underline font-medium">
                      View request
                    </button>
                  )}
                  <button onClick={refreshApproval} className="flex items-center text-amber-800 font-medium hover:text-amber-950">
                    <RefreshCw className="w-4 h-4 mr-1" /> Check for updates
                  </button>
                </div>
              )}

              {showStats && (
                <TimetableStats
                  stats={computeSectionStats({
                    sectionSlots: timetableSlots,
                    assignments: courseAssignments,
                    semesterSlots,
                    rooms,
                    conflicts: slotConflicts,
                  })}
                />
              )}

              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full border-collapse">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="px-3 py-3 text-left text-xs font-semibold text-gray-500 uppercase border-b border-r border-gray-200 w-24">
                        Day
                      </th>
                      {SLOTS.map(slot => (
                        <th key={slot.n} className="px-2 py-3 text-center text-xs font-semibold text-gray-500 border-b border-r border-gray-200 min-w-[90px]">
                          <div>S{slot.n}</div>
                          <div className="font-normal text-gray-400">{slot.label}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map(day => (
                      <tr key={day} className="border-b border-gray-100">
                        <td className="px-3 py-2 text-xs font-semibold text-gray-700 capitalize border-r border-gray-200 bg-gray-50">
                          {day.slice(0, 3).toUpperCase()}
                        </td>
                        {renderDayCells(day)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            </>
          )}
        </>
      )}

      {/* Create Slot Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">Create Timetable Slot</h3>
              <button 
                onClick={() => setShowCreateModal(false)} 
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleCreateSlot} className="px-5 py-4 space-y-4">
              {/* Course Assignment Dropdown */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Course Assignment <span className="text-red-500">*</span>
                </label>
                <select
                  value={createForm.course_assignment_id}
                  onChange={(e) => handleCourseChange(e.target.value)}
                  className="input-field"
                  required
                >
                  <option value="">Select a course</option>
                  {courseAssignments.map((assignment) => (
                    <option key={assignment.id} value={assignment.id}>
                      {courseOptionLabel(assignment, createForm.day, createForm.start_slot)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Room Dropdown */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Room <span className="text-red-500">*</span>
                </label>
                <select
                  value={createForm.room_id}
                  onChange={(e) => setCreateForm({ ...createForm, room_id: e.target.value })}
                  className="input-field"
                  required
                >
                  <option value="">Select a room</option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.room_number} ({room.type}) - Capacity: {room.capacity}
                    </option>
                  ))}
                </select>
              </div>

              {/* Day and start slot: pre-filled from the cell, can be changed */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="createForm-day" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Day
                  </label>
                  <select
                    id="createForm-day"
                    value={createForm.day}
                    onChange={(e) => setCreateForm({ ...createForm, day: e.target.value })}
                    className="input-field"
                  >
                    {DAYS.map(d => <option key={d} value={d}>{dayLabel(d)}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="createForm-start" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Start Slot
                  </label>
                  <select
                    id="createForm-start"
                    value={createForm.start_slot}
                    onChange={(e) => setCreateForm({ ...createForm, start_slot: Number(e.target.value) })}
                    className="input-field"
                  >
                    {SLOTS.map(s => <option key={s.n} value={s.n}>S{s.n} ({s.label})</option>)}
                  </select>
                </div>
              </div>

              {/* Duration Dropdown */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Duration <span className="text-red-500">*</span>
                </label>
                <select
                  value={createForm.duration}
                  onChange={(e) => setCreateForm({ ...createForm, duration: e.target.value })}
                  className="input-field"
                  required
                  disabled={!createForm.course_assignment_id}
                >
                  <option value="">Select duration</option>
                  {getDurationOptions().map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {createForm.course_assignment_id && (
                  <p className="text-xs text-gray-500 mt-1">
                    Duration options based on course credit hours
                  </p>
                )}
              </div>

              {createAvailabilityWarning && (
                <div className="flex items-start text-xs text-yellow-800 bg-yellow-50 border border-yellow-200 px-3 py-2 rounded-lg">
                  <AlertTriangle className="w-4 h-4 mr-1.5 flex-shrink-0" />
                  <span>{createAvailabilityWarning}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex space-x-3 pt-2 pb-2">
                <button 
                  type="button" 
                  onClick={() => setShowCreateModal(false)} 
                  className="flex-1 btn-secondary"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="flex-1 btn-primary"
                  disabled={!createForm.course_assignment_id || !createForm.room_id || !createForm.duration || submitting}
                >
                  {submitting ? (needsApproval ? 'Sending...' : 'Creating...') : (needsApproval ? 'Send for approval' : 'Create Slot')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Slot Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">Edit Timetable Slot</h3>
              <button 
                onClick={() => setShowEditModal(false)} 
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleUpdateSlot} className="px-5 py-4 space-y-4">
              {/* Course Assignment Dropdown */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Course Assignment <span className="text-red-500">*</span>
                </label>
                <select
                  value={editForm.course_assignment_id}
                  onChange={(e) => handleEditCourseChange(e.target.value)}
                  className="input-field"
                  required
                >
                  <option value="">Select a course</option>
                  {courseAssignments.map((assignment) => (
                    <option key={assignment.id} value={assignment.id}>
                      {courseOptionLabel(assignment, editForm.day, editForm.start_slot)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Room Dropdown */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Room <span className="text-red-500">*</span>
                </label>
                <select
                  value={editForm.room_id}
                  onChange={(e) => setEditForm({ ...editForm, room_id: e.target.value })}
                  className="input-field"
                  required
                >
                  <option value="">Select a room</option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.room_number} ({room.type}) - Capacity: {room.capacity}
                    </option>
                  ))}
                </select>
              </div>

              {/* Day and start slot: pre-filled from the cell, can be changed */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="editForm-day" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Day
                  </label>
                  <select
                    id="editForm-day"
                    value={editForm.day}
                    onChange={(e) => setEditForm({ ...editForm, day: e.target.value })}
                    className="input-field"
                  >
                    {DAYS.map(d => <option key={d} value={d}>{dayLabel(d)}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="editForm-start" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Start Slot
                  </label>
                  <select
                    id="editForm-start"
                    value={editForm.start_slot}
                    onChange={(e) => setEditForm({ ...editForm, start_slot: Number(e.target.value) })}
                    className="input-field"
                  >
                    {SLOTS.map(s => <option key={s.n} value={s.n}>S{s.n} ({s.label})</option>)}
                  </select>
                </div>
              </div>

              {/* Duration Dropdown */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Duration <span className="text-red-500">*</span>
                </label>
                <select
                  value={editForm.duration}
                  onChange={(e) => setEditForm({ ...editForm, duration: e.target.value })}
                  className="input-field"
                  required
                  disabled={!editForm.course_assignment_id}
                >
                  <option value="">Select duration</option>
                  {getEditDurationOptions().map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {editForm.course_assignment_id && (
                  <p className="text-xs text-gray-500 mt-1">
                    Duration options based on course credit hours
                  </p>
                )}
              </div>

              {editAvailabilityWarning && (
                <div className="flex items-start text-xs text-yellow-800 bg-yellow-50 border border-yellow-200 px-3 py-2 rounded-lg">
                  <AlertTriangle className="w-4 h-4 mr-1.5 flex-shrink-0" />
                  <span>{editAvailabilityWarning}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex space-x-3 pt-2 pb-2">
                <button 
                  type="button" 
                  onClick={() => setShowDeleteConfirm(true)} 
                  className="flex-1 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors font-medium text-sm"
                  disabled={submitting}
                >
                  Delete
                </button>
                <button 
                  type="button" 
                  onClick={() => setShowEditModal(false)} 
                  className="flex-1 btn-secondary"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="flex-1 btn-primary"
                  disabled={!editForm.course_assignment_id || !editForm.room_id || !editForm.duration || submitting}
                >
                  {submitting ? (needsApproval ? 'Sending...' : 'Updating...') : (needsApproval ? 'Send for approval' : 'Update')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm">
            <div className="px-5 py-4">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Slot</h3>
              <p className="text-sm text-gray-600 mb-4">
                {needsApproval
                  ? 'This sends a request to the HOD. The class is removed when the HOD approves it.'
                  : 'Are you sure you want to delete this timetable slot? You can bring it back with Undo (Ctrl+Z).'}
              </p>
              <div className="flex space-x-3">
                <button 
                  type="button" 
                  onClick={() => setShowDeleteConfirm(false)} 
                  className="flex-1 btn-secondary"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button 
                  type="button" 
                  onClick={handleDeleteSlot} 
                  className="flex-1 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors font-medium text-sm"
                  disabled={submitting}
                >
                  {submitting ? (needsApproval ? 'Sending...' : 'Deleting...') : (needsApproval ? 'Request removal' : 'Delete')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pending Request Dialog */}
      {pendingModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <div className="flex items-center space-x-2">
                <Clock className="w-5 h-5 text-amber-600" />
                <h3 className="text-base font-semibold text-gray-900">Waiting for HOD approval</h3>
              </div>
              <button onClick={() => setPendingModal(null)} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3 text-sm">
              <p className="text-gray-700">
                You asked to <strong>{describeRequest(pendingModal)}</strong>
                {' '}on {new Date(pendingModal.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.
              </p>
              <div className="bg-gray-50 rounded-lg p-3 space-y-1 text-gray-700">
                {pendingModal.change_type === 'update' ? (
                  <>
                    <p><span className="font-medium">Now:</span> {describeSlotValues(pendingModal.old_values)}</p>
                    <p><span className="font-medium">Requested:</span> {describeSlotValues(pendingModal.new_values)}</p>
                  </>
                ) : pendingModal.change_type === 'bulk_delete' ? (
                  <p>Remove all {pendingModal.old_values?.slot_count ?? ''} classes from this section</p>
                ) : pendingModal.change_type === 'auto_generate' ? (
                  <p>
                    Replace the {pendingModal.old_values?.slot_count ?? 0} current classes with a generated
                    timetable of {pendingModal.new_values?.slot_count ?? '?'} classes
                  </p>
                ) : (
                  <p>{describeSlotValues(pendingModal.new_values || pendingModal.old_values)}</p>
                )}
              </div>
              <p className="text-xs text-gray-500">
                The change is applied when the HOD approves it. You will get a notification either way.
              </p>
              <div className="flex space-x-3 pt-1">
                <button
                  onClick={() => withdrawRequest(pendingModal)}
                  disabled={withdrawing}
                  className="flex-1 px-4 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-medium text-sm disabled:opacity-50"
                >
                  {withdrawing ? 'Withdrawing...' : 'Withdraw request'}
                </button>
                <button onClick={() => setPendingModal(null)} className="flex-1 btn-secondary">
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Change History Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[80vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div className="flex items-center space-x-2">
                <History className="w-5 h-5 text-gray-700" />
                <h3 className="text-lg font-semibold text-gray-900">Change History</h3>
              </div>
              <button 
                onClick={() => setShowHistoryModal(false)} 
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {loadingHistory ? (
                <div className="flex items-center justify-center h-48">
                  <LoadingSpinner size="lg" />
                </div>
              ) : changeHistory.length === 0 ? (
                <div className="text-center py-12">
                  <History className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-600 font-medium">No change history found</p>
                  <p className="text-sm text-gray-400 mt-1">
                    Changes will appear here once you create, update, or delete slots
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {changeHistory.map((change) => (
                    <div key={change.id} className="bg-white rounded-lg p-4 border-2 border-gray-200 hover:border-gray-300 transition-colors">
                      {/* Header with action and time */}
                      <div className="flex items-start justify-between mb-3">
                        <div>
                          <h4 className="font-semibold text-gray-900 text-base mb-1">
                            {getChangeDescription(change)}
                          </h4>
                          <p className="text-sm text-gray-600">
                            by {change.users?.title_prefix} {change.users?.full_name || 'Unknown'}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className={`inline-block px-2 py-1 rounded text-xs font-semibold mb-1 ${getHistoryBadge(change).className}`}>
                            {getHistoryBadge(change).label}
                          </span>
                          <p className="text-xs text-gray-500 mt-1">
                            {new Date(change.created_at).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                              hour12: true
                            })}
                          </p>
                        </div>
                      </div>

                      {/* HOD review status, for requests sent to the HOD */}
                      {(change.status !== 'approved' || change.reviewed_by) && (
                        <div className={`mb-3 rounded px-3 py-2 text-sm ${
                          change.status === 'pending' ? 'bg-amber-50 text-amber-900'
                            : change.status === 'rejected' ? 'bg-red-50 text-red-800'
                            : 'bg-green-50 text-green-800'
                        }`}>
                          <p className="font-medium">
                            {change.status === 'pending'
                              ? 'Waiting for HOD approval'
                              : `${change.status === 'rejected' ? 'Rejected' : 'Approved'} by ${change.reviewer
                                  ? `${change.reviewer.title_prefix || ''} ${change.reviewer.full_name}`.trim()
                                  : 'the HOD'}`}
                          </p>
                          {change.review_note && <p className="mt-0.5 italic">“{change.review_note}”</p>}
                        </div>
                      )}

                      {/* Change details (section-wide events have none) */}
                      {['create', 'update', 'delete'].includes(change.change_type) && (
                      <div className="bg-gray-50 rounded p-3 text-sm">
                        {change.change_type === 'create' && (
                          <div className="space-y-1">
                            {formatChangeData(change, false).split('\n').map((line, idx) => (
                              <p key={idx} className="text-gray-700">{line}</p>
                            ))}
                          </div>
                        )}

                        {change.change_type === 'update' && (
                          <div className="space-y-3">
                            <div>
                              <span className="font-medium text-gray-700 block mb-1">Before:</span>
                              <div className="space-y-1 pl-3">
                                {formatChangeData(change, true).split('\n').map((line, idx) => (
                                  <p key={idx} className="text-gray-600">{line}</p>
                                ))}
                              </div>
                            </div>
                            <div className="border-t border-gray-200 pt-2">
                              <span className="font-medium text-gray-700 block mb-1">After:</span>
                              <div className="space-y-1 pl-3">
                                {formatChangeData(change, false).split('\n').map((line, idx) => (
                                  <p key={idx} className="text-gray-600">{line}</p>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        {change.change_type === 'delete' && (
                          <div className="space-y-1">
                            {formatChangeData(change, true).split('\n').map((line, idx) => (
                              <p key={idx} className="text-gray-700">{line}</p>
                            ))}
                          </div>
                        )}
                      </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-gray-200">
              <button 
                onClick={() => setShowHistoryModal(false)} 
                className="w-full btn-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish Warning Dialog */}
      {showPublishWarning && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div className="flex items-center space-x-2">
                <div className="w-10 h-10 bg-yellow-100 rounded-full flex items-center justify-center">
                  <svg className="w-6 h-6 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <h3 className="text-lg font-semibold text-gray-900">Conflicts Detected</h3>
              </div>
              <button 
                onClick={() => setShowPublishWarning(false)} 
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <p className="text-gray-700 mb-4">
                The timetable has <span className="font-semibold text-red-600">{publishConflicts.length} slot(s) with conflicts</span>. 
                Publishing with conflicts may cause scheduling issues. Do you want to proceed anyway?
              </p>

              <div className="space-y-3">
                {publishConflicts.map((conflict, index) => (
                  <div key={index} className="bg-red-50 border border-red-200 rounded-lg p-4">
                    <div className="flex items-start space-x-3">
                      <div className="flex-shrink-0">
                        <div className="w-8 h-8 bg-red-100 rounded-full flex items-center justify-center">
                          <span className="text-red-600 font-semibold text-sm">{index + 1}</span>
                        </div>
                      </div>
                      <div className="flex-1">
                        <h4 className="font-semibold text-red-900 mb-1">
                          {conflict.course} - {conflict.time}
                        </h4>
                        <ul className="space-y-1">
                          {conflict.conflicts.map((msg, idx) => (
                            <li key={idx} className="text-sm text-red-700">
                              • {msg}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-gray-200">
              <div className="flex space-x-3">
                <button 
                  onClick={() => setShowPublishWarning(false)} 
                  className="flex-1 btn-secondary"
                  disabled={publishing}
                >
                  Cancel
                </button>
                <button 
                  onClick={publishTimetable} 
                  className="flex-1 bg-yellow-600 text-white px-4 py-2 rounded-lg hover:bg-yellow-700 transition-colors font-medium text-sm"
                  disabled={publishing}
                >
                  {publishing ? 'Publishing...' : 'Publish Anyway'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clear All Slots Confirmation Dialog */}
      {showClearConfirm && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div className="flex items-center space-x-2">
                <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                  <Trash2 className="w-5 h-5 text-red-600" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900">Clear All Slots</h3>
              </div>
              <button 
                onClick={() => setShowClearConfirm(false)} 
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
                disabled={clearing}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="px-6 py-4">
              <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
                <div className="flex items-start space-x-3">
                  <svg className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <div className="text-sm text-red-800">
                    <p className="font-semibold mb-1">
                      {needsApproval ? 'Warning: the HOD must approve this request.' : 'Warning: this removes every class at once.'}
                    </p>
                    <p>You are about to delete <strong>all {timetableSlots.length} slot(s)</strong> from this timetable.</p>
                  </div>
                </div>
              </div>

              <p className="text-sm text-gray-600">
                {needsApproval
                  ? 'HOD approval is on, so this sends a request to the HOD. The classes are removed when the HOD approves it.'
                  : 'Are you sure you want to clear the entire timetable? This will remove all scheduled classes for this section. You can bring them back with Undo (Ctrl+Z).'}
              </p>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-gray-200">
              <div className="flex space-x-3">
                <button 
                  onClick={() => setShowClearConfirm(false)} 
                  className="flex-1 btn-secondary"
                  disabled={clearing}
                >
                  Cancel
                </button>
                <button 
                  onClick={clearAllSlots} 
                  className="flex-1 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors font-medium text-sm disabled:opacity-50"
                  disabled={clearing}
                >
                  {clearing ? (needsApproval ? 'Sending...' : 'Clearing...') : (needsApproval ? 'Send request to HOD' : 'Yes, Clear All Slots')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Copy the timetable to another section */}
      {showGenerateModal && (
        <AutoGenerateModal
          section={sections.find(s => s.id === selectedSection) || { id: selectedSection, name: 'Section' }}
          assignments={courseAssignments}
          rooms={rooms}
          existingCount={timetableSlots.length}
          blocked={generateBlocked}
          needsApproval={needsApproval}
          loadContext={loadValidationContext}
          unavailable={unavailable}
          onApply={applyGenerated}
          onClose={() => setShowGenerateModal(false)}
        />
      )}

      {showCopyModal && (
        <CopyTimetableModal
          sourceName={sections.find(s => s.id === selectedSection)?.name || 'This section'}
          targets={copyTargets}
          needsApproval={needsApproval}
          loadPlan={planCopy}
          onConfirm={executeCopy}
          onClose={() => setShowCopyModal(false)}
        />
      )}
    </div>
  )
}

export default TimetablePage
