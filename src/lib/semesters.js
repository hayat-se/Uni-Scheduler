import { supabase } from './supabase'
import { todayIso } from './dates'

// The department's semesters, newest first
export const loadSemesters = async (departmentId) => {
  const { data, error } = await supabase
    .from('semesters')
    .select('id, name, start_date, end_date, is_active')
    .eq('department_id', departmentId)
    .order('start_date', { ascending: false })
  if (error) throw error
  return data || []
}

// The semester running today, else the active one, else the newest
export const currentSemester = (semesters, today = todayIso()) =>
  semesters.find(s => s.start_date <= today && today <= s.end_date) ||
  semesters.find(s => s.is_active) || semesters[0] || null
