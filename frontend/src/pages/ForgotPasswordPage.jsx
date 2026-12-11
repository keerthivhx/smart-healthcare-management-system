import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { KeyRound } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { authApi, extractErrorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'

export default function ForgotPasswordPage() {
  const navigate = useNavigate()
  const { showSuccess, showError } = useToast()
  const [step, setStep] = useState('request')
  const [email, setEmail] = useState('')
  const [token, setToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [devTokenNote, setDevTokenNote] = useState('')
  const [loading, setLoading] = useState(false)

  const requestReset = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await authApi.forgotPassword({ email })
      showSuccess(res.data.message)
      if (res.data.dev_reset_token) {
        setDevTokenNote(res.data.dev_reset_token)
        setToken(res.data.dev_reset_token)
      }
      setStep('reset')
    } catch (err) {
      showError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const submitReset = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await authApi.resetPassword({ token, new_password: newPassword })
      showSuccess(res.data.message)
      navigate('/login')
    } catch (err) {
      showError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md card-surface p-6 sm:p-8">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <KeyRound className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-slate-900">Reset Password</h1>
            <p className="mt-1 text-sm text-slate-500">
              {step === 'request'
                ? 'Enter your account email to request a password reset token.'
                : 'Enter the reset token and your new password.'}
            </p>
          </div>

          {devTokenNote && (
            <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
              SMTP is not configured in local dev mode. Your dev reset token: <code className="font-bold">{devTokenNote}</code>
            </div>
          )}

          {step === 'request' ? (
            <form onSubmit={requestReset} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Registered Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field"
                  placeholder="name@example.com"
                />
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? 'Sending...' : 'Request Reset Token'}
              </button>
            </form>
          ) : (
            <form onSubmit={submitReset} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Reset Token</label>
                <input
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">New Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input-field"
                />
              </div>
              <button type="submit" disabled={loading} className="btn-teal w-full">
                {loading ? 'Resetting...' : 'Update Password'}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-xs">
            <Link to="/login" className="font-semibold text-brand-600 hover:underline">
              Back to Login
            </Link>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  )
}
