import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { CalendarDays, X, History, CheckCircle, XCircle, Trash2 } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
const SLOTS = [
  { n: 1, label: '8:30–9:25' },
  { n: 2, label: '9:30–10:25' },
  { n: 3, label: '10:30–11:25' },
  { n: 4, label: '11:30–12:25' },
  { n: 5, label: '12:30–1:25' },
  { n: 6, label: '1:30–2:25' },
  { n: 7, label: '2:30–3:25' },
  { n: 8, label: '3:30–4:25' },
  { n: 9, label: '4:30–5:25' },
]

const COURSE_COLORS = [
  'bg-blue-100 text-blue-800 border-blue-200',
  'bg-purple-100 text-purple-800 border-purple-200',
  'bg-green-100 text-green-800 border-green-200',
  'bg-orange-100 text-orange-800 border-orange-200',
  'bg-pink-100 text-pink-800 border-pink-200',
  'bg-teal-100 text-teal-800 border-teal-200',
  'bg-yellow-100 text-yellow-800 border-yellow-200',
  'bg-red-100 text-red-800 border-red-200',
]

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
    if (selectedSection) {
      fetchTimetable()
      fetchCourseAssignments()
      fetchRooms()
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

  const fetchSemesters = async () => {
    try {
      const { data, error } = await supabase
        .from('semesters')
        .select('id, name')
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
        .select('id, day, start_slot, end_slot, slot_type, is_published, room_id, course_assignment_id')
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
          .select('id, teacher_id, course_id')
          .in('id', assignmentIds)

        // Fetch teachers and courses
        const teacherIds = [...new Set((assignments || []).map(a => a.teacher_id).filter(Boolean))]
        const courseIds  = [...new Set((assignments || []).map(a => a.course_id).filter(Boolean))]

        let teachersMap = {}
        let coursesMap  = {}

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

        ;(assignments || []).forEach(a => {
          assignmentsMap[a.id] = {
            ...a,
            teacher: teachersMap[a.teacher_id] || null,
            course:  coursesMap[a.course_id]   || null,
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

  const fetchCourseAssignments = async () => {
    try {
      const { data, error } = await supabase
        .from('course_assignments')
        .select('id, course_id, teacher_id')
        .eq('section_id', selectedSection)

      if (error) throw error

      if (!data || data.length === 0) {
        setCourseAssignments([])
        return
      }

      // Fetch courses separately
      const courseIds = [...new Set(data.map(a => a.course_id).filter(Boolean))]
      
      let coursesMap = {}
      if (courseIds.length > 0) {
        const { data: courses, error: coursesError } = await supabase
          .from('courses')
          .select('id, name, short_code, credit_hours, course_type')
          .in('id', courseIds)
        
        if (coursesError) throw coursesError
        
        ;(courses || []).forEach(c => { coursesMap[c.id] = c })
      }

      // Fetch teachers separately
      const teacherIds = [...new Set(data.map(a => a.teacher_id).filter(Boolean))]
      
      let teachersMap = {}
      if (teacherIds.length > 0) {
        const { data: teachers, error: teachersError } = await supabase
          .from('users')
          .select('id, full_name, title_prefix')
          .in('id', teacherIds)
        
        if (teachersError) throw teachersError
        
        ;(teachers || []).forEach(t => { teachersMap[t.id] = t })
      }

      // Enrich assignments with course and teacher data
      const enriched = data.map(a => ({
        ...a,
        courses: coursesMap[a.course_id] || null,
        users: teachersMap[a.teacher_id] || null,
      }))

      setCourseAssignments(enriched)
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

  const handleCellClick = (day, slotNum) => {
    // Check if this is Friday Jumma Break
    if (isFriday12to2(day, slotNum)) {
      return
    }

    // A published timetable is read-only
    if (isPublished) {
      toast.error('This timetable is published. Unpublish it to make changes.')
      return
    }

    // Check if there's already a slot here
    const existingSlot = getSlotForCell(day, slotNum)
    if (existingSlot) {
      // Open edit modal with existing slot data
      const duration = existingSlot.end_slot - existingSlot.start_slot + 1
      setEditForm({
        slot_id: existingSlot.id,
        course_assignment_id: existingSlot.course_assignment_id,
        room_id: existingSlot.room_id,
        day: existingSlot.day,
        start_slot: existingSlot.start_slot,
        duration: duration.toString()
      })
      setShowEditModal(true)
      return
    }

    // Open create modal with pre-filled data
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

      // Update timetable_slots table
      const { error } = await supabase
        .from('timetable_slots')
        .update(updateData)
        .eq('id', editForm.slot_id)

      if (error) throw error

      // Log the update to audit trail (non-blocking)
      logTimetableChange('update', editForm.slot_id, oldSlot, updateData)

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

      // Log the deletion to audit trail BEFORE deleting (non-blocking)
      // We do this first because after deletion, the foreign key won't exist
      await logTimetableChange('delete', editForm.slot_id, oldSlot, null)

      // Delete from timetable_slots table
      const { error } = await supabase
        .from('timetable_slots')
        .delete()
        .eq('id', editForm.slot_id)

      if (error) throw error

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
    } finally {
      setSubmitting(false)
    }
  }

  // Validation Functions

  const validateTeacherConflict = async (teacherId, day, startSlot, endSlot, excludeSlotId = null) => {
    try {
      // Query timetable_slots for same teacher at same day/time across all sections
      let query = supabase
        .from('timetable_slots')
        .select(`
          id,
          day,
          start_slot,
          end_slot,
          section_id,
          course_assignment_id,
          sections!inner(name)
        `)
        .eq('day', day)

      // Exclude current slot when editing
      if (excludeSlotId) {
        query = query.neq('id', excludeSlotId)
      }

      const { data: slots, error } = await query

      if (error) throw error

      if (!slots || slots.length === 0) return null

      // Get course assignments to find teacher IDs
      const assignmentIds = [...new Set(slots.map(s => s.course_assignment_id).filter(Boolean))]
      
      if (assignmentIds.length === 0) return null

      const { data: assignments, error: assignmentsError } = await supabase
        .from('course_assignments')
        .select('id, teacher_id')
        .in('id', assignmentIds)

      if (assignmentsError) throw assignmentsError

      // Filter slots that belong to the same teacher
      const teacherSlots = slots.filter(slot => {
        const assignment = assignments.find(a => a.id === slot.course_assignment_id)
        return assignment?.teacher_id === teacherId
      })

      // Check for overlapping time slots
      for (const slot of teacherSlots) {
        // Check if time ranges overlap
        const hasOverlap = !(endSlot < slot.start_slot || startSlot > slot.end_slot)
        
        if (hasOverlap) {
          // Get teacher name for error message
          const { data: teacher } = await supabase
            .from('users')
            .select('full_name, title_prefix')
            .eq('id', teacherId)
            .single()

          const teacherName = teacher ? `${teacher.title_prefix} ${teacher.full_name}` : 'Teacher'
          const timeRange = `${SLOTS[slot.start_slot - 1]?.label || slot.start_slot}-${SLOTS[slot.end_slot - 1]?.label || slot.end_slot}`
          const sectionName = slot.sections?.name || 'another section'
          
          return {
            type: 'teacher_conflict',
            message: `${teacherName} is already scheduled in ${sectionName} at ${day.charAt(0).toUpperCase() + day.slice(1)} ${timeRange}`
          }
        }
      }

      return null
    } catch (err) {
      console.error('validateTeacherConflict error:', err)
      return {
        type: 'validation_error',
        message: 'Failed to validate teacher availability'
      }
    }
  }

  const validateRoomConflict = async (roomId, day, startSlot, endSlot, excludeSlotId = null) => {
    try {
      // Query timetable_slots for same room at same day/time across all sections
      let query = supabase
        .from('timetable_slots')
        .select(`
          id,
          day,
          start_slot,
          end_slot,
          room_id,
          sections!inner(name)
        `)
        .eq('room_id', roomId)
        .eq('day', day)

      // Exclude current slot when editing
      if (excludeSlotId) {
        query = query.neq('id', excludeSlotId)
      }

      const { data: slots, error } = await query

      if (error) throw error

      if (!slots || slots.length === 0) return null

      // Check for overlapping time slots
      for (const slot of slots) {
        // Check if time ranges overlap
        const hasOverlap = !(endSlot < slot.start_slot || startSlot > slot.end_slot)
        
        if (hasOverlap) {
          // Get room details for error message
          const { data: room } = await supabase
            .from('rooms')
            .select('room_number')
            .eq('id', roomId)
            .single()

          const roomNumber = room?.room_number || 'Room'
          const timeRange = `${SLOTS[slot.start_slot - 1]?.label || slot.start_slot}-${SLOTS[slot.end_slot - 1]?.label || slot.end_slot}`
          const sectionName = slot.sections?.name || 'another section'
          
          return {
            type: 'room_conflict',
            message: `Room ${roomNumber} is already booked in ${sectionName} at ${day.charAt(0).toUpperCase() + day.slice(1)} ${timeRange}`
          }
        }
      }

      return null
    } catch (err) {
      console.error('validateRoomConflict error:', err)
      return {
        type: 'validation_error',
        message: 'Failed to validate room availability'
      }
    }
  }

  const validateSectionConflict = async (sectionId, day, startSlot, endSlot, excludeSlotId = null) => {
    try {
      // Query timetable_slots for same section at same day/time
      let query = supabase
        .from('timetable_slots')
        .select(`
          id,
          day,
          start_slot,
          end_slot,
          course_assignment_id
        `)
        .eq('section_id', sectionId)
        .eq('day', day)

      // Exclude current slot when editing
      if (excludeSlotId) {
        query = query.neq('id', excludeSlotId)
      }

      const { data: slots, error } = await query

      if (error) throw error

      if (!slots || slots.length === 0) return null

      // Check for overlapping time slots
      for (const slot of slots) {
        // Check if time ranges overlap
        const hasOverlap = !(endSlot < slot.start_slot || startSlot > slot.end_slot)
        
        if (hasOverlap) {
          // Get section name for error message
          const { data: section } = await supabase
            .from('sections')
            .select('name')
            .eq('id', sectionId)
            .single()

          const sectionName = section?.name || 'Section'
          const timeRange = `${SLOTS[slot.start_slot - 1]?.label || slot.start_slot}-${SLOTS[slot.end_slot - 1]?.label || slot.end_slot}`
          
          return {
            type: 'section_conflict',
            message: `Section ${sectionName} already has a class at ${day.charAt(0).toUpperCase() + day.slice(1)} ${timeRange}`
          }
        }
      }

      return null
    } catch (err) {
      console.error('validateSectionConflict error:', err)
      return {
        type: 'validation_error',
        message: 'Failed to validate section availability'
      }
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

  const validateTheory3CHRules = async (courseAssignmentId, sectionId, day, startSlot, endSlot, excludeSlotId = null) => {
    try {
      // Get the course info first
      const assignment = courseAssignments.find(a => a.id === courseAssignmentId)
      if (!assignment?.courses) return null
      
      const course = assignment.courses
      
      // Check if this is a 3 CH theory course
      if (course.credit_hours !== 3 || course.course_type !== 'theory') {
        return null
      }
      
      // Calculate current slot duration
      const currentSlotDuration = endSlot - startSlot + 1
      
      // Rule: 3 CH theory must be split into 1 slot + 2 slots on different days
      // Valid durations: 1 or 2
      if (currentSlotDuration !== 1 && currentSlotDuration !== 2) {
        return {
          type: 'theory_3ch_violation',
          message: 'Theory courses (3 CH) must be split: 1 slot on one day and 2 consecutive slots on another day'
        }
      }
      
      // Query all slots for the same course_assignment_id in the section
      let query = supabase
        .from('timetable_slots')
        .select('id, day, start_slot, end_slot')
        .eq('section_id', sectionId)
        .eq('course_assignment_id', courseAssignmentId)
      
      // Exclude current slot when editing
      if (excludeSlotId) {
        query = query.neq('id', excludeSlotId)
      }
      
      const { data: existingSlots, error } = await query
      
      if (error) throw error
      
      // If this is the first slot being created, allow it (will validate when second slot is added)
      if (!existingSlots || existingSlots.length === 0) {
        return null
      }
      
      // If there's already 2 or more slots, don't allow more
      if (existingSlots.length >= 2) {
        return {
          type: 'theory_3ch_violation',
          message: 'Theory courses (3 CH) can only have 2 separate slot entries (1 slot + 2 slots)'
        }
      }
      
      // There's exactly 1 existing slot - validate the combination
      const existingSlot = existingSlots[0]
      const existingDuration = existingSlot.end_slot - existingSlot.start_slot + 1
      
      // Check if slots are on different days
      if (existingSlot.day === day) {
        return {
          type: 'theory_3ch_violation',
          message: 'Theory courses (3 CH) must be split across different days'
        }
      }
      
      // Check if we have the correct combination: one 1-slot and one 2-slot
      const durations = [currentSlotDuration, existingDuration].sort()
      
      if (durations[0] !== 1 || durations[1] !== 2) {
        return {
          type: 'theory_3ch_violation',
          message: 'Theory courses (3 CH) must be split: 1 slot on one day and 2 consecutive slots on another day'
        }
      }
      
      return null
    } catch (err) {
      console.error('validateTheory3CHRules error:', err)
      return {
        type: 'validation_error',
        message: 'Failed to validate 3 CH theory course rules'
      }
    }
  }

  // Master Validation Function
  const validateSlot = async (slotData, excludeSlotId = null) => {
    const errors = []
    
    const { 
      course_assignment_id, 
      room_id, 
      day, 
      start_slot, 
      end_slot 
    } = slotData
    
    // Get course and teacher info
    const assignment = courseAssignments.find(a => a.id === course_assignment_id)
    if (!assignment?.courses) {
      errors.push('Course information not found')
      return errors
    }
    
    const course = assignment.courses
    const teacherId = assignment.teacher_id
    
    // 1. Validate Jumma Break (synchronous)
    const jummaBreakViolation = validateJummaBreak(day, start_slot, end_slot)
    if (jummaBreakViolation) {
      errors.push(jummaBreakViolation.message)
    }
    
    // 2. Validate Lab Course Rules (synchronous)
    const labCourseViolation = validateLabCourseRules(course, room_id, start_slot, end_slot, rooms)
    if (labCourseViolation) {
      errors.push(labCourseViolation.message)
    }
    
    // 3. Validate Theory 2 CH Rules (synchronous)
    const theory2CHViolation = validateTheory2CHRules(course, start_slot, end_slot)
    if (theory2CHViolation) {
      errors.push(theory2CHViolation.message)
    }
    
    // 4. Validate Theory 3 CH Rules (async)
    const theory3CHViolation = await validateTheory3CHRules(
      course_assignment_id,
      selectedSection,
      day,
      start_slot,
      end_slot,
      excludeSlotId
    )
    if (theory3CHViolation) {
      errors.push(theory3CHViolation.message)
    }
    
    // 5. Validate Teacher Conflict (async)
    const teacherConflict = await validateTeacherConflict(
      teacherId,
      day,
      start_slot,
      end_slot,
      excludeSlotId
    )
    if (teacherConflict) {
      errors.push(teacherConflict.message)
    }
    
    // 6. Validate Room Conflict (async)
    const roomConflict = await validateRoomConflict(
      room_id,
      day,
      start_slot,
      end_slot,
      excludeSlotId
    )
    if (roomConflict) {
      errors.push(roomConflict.message)
    }
    
    // 7. Validate Section Conflict (async)
    const sectionConflict = await validateSectionConflict(
      selectedSection,
      day,
      start_slot,
      end_slot,
      excludeSlotId
    )
    if (sectionConflict) {
      errors.push(sectionConflict.message)
    }
    
    return errors
  }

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
        status: 'approved' // For now, all changes are auto-approved (HOD approval workflow is Task 29)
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
          users:changed_by (full_name, title_prefix)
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
    if (change.change_type === 'duplicate') return `Copied the timetable from another section (${classes})`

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

  // Handle Publish Timetable
  const handlePublishTimetable = async () => {
    if (!selectedSection || timetableSlots.length === 0) {
      toast.error('No timetable to publish')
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
          const timeRange = `${SLOTS[slot.start_slot - 1]?.label || slot.start_slot}-${SLOTS[slot.end_slot - 1]?.label || slot.end_slot}`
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

      // Send notifications to teachers and HOD (non-blocking)
      const notificationCount = await sendPublishNotifications()

      // Refresh timetable to show updated state
      await fetchTimetable()

      // Show success message with notification count
      if (notificationCount > 0) {
        toast.success(`Timetable published successfully. ${notificationCount} notification(s) sent.`)
      } else {
        toast.success('Timetable published successfully')
      }

      // Close warning dialog if it was open
      setShowPublishWarning(false)
      setPublishConflicts([])
    } catch (err) {
      console.error('publishTimetable error:', err)
      toast.error(`Failed to publish timetable: ${err.message}`)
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

  // Send notifications to teachers and HOD when timetable is published
  const sendPublishNotifications = async () => {
    try {
      // Get section and semester information
      const { data: section, error: sectionError } = await supabase
        .from('sections')
        .select('name, semester_id, semesters(name)')
        .eq('id', selectedSection)
        .single()

      if (sectionError) throw sectionError

      const sectionName = section?.name || 'Unknown Section'
      const semesterName = section?.semesters?.name || 'Unknown Semester'

      // Get all unique teachers assigned to courses in this timetable
      const teacherIds = [...new Set(
        timetableSlots
          .map(slot => slot.course_assignment?.teacher_id)
          .filter(Boolean)
      )]

      // Get HOD of the department
      const { data: hod, error: hodError } = await supabase
        .from('users')
        .select('id')
        .eq('department_id', profile.department_id)
        .eq('role', 'hod')
        .eq('is_active', true)
        .maybeSingle()

      if (hodError && hodError.code !== 'PGRST116') {
        // PGRST116 is "no rows returned" - it's okay if there's no HOD
        console.error('HOD query error:', hodError)
      }

      // Notification text
      const title = 'Timetable published'
      const body = `${sectionName} - ${semesterName}`

      // Prepare notifications array
      const notifications = []

      // Add notifications for teachers (link to teacher timetable view)
      if (teacherIds.length > 0) {
        teacherIds.forEach(teacherId => {
          notifications.push({
            recipient_id: teacherId,
            type: 'timetable_published',
            title,
            body,
            link: '/teacher/timetable',
            reference_id: selectedSection,
            reference_type: 'section'
          })
        })
      }

      // Add notification for HOD (link to HOD timetable view)
      if (hod?.id) {
        notifications.push({
          recipient_id: hod.id,
          type: 'timetable_published',
          title,
          body,
          link: `/hod/timetable?section=${selectedSection}`,
          reference_id: selectedSection,
          reference_type: 'section'
        })
      }

      if (notifications.length === 0) {
        console.log('No recipients found for notifications')
        return 0
      }

      // Insert notification records
      const { error: notificationError } = await supabase
        .from('notifications')
        .insert(notifications)

      if (notificationError) {
        // Log error but don't block publish operation
        console.error('Notification insert error:', notificationError)
        return 0
      }

      console.log(`Sent ${notifications.length} notification(s) for timetable publish`)
      return notifications.length
    } catch (err) {
      // Gracefully handle notification errors without blocking publish
      console.error('Failed to send publish notifications:', err)
      return 0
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

    setShowClearConfirm(true)
  }

  // Clear all slots for the selected section
  const clearAllSlots = async () => {
    setClearing(true)
    try {
      const slotCount = timetableSlots.length

      // Log BEFORE deleting to avoid foreign key constraint issues
      await logBulkDeletionEvent(slotCount)

      // Delete all timetable_slots for the selected section
      const { error } = await supabase
        .from('timetable_slots')
        .delete()
        .eq('section_id', selectedSection)

      if (error) throw error

      // Refresh timetable to show empty grid
      await fetchTimetable()

      // Show success message
      toast.success(`Successfully cleared ${slotCount} slot(s) from the timetable`)

      // Close confirmation dialog
      setShowClearConfirm(false)
    } catch (err) {
      console.error('clearAllSlots error:', err)
      toast.error(`Failed to clear slots: ${err.message}`)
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

  // Validate all displayed slots for conflict highlighting
  const validateAllSlots = async () => {
    if (!timetableSlots || timetableSlots.length === 0) {
      setSlotConflicts({})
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

      const errors = await validateSlot(slotData, slot.id)
      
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
  const getSlotForCell = (day, slotNum) => {
    return timetableSlots.find(s =>
      s.day === day &&
      slotNum >= s.start_slot &&
      slotNum <= s.end_slot
    )
  }

  // Helper to check if this is the starting slot (for colSpan rendering)
  const isSlotStart = (slot, slotNum) => slot?.start_slot === slotNum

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
                  <div className="flex items-center space-x-2">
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
                      <div className="flex items-center space-x-3 ml-4">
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
                  <div className="flex items-center space-x-2">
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
                        {SLOTS.map(slot => {
                          // Handle Friday Jumma Break (slots 5-6)
                          if (isFriday12to2(day, slot.n)) {
                            if (slot.n === 5) {
                              return (
                                <td key={slot.n} colSpan={2} className="px-2 py-2 text-center border-r border-gray-200 bg-green-50">
                                  <span className="text-xs text-green-700 font-medium">Jumma Break</span>
                                </td>
                              )
                            }
                            return null
                          }

                          // HEATMAP VIEW
                          if (showHeatmap) {
                            const key = `${day}-${slot.n}`
                            const conflictCount = heatmapData[key] || 0
                            const colorClass = getHeatmapColorClass(conflictCount)

                            return (
                              <td 
                                key={slot.n} 
                                className={`px-2 py-2 border-r border-gray-200 min-h-[60px] text-center ${colorClass}`}
                              >
                                <div className="flex items-center justify-center h-full min-h-[60px]">
                                  <span className="text-lg font-semibold">{conflictCount}</span>
                                </div>
                              </td>
                            )
                          }

                          // NORMAL VIEW
                          // Check if there's a slot for this cell
                          const slotData = getSlotForCell(day, slot.n)
                          
                          // Empty cell - no slot scheduled
                          if (!slotData) {
                            return (
                              <td 
                                key={slot.n} 
                                className="px-2 py-2 border-r border-gray-200 min-h-[60px] cursor-pointer hover:bg-gray-50 transition-colors"
                                onClick={() => handleCellClick(day, slot.n)}
                              >
                              </td>
                            )
                          }

                          // If this is not the start of the slot, skip (colSpan handles it)
                          if (!isSlotStart(slotData, slot.n)) return null

                          // Calculate colSpan for multi-slot courses
                          const span = slotData.end_slot - slotData.start_slot + 1
                          const course = slotData.course_assignment?.course
                          const teacher = slotData.course_assignment?.teacher
                          const colorClass = colorMap[course?.short_code] || COURSE_COLORS[0]
                          
                          // Check if this slot has conflicts
                          const conflicts = slotConflicts[slotData.id] || []
                          const hasConflicts = conflicts.length > 0
                          const conflictBorderClass = hasConflicts ? 'border-red-500 border-2' : ''

                          return (
                            <td key={slot.n} colSpan={span} className="px-1 py-1 border-r border-gray-200">
                              <div 
                                className={`rounded-lg border p-1.5 text-xs cursor-pointer hover:opacity-80 transition-opacity relative ${colorClass} ${conflictBorderClass}`}
                                onClick={() => handleCellClick(day, slot.n)}
                                title={hasConflicts ? conflicts.join('\n') : ''}
                              >
                                {hasConflicts && (
                                  <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
                                    {conflicts.length}
                                  </span>
                                )}
                                <p className="font-semibold truncate">{course?.short_code}</p>
                                <p className="truncate opacity-80">{teacher?.title_prefix} {teacher?.full_name}</p>
                                <p className="truncate opacity-70">{slotData.room?.room_number}</p>
                              </div>
                            </td>
                          )
                        })}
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
                      {assignment.courses?.short_code} - {assignment.courses?.name} 
                      ({assignment.users?.title_prefix} {assignment.users?.full_name})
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

              {/* Day and Start Slot (Pre-filled, read-only) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Day
                  </label>
                  <input
                    type="text"
                    value={createForm.day.charAt(0).toUpperCase() + createForm.day.slice(1)}
                    className="input-field bg-gray-50"
                    readOnly
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Start Slot
                  </label>
                  <input
                    type="text"
                    value={`S${createForm.start_slot}`}
                    className="input-field bg-gray-50"
                    readOnly
                  />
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
                  {submitting ? 'Creating...' : 'Create Slot'}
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
                      {assignment.courses?.short_code} - {assignment.courses?.name} 
                      ({assignment.users?.title_prefix} {assignment.users?.full_name})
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

              {/* Day and Start Slot (Pre-filled, read-only) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Day
                  </label>
                  <input
                    type="text"
                    value={editForm.day.charAt(0).toUpperCase() + editForm.day.slice(1)}
                    className="input-field bg-gray-50"
                    readOnly
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Start Slot
                  </label>
                  <input
                    type="text"
                    value={`S${editForm.start_slot}`}
                    className="input-field bg-gray-50"
                    readOnly
                  />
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
                  {submitting ? 'Updating...' : 'Update'}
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
                Are you sure you want to delete this timetable slot? This action cannot be undone.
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
                  {submitting ? 'Deleting...' : 'Delete'}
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
                          <span className={`inline-block px-2 py-1 rounded text-xs font-semibold mb-1 ${getChangeBadge(change.change_type).className}`}>
                            {getChangeBadge(change.change_type).label}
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
                    <p className="font-semibold mb-1">Warning: This action cannot be undone!</p>
                    <p>You are about to delete <strong>all {timetableSlots.length} slot(s)</strong> from this timetable.</p>
                  </div>
                </div>
              </div>

              <p className="text-sm text-gray-600">
                Are you sure you want to clear the entire timetable? This will remove all scheduled classes for this section.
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
                  {clearing ? 'Clearing...' : 'Yes, Clear All Slots'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default TimetablePage
