import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { HeartPulse, Lock, Mail, ShieldCheck } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { getDashboardPath, useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { extractErrorMessage } from '../services/api'

const ROLES = [
  { key: 'patient', label: 'Patient' },
  { key: 'doctor', label: 'Doctor' },
  { key: 'hospital_admin', label: 'Hospital Admin' },
  { key: 'super_admin', label: 'Super Admin' },
]

export default function LoginPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { login } = useAuth()
  const { showSuccess, showError } = useToast()

  const initialRole = ROLES.some((r) => r.key === searchParams.get('role'))
    ? searchParams.get('role')
    : 'patient'

  const [role, setRole] = useState(initialRole)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    if (!email.trim() || !password) {
      setErrorMsg('Please enter both email and password.')
      return
    }
    setSubmitting(true)
    try {
      const loggedUser = await login(email.trim(), password, role)
      showSuccess(`Welcome back, ${loggedUser.full_name}!`)
      navigate(getDashboardPath(loggedUser.role), { replace: true })
    } catch (err) {
      const msg = extractErrorMessage(err, 'Login failed. Check your credentials and selected role.')
      setErrorMsg(msg)
      showError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md card-surface p-6 sm:p-8">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-teal-600 text-white shadow-sm">
              <HeartPulse className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-slate-900">Sign In to Smart Healthcare</h1>
            <p className="mt-1 text-sm text-slate-500">Select your portal role and enter your credentials</p>
          </div>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-slate-100 p-1">
            {ROLES.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => {
                  setRole(r.key)
                  setErrorMsg('')
                }}
                className={`rounded-lg py-2 px-2 text-xs font-semibold transition ${
                  role === r.key
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="input-field pl-9"
                  required
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">Password</label>
                <Link to="/forgot-password" className="text-xs font-medium text-teal-700 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="input-field pl-9"
                  required
                />
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
              <ShieldCheck className="h-4 w-4" />
              {submitting ? 'Signing in...' : `Login as ${ROLES.find((r) => r.key === role)?.label}`}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-600">
            New to Smart Healthcare?{' '}
            <Link to="/register" className="font-semibold text-brand-600 hover:underline">
              Create a Patient or Hospital Account
            </Link>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  )
}
