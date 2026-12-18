import { useEffect, useRef, useState } from 'react'
import { X, Sparkles, AlertTriangle, CheckCircle, Loader2, RefreshCw, Info } from 'lucide-react'
import { DAYS, SLOTS, buildColorMap, isJummaSlot, layoutDay } from '../lib/timetable'
import { GENERATOR_URL, buildGeneratorRequest, checkGeneratedSlots, runGenerator, wakeGenerator } from '../lib/generator'

const EFFORTS = [
  { seconds: 10, label: 'Quick', hint: 'about 10 seconds' },
  { seconds: 30, label: 'Thorough', hint: 'up to 30 seconds' },
]

/**
 * Generates a section's timetable with the genetic algorithm service, shows it,
 * and hands it to `onApply` (which saves it or sends it to the HOD).
 *
 * @param blocked      a reason generation is not possible right now, or null
 * @param loadContext  async () => ({ slots }) every class of the semester
 * @param unavailable  { teacherId: Set('monday-3') } periods teachers marked unavailable
 */
export default function AutoGenerateModal({
  section, assignments, rooms, existingCount, blocked, needsApproval, loadContext, unavailable, onApply, onClose,
}) {
  const [phase, setPhase] = useState('setup') // setup | waking | running | result | saving
  const [effort, setEffort] = useState(EFFORTS[0].seconds)
  const [result, setResult] = useState(null)  // { data, problems }
  const [error, setError] = useState(null)
  const controllerRef = useRef(null)

  useEffect(() => () => controllerRef.current?.abort(), [])

  const busy = phase === 'waking' || phase === 'running' || phase === 'saving'
  const notConfigured = !GENERATOR_URL
  const placeable = assignments.filter(a => a.courses)

  const generate = async () => {
    setError(null)
    setResult(null)
    const controller = new AbortController()
    controllerRef.current = controller
    try {
      setPhase('waking')
      const [ctx] = await Promise.all([loadContext(), wakeGenerator({ signal: controller.signal })])
      setPhase('running')
      const body = buildGeneratorRequest({
        section, assignments: placeable, rooms, semesterSlots: ctx.slots, unavailable,
        options: { time_limit: effort },
      })
      const data = await runGenerator(body, { signal: controller.signal, timeoutMs: (effort + 60) * 1000 })
      const problems = data.status === 'ok'
        ? checkGeneratedSlots({ slots: data.slots, sectionId: section.id, assignments: placeable, rooms, semesterSlots: ctx.slots })
        : data.problems || []
      setResult({ data, problems })
      setPhase('result')
    } catch (err) {
      if (controller.signal.aborted) return
      setError(err.message)
      setPhase('setup')
    }
  }

  const cancel = () => {
    controllerRef.current?.abort()
    setPhase(result ? 'result' : 'setup')
  }

  const apply = async () => {
    setPhase('saving')
    setError(null)
    try {
      await onApply(result.data)
    } catch (err) {
      setError(err.message)
      setPhase('result')
    }
  }

  const close = () => {
    if (phase === 'saving') return
    controllerRef.current?.abort()
    onClose()
  }

  const canApply = phase === 'result' && result?.data.status === 'ok' && result.problems.length === 0

  return (
    <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-3xl max-h-[92vh] flex flex-col" role="dialog" aria-modal="true" aria-labelledby="generate-title">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-5 h-5 text-purple-600" />
            <h3 id="generate-title" className="text-base font-semibold text-gray-900">Auto-generate {section.name}</h3>
          </div>
          <button onClick={close} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg" aria-label="Close" disabled={phase === 'saving'}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 overflow-y-auto text-sm">
          {(blocked || notConfigured) ? (
            <div className="flex items-start space-x-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-3">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{blocked || 'The timetable generator is not set up. Set VITE_GA_API_URL to the address of the generator service (see docs/DEPLOYMENT.md).'}</span>
            </div>
          ) : (
            <>
              {(phase === 'setup' || busy) && !result && (
                <div className="space-y-3 text-gray-700">
                  <p>
                    A genetic algorithm places the section&apos;s {placeable.length} course{placeable.length === 1 ? '' : 's'} so
                    that no teacher, room or student group is in two places at once. Other sections&apos; classes stay as they are.
                    It also tries to keep teachers out of the periods they marked unavailable, avoid Friday afternoons and
                    leave few gaps between classes.
                  </p>
                  {existingCount > 0 && (
                    <p className="flex items-start text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      <Info className="w-4 h-4 mr-1.5 mt-0.5 flex-shrink-0" />
                      The {existingCount} class{existingCount === 1 ? '' : 'es'} now in this timetable will be replaced when you apply the result.
                    </p>
                  )}
                  <fieldset>
                    <legend className="block text-sm font-medium text-gray-700 mb-1.5">Search</legend>
                    <div className="grid grid-cols-2 gap-2">
                      {EFFORTS.map(e => (
                        <label key={e.seconds} className={`flex flex-col border rounded-lg px-3 py-2 cursor-pointer ${effort === e.seconds ? 'border-purple-500 bg-purple-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                          <span className="flex items-center font-medium text-gray-900">
                            <input type="radio" name="effort" className="mr-2" checked={effort === e.seconds} onChange={() => setEffort(e.seconds)} disabled={busy} />
                            {e.label}
                          </span>
                          <span className="text-xs text-gray-500 ml-5">{e.hint}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
              )}

              {busy && phase !== 'saving' && (
                <div className="flex items-center space-x-3 bg-purple-50 border border-purple-200 text-purple-900 rounded-lg px-3 py-3" role="status">
                  <Loader2 className="w-5 h-5 animate-spin flex-shrink-0" />
                  <span>
                    {phase === 'waking'
                      ? 'Connecting to the generator. If it was asleep this can take up to a minute…'
                      : 'Searching for a good timetable…'}
                  </span>
                </div>
              )}

              {result && <GeneratedResult result={result} assignments={placeable} rooms={rooms} />}
            </>
          )}

          {error && (
            <div className="flex items-start space-x-2 bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-3" role="alert">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-4 border-t border-gray-200">
          {busy && phase !== 'saving' ? (
            <button onClick={cancel} className="btn-secondary">Stop</button>
          ) : (
            <button onClick={close} className="btn-secondary" disabled={phase === 'saving'}>Close</button>
          )}
          {!blocked && !notConfigured && (
            <>
              <button
                onClick={generate}
                disabled={busy || placeable.length === 0}
                className="flex items-center justify-center px-4 py-2 rounded-lg font-medium text-sm bg-purple-100 text-purple-800 hover:bg-purple-200 disabled:opacity-50"
              >
                {result ? <><RefreshCw className="w-4 h-4 mr-1.5" /> Try again</> : <><Sparkles className="w-4 h-4 mr-1.5" /> Generate</>}
              </button>
              {result && (
                <button onClick={apply} disabled={!canApply} className="btn-primary">
                  {phase === 'saving' ? 'Saving…' : needsApproval ? 'Send to HOD for approval' : 'Apply timetable'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function GeneratedResult({ result, assignments, rooms }) {
  const { data, problems } = result
  const byId = Object.fromEntries(assignments.map(a => [a.id, a]))
  const roomName = Object.fromEntries(rooms.map(r => [r.id, r.room_number]))
  const colors = buildColorMap(data.slots.map(s => byId[s.course_assignment_id]?.courses?.short_code))
  const ok = data.status === 'ok' && problems.length === 0
  const seconds = ((data.stats?.elapsed_ms || 0) / 1000).toFixed(1)

  return (
    <div className="space-y-3">
      {ok ? (
        <div className="flex items-start space-x-2 bg-green-50 border border-green-200 text-green-800 rounded-lg px-3 py-3">
          <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>
            Found a clash-free timetable with {data.slots.length} classes
            {' '}({data.stats?.generations ?? 0} generations in {seconds} s).
          </span>
        </div>
      ) : (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-3 space-y-1">
          <p className="flex items-center font-medium">
            <AlertTriangle className="w-4 h-4 mr-1.5" />
            {data.status === 'ok' ? 'The result failed the app\u2019s own checks, so it cannot be saved:' : 'Every clash could not be avoided:'}
          </p>
          <ul className="list-disc ml-6 space-y-0.5">
            {problems.slice(0, 8).map(p => <li key={p}>{p}</li>)}
          </ul>
          <p className="text-xs">Check teacher loads and room availability, or try again.</p>
        </div>
      )}

      {data.warnings?.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">
          <p className="font-medium mb-1">Preferences that could not be met</p>
          <ul className="list-disc ml-5 space-y-0.5">
            {data.warnings.slice(0, 6).map(w => <li key={w}>{w}</li>)}
          </ul>
        </div>
      )}

      <div className="overflow-x-auto border border-gray-200 rounded-lg">
        <table className="min-w-full border-collapse text-xs" aria-label="Generated timetable">
          <thead>
            <tr className="bg-gray-50">
              <th className="px-2 py-2 text-left font-semibold text-gray-500 border-b border-r border-gray-200 w-12">Day</th>
              {SLOTS.map(s => (
                <th key={s.n} className="px-1 py-2 text-center font-semibold text-gray-500 border-b border-r border-gray-200 min-w-[56px]">S{s.n}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DAYS.map(day => {
              const blocks = layoutDay(data.slots.filter(s => s.day === day))
              const cells = []
              for (let n = 1; n <= SLOTS.length; n++) {
                const block = blocks.find(b => b.start === n)
                if (block) {
                  cells.push(
                    <td key={n} colSpan={block.end - block.start + 1} className="p-0.5 border-r border-gray-200 align-top">
                      <div className="flex flex-col gap-0.5">
                        {block.items.map(s => {
                          const a = byId[s.course_assignment_id]
                          const code = a?.courses?.short_code || '?'
                          return (
                            <div key={`${s.course_assignment_id}-${s.start_slot}`} className={`rounded border px-1 py-0.5 ${colors[code] || 'bg-gray-100'}`}>
                              <p className="font-semibold truncate">{code}</p>
                              <p className="truncate opacity-75">{a?.group ? `${a.group.name} · ` : ''}{roomName[s.room_id]}</p>
                            </div>
                          )
                        })}
                      </div>
                    </td>,
                  )
                  n = block.end
                } else if (isJummaSlot(day, n)) {
                  cells.push(<td key={n} className="bg-green-50 border-r border-gray-200 text-center text-[10px] text-green-700">{n === 5 ? 'Jumma' : ''}</td>)
                } else {
                  cells.push(<td key={n} className="border-r border-gray-200" />)
                }
              }
              return (
                <tr key={day} className="border-b border-gray-100">
                  <td className="px-2 py-1 font-semibold text-gray-700 border-r border-gray-200 bg-gray-50">{day.slice(0, 3).toUpperCase()}</td>
                  {cells}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
