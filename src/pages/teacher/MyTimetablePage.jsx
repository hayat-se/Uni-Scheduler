import { useEffect, useState } from 'react'
import { CalendarDays, Download } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../contexts/AuthContext'
import { fetchSemesters, fetchTeacherSchedule } from '../../lib/teacherData'
import { buildColorMap, COURSE_COLORS } from '../../lib/timetable'
import TimetableGrid from '../../components/TimetableGrid'
import LoadingSpinner from '../../components/LoadingSpinner'
import { exportTimetablePdf, courseTableRows } from '../../lib/pdfExport'

const MyTimetablePage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [semesterId, setSemesterId] = useState('')
  const [schedule, setSchedule] = useState({ assignments: [], slots: [] })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!profile?.department_id) return
    fetchSemesters(profile.department_id)
      .then(data => {
        setSemesters(data)
        if (data.length) setSemesterId(data[0].id)
        else setLoading(false)
      })
      .catch(() => { toast.error('Failed to load semesters'); setLoading(false) })
  }, [profile])

  useEffect(() => {
    if (!semesterId || !profile?.id) return
    setLoading(true)
    fetchTeacherSchedule(profile.id, semesterId)
      .then(setSchedule)
      .catch(() => toast.error('Failed to load your timetable'))
      .finally(() => setLoading(false))
  }, [semesterId, profile])

  const { assignments, slots } = schedule
  const colorMap = buildColorMap(slots.map(s => s.course?.short_code))
  const hoursFor = (assignmentId) => slots
    .filter(s => s.course_assignment_id === assignmentId)
    .reduce((sum, s) => sum + (s.end_slot - s.start_slot + 1), 0)

  const handleExportPdf = async () => {
    const semesterName = semesters.find(s => s.id === semesterId)?.name || ''
    const name = `${profile?.title_prefix || ''} ${profile?.full_name || ''}`.trim()
    try {
      await exportTimetablePdf({
        title: `Teacher Timetable: ${name}`,
        details: [profile?.department?.name, semesterName],
        slots,
        colorKey: (s) => s.course?.short_code,
        cellLines: (s) => [s.course?.short_code, [s.section?.name, s.group?.name].filter(Boolean).join(' · '), s.room?.room_number],
        table: {
          columns: [
            { header: 'Code', weight: 1 }, { header: 'Course', weight: 3 }, { header: 'Section', weight: 1.5 },
            { header: 'Room(s)', weight: 1.6 }, { header: 'Periods / week', weight: 1.2 },
          ],
          rows: courseTableRows(slots, s => ({
            key: s.course_assignment_id,
            code: s.course?.short_code || '',
            name: s.course?.name || '',
            section: [s.section?.name, s.group?.name].filter(Boolean).join(' · '),
            room: s.room?.room_number,
          })).map(r => [r.code, r.name, r.section, [...r.rooms].join(', '), String(r.hours)]),
        },
        fileName: `${name}_${semesterName}_timetable.pdf`,
      })
    } catch (err) {
      console.error('handleExportPdf:', err)
      toast.error('Failed to export the PDF')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">My Timetable</h1>
          <p className="text-gray-500 text-sm mt-1">Your published classes across all sections</p>
        </div>
        {!loading && slots.length > 0 && (
          <button onClick={handleExportPdf} className="btn-secondary flex items-center text-sm flex-shrink-0">
            <Download className="w-4 h-4 mr-1.5" /> Export PDF
          </button>
        )}
      </div>

      {semesters.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Semester</label>
          <select value={semesterId} onChange={(e) => setSemesterId(e.target.value)} className="input-field sm:max-w-xs">
            {semesters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-48"><LoadingSpinner size="lg" /></div>
      ) : semesters.length === 0 || assignments.length === 0 ? (
        <EmptyState
          title="No courses assigned"
          text={semesters.length === 0
            ? 'Your department has not set up a semester yet.'
            : 'Your HOD has not assigned you any courses in this semester.'}
        />
      ) : (
        <>
          {slots.length === 0 ? (
            <EmptyState title="Timetable not published yet"
              text="Your classes will appear here once the Coordinator publishes the section timetables." />
          ) : (
            <TimetableGrid
              slots={slots}
              colorFor={(s) => colorMap[s.course?.short_code] || COURSE_COLORS[0]}
              renderSlot={(s) => (
                <>
                  <p className="font-semibold truncate">{s.course?.short_code}</p>
                  <p className="truncate opacity-80">{[s.section?.name, s.group?.name].filter(Boolean).join(' · ')}</p>
                  <p className="truncate opacity-70">{s.room?.room_number}</p>
                </>
              )}
            />
          )}

          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-900">My courses this semester</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-100 text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    {['Course', 'Section', 'Type', 'Scheduled hours / week'].map(h => (
                      <th key={h} className="px-5 py-2.5 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {assignments.map(a => {
                    const hours = hoursFor(a.id)
                    const expected = a.course?.course_type === 'lab' ? 3 : a.course?.credit_hours
                    return (
                      <tr key={a.id}>
                        <td className="px-5 py-3">
                          <p className="font-medium text-gray-900">{a.course?.name}</p>
                          <p className="text-xs text-gray-500">{a.course?.short_code} · {a.course?.credit_hours} CH</p>
                        </td>
                        <td className="px-5 py-3 text-gray-700">{[a.section?.name, a.group?.name].filter(Boolean).join(' · ')}</td>
                        <td className="px-5 py-3">
                          <span className={`badge ${a.course?.course_type === 'lab' ? 'badge-warning' : 'badge-info'}`}>
                            {a.course?.course_type}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-gray-700">
                          {hours} {expected ? <span className="text-gray-400">of {expected}</span> : null}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

const EmptyState = ({ title, text }) => (
  <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
    <CalendarDays className="w-12 h-12 text-gray-300 mx-auto mb-3" />
    <p className="text-gray-600 font-medium">{title}</p>
    <p className="text-sm text-gray-400 mt-1">{text}</p>
  </div>
)

export default MyTimetablePage
