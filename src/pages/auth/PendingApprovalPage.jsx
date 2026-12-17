import { useNavigate, useSearchParams } from 'react-router-dom'
import { Clock, CheckCircle, ArrowLeft } from 'lucide-react'

const approverInfo = {
  Admin: {
    desc: 'The system Admin will review your account and activate it.',
    who: 'System Administrator',
    color: 'text-[#1e3a5f]',
    bg: 'bg-[#1e3a5f]/10',
  },
  HOD: {
    desc: 'The Head of Department of your selected department will review and activate your account.',
    who: 'Head of Department (HOD)',
    color: 'text-[#2d6a4f]',
    bg: 'bg-[#2d6a4f]/10',
  },
  Coordinator: {
    desc: 'The Coordinator of your selected department will review and activate your account.',
    who: 'Department Coordinator',
    color: 'text-[#0e7490]',
    bg: 'bg-[#0e7490]/10',
  },
}

const PendingApprovalPage = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const roleKey  = searchParams.get('role') || 'teacher'
  const approver = searchParams.get('approver') || 'Coordinator'
  const info     = approverInfo[approver] || approverInfo.Coordinator

  const steps = [
    { label: 'Account created', done: true },
    { label: `Awaiting ${approver} approval`, done: false, active: true },
    { label: 'Account activated', done: false },
    { label: 'Sign in', done: false },
  ]

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">

      {/* Header */}
      <header className="bg-white border-b border-gray-200 py-4 px-6 flex items-center shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 bg-primary-600 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">US</span>
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900 leading-tight">UniScheduler</h1>
            <p className="text-xs text-gray-500 leading-tight">University Timetable Management System</p>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">

          {/* Success icon */}
          <div className="text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-green-100 rounded-full mb-4">
              <CheckCircle className="w-9 h-9 text-green-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900">Registration Submitted!</h2>
            <p className="text-gray-500 text-sm mt-2">
              Your account has been created and is pending approval.
            </p>
          </div>

          {/* Info card */}
          <div className="bg-white rounded-2xl shadow-lg p-6 space-y-5">

            {/* Approver info */}
            <div className={`${info.bg} rounded-xl p-4`}>
              <div className="flex items-start space-x-3">
                <Clock className={`w-5 h-5 ${info.color} flex-shrink-0 mt-0.5`} />
                <div>
                  <p className={`text-sm font-semibold ${info.color}`}>
                    Waiting for {info.who}
                  </p>
                  <p className="text-xs text-gray-600 mt-1">{info.desc}</p>
                </div>
              </div>
            </div>

            {/* Progress steps */}
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase mb-3">What happens next</p>
              <div className="space-y-3">
                {steps.map((step, i) => (
                  <div key={i} className="flex items-center space-x-3">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold ${
                      step.done
                        ? 'bg-green-500 text-white'
                        : step.active
                        ? 'bg-yellow-400 text-white'
                        : 'bg-gray-200 text-gray-400'
                    }`}>
                      {step.done ? '✓' : i + 1}
                    </div>
                    <p className={`text-sm ${
                      step.done ? 'text-green-700 font-medium' :
                      step.active ? 'text-yellow-700 font-medium' :
                      'text-gray-400'
                    }`}>
                      {step.label}
                    </p>
                    {step.active && (
                      <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full font-medium">
                        Current
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Note */}
            <div className="border-t border-gray-100 pt-4 text-xs text-gray-500 space-y-1">
              <p>🔑 Once your account is approved, sign in and you will go straight to your portal.</p>
              <p>⏱ Approval typically takes 1–2 business days.</p>
              <p>❓ Contact your department if you need urgent access.</p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => navigate(`/login?role=${roleKey}`)}
              className="flex-1 btn-primary flex items-center justify-center"
            >
              Go to Sign In
            </button>
            <button
              onClick={() => navigate('/')}
              className="flex-1 btn-secondary flex items-center justify-center"
            >
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Back to Home
            </button>
          </div>
        </div>
      </main>

      <footer className="py-4 text-center text-xs text-gray-400">
        © 2026 UniScheduler. All rights reserved.
      </footer>
    </div>
  )
}

export default PendingApprovalPage
