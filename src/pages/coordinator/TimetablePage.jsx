import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { CalendarDays } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'

const TimetablePage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [sections, setSections] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [selectedSection, setSelectedSection] = useState('')
  const [loading, setLoading] = useState(false)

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
            /* Timetable grid will be implemented in Task 2 */
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <CalendarDays className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-600 font-medium">Timetable grid coming soon</p>
              <p className="text-sm text-gray-400 mt-1">
                Selected: {sections.find(s => s.id === selectedSection)?.name}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default TimetablePage
