// Data loading for the Teacher portal. Row-Level Security limits teachers to
// their own department and to published timetable slots.
import { supabase } from './supabase'

// Department semesters, newest first
export const fetchSemesters = async (departmentId) => {
  const { data, error } = await supabase
    .from('semesters')
    .select('id, name')
    .eq('department_id', departmentId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

const byId = (rows) => Object.fromEntries((rows || []).map(r => [r.id, r]))

// The teacher's course assignments for a semester, and their published classes
export const fetchTeacherSchedule = async (teacherId, semesterId) => {
  const { data: assignments, error } = await supabase
    .from('course_assignments')
    .select('id, course_id, section_id, special_group_id')
    .eq('teacher_id', teacherId)
    .eq('semester_id', semesterId)
  if (error) throw error
  if (!assignments?.length) return { assignments: [], slots: [] }

  const courseIds = [...new Set(assignments.map(a => a.course_id))]
  const sectionIds = [...new Set(assignments.map(a => a.section_id))]
  const groupIds = [...new Set(assignments.map(a => a.special_group_id).filter(Boolean))]

  const [coursesRes, sectionsRes, slotsRes, groupsRes] = await Promise.all([
    supabase.from('courses').select('id, name, short_code, credit_hours, course_type').in('id', courseIds),
    supabase.from('sections').select('id, name').in('id', sectionIds),
    supabase.from('timetable_slots')
      .select('id, day, start_slot, end_slot, room_id, course_assignment_id, section_id')
      .in('course_assignment_id', assignments.map(a => a.id))
      .eq('is_published', true),
    groupIds.length ? supabase.from('special_groups').select('id, name').in('id', groupIds) : { data: [] },
  ])
  if (coursesRes.error) throw coursesRes.error
  if (groupsRes.error) throw groupsRes.error
  if (sectionsRes.error) throw sectionsRes.error
  if (slotsRes.error) throw slotsRes.error

  const roomIds = [...new Set((slotsRes.data || []).map(s => s.room_id).filter(Boolean))]
  const roomsRes = roomIds.length
    ? await supabase.from('rooms').select('id, room_number, type').in('id', roomIds)
    : { data: [] }
  if (roomsRes.error) throw roomsRes.error

  const courses = byId(coursesRes.data)
  const sections = byId(sectionsRes.data)
  const rooms = byId(roomsRes.data)
  const groups = byId(groupsRes.data)

  const enrichedAssignments = assignments.map(a => ({
    ...a,
    course: courses[a.course_id] || null,
    section: sections[a.section_id] || null,
    group: groups[a.special_group_id] || null,
  }))
  const assignmentMap = byId(enrichedAssignments)
  const slots = (slotsRes.data || []).map(s => {
    const a = assignmentMap[s.course_assignment_id]
    return {
      ...s,
      course: a?.course || null,
      section: a?.section || null,
      group: a?.group || null,
      room: rooms[s.room_id] || null,
    }
  })

  return { assignments: enrichedAssignments, slots }
}
