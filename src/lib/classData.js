// Classes (timetable slots) with their course, teacher, section, group and
// room, for the leave, makeup, attendance and missed-hours screens.
import { supabase } from './supabase'
import { dayLabel, slotRangeLabel } from './timetable'

export const SLOT_COLUMNS = 'id, day, start_slot, end_slot, room_id, section_id, special_group_id, course_assignment_id, is_published'

const byId = (rows) => Object.fromEntries((rows || []).map(r => [r.id, r]))
const unique = (list) => [...new Set(list.filter(Boolean))]
const check = (...results) => results.forEach(r => { if (r.error) throw r.error })
const none = { data: [] }

export const personName = (t) => (t ? `${t.title_prefix || ''} ${t.full_name}`.trim() : '')
export const classLabel = (s) => `${s?.course?.short_code || 'Class'} · ${s?.section?.name || ''}${s?.group ? ` (${s.group.name})` : ''}`
export const classTime = (s) => (s ? `${dayLabel(s.day)} ${slotRangeLabel(s.start_slot, s.end_slot)}` : '')

export const enrichSlots = async (slots) => {
  if (!slots.length) return []
  const assignmentIds = unique(slots.map(s => s.course_assignment_id))
  const sectionIds = unique(slots.map(s => s.section_id))
  const roomIds = unique(slots.map(s => s.room_id))
  const [assignmentsRes, sectionsRes, roomsRes] = await Promise.all([
    assignmentIds.length ? supabase.from('course_assignments').select('id, course_id, teacher_id, special_group_id').in('id', assignmentIds) : none,
    sectionIds.length ? supabase.from('sections').select('id, name, semester_id').in('id', sectionIds) : none,
    roomIds.length ? supabase.from('rooms').select('id, room_number, type').in('id', roomIds) : none,
  ])
  check(assignmentsRes, sectionsRes, roomsRes)
  const assignments = assignmentsRes.data || []
  const courseIds = unique(assignments.map(a => a.course_id))
  const teacherIds = unique(assignments.map(a => a.teacher_id))
  const groupIds = unique(assignments.map(a => a.special_group_id))
  const [coursesRes, teachersRes, groupsRes] = await Promise.all([
    courseIds.length ? supabase.from('courses').select('id, name, short_code, credit_hours, course_type').in('id', courseIds) : none,
    teacherIds.length ? supabase.from('users').select('id, full_name, title_prefix').in('id', teacherIds) : none,
    groupIds.length ? supabase.from('special_groups').select('id, name').in('id', groupIds) : none,
  ])
  check(coursesRes, teachersRes, groupsRes)
  const a = byId(assignments)
  const courses = byId(coursesRes.data)
  const teachers = byId(teachersRes.data)
  const groups = byId(groupsRes.data)
  const sections = byId(sectionsRes.data)
  const rooms = byId(roomsRes.data)
  return slots.map(s => {
    const asg = a[s.course_assignment_id]
    const course = courses[asg?.course_id] || null
    return {
      ...s,
      teacher_id: asg?.teacher_id || null,
      special_group_id: s.special_group_id ?? asg?.special_group_id ?? null,
      course,
      course_type: course?.course_type || null,
      teacher: teachers[asg?.teacher_id] || null,
      section: sections[s.section_id] || null,
      group: groups[asg?.special_group_id] || null,
      room: rooms[s.room_id] || null,
    }
  })
}

export const loadSlots = async (ids) => {
  const list = unique(ids)
  if (!list.length) return {}
  const { data, error } = await supabase.from('timetable_slots').select(SLOT_COLUMNS).in('id', list)
  if (error) throw error
  return byId(await enrichSlots(data || []))
}

// Classes of every section of a semester (published only, by default)
export const loadSemesterClasses = async (semesterId, { publishedOnly = true } = {}) => {
  const { data: sections, error } = await supabase.from('sections').select('id').eq('semester_id', semesterId)
  if (error) throw error
  if (!sections?.length) return []
  let query = supabase.from('timetable_slots').select(SLOT_COLUMNS).in('section_id', sections.map(s => s.id))
  if (publishedOnly) query = query.eq('is_published', true)
  const { data, error: slotsError } = await query
  if (slotsError) throw slotsError
  return enrichSlots(data || [])
}

// Makeup classes with their original class, as plain rows the clash check can use
export const withOriginal = (makeups, slots) => makeups.map(m => {
  const s = slots[m.original_slot_id]
  return { ...m, original: s || null, section_id: s?.section_id, special_group_id: s?.special_group_id, teacher_id: s?.teacher_id }
})
