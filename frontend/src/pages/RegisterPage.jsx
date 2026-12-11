import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Building2, UserPlus } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { getDashboardPath, useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { extractErrorMessage } from '../services/api'

export default function RegisterPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { registerPatient, registerHospital } = useAuth()
  const { showSuccess, showError } = useToast()

  const [tab, setTab] = useState(searchParams.get('type') === 'hospital' ? 'hospital' : 'patient')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const [patientForm, setPatientForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    confirm_password: '',
    date_of_birth: '',
    gender: '',
    address: '',
    consent_given: true,
  })

  const [hospitalForm, setHospitalForm] = useState({
    admin_full_name: '',
    admin_email: '',
    admin_phone: '',
    password: '',
    confirm_password: '',
    hospital_name: '',
    address: '',
    city: '',
    state: '',
    contact_number: '',
    hospital_email: '',
    operating_hours: 'Mon-Sun: 24 Hours',
    registration_number: '',
    description: '',
    registration_notes: '',
  })

  const handlePatientSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    if (patientForm.password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.')
      return
    }
    if (patientForm.password !== patientForm.confirm_password) {
      setErrorMsg('Passwords do not match.')
      return
    }
    if (!patientForm.consent_given) {
      setErrorMsg('Please accept the data privacy consent to register.')
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        full_name: patientForm.full_name,
        email: patientForm.email,
        phone: patientForm.phone || null,
        password: patientForm.password,
        date_of_birth: patientForm.date_of_birth || null,
        gender: patientForm.gender || null,
        address: patientForm.address || null,
        consent_given: true,
      }
      const user = await registerPatient(payload)
      showSuccess('Patient account created successfully!')
      navigate(getDashboardPath(user.role), { replace: true })
    } catch (err) {
      const msg = extractErrorMessage(err)
      setErrorMsg(msg)
      showError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleHospitalSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    if (hospitalForm.password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.')
      return
    }
    if (hospitalForm.password !== hospitalForm.confirm_password) {
      setErrorMsg('Passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      const { confirm_password, ...payload } = hospitalForm
      const user = await registerHospital(payload)
      showSuccess('Hospital registration submitted! Pending Super Admin verification.')
      navigate(getDashboardPath(user.role), { replace: true })
    } catch (err) {
      const msg = extractErrorMessage(err)
      setErrorMsg(msg)
      showError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 mx-auto max-w-2xl w-full px-4 py-10">
        <div className="card-surface p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900 text-center">Create Your Account</h1>
          <p className="mt-1 text-sm text-slate-500 text-center">
            Register as a Patient or apply for Hospital onboarding & verification
          </p>

          <div className="mt-6 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setTab('patient')
                setErrorMsg('')
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${
                tab === 'patient' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              <UserPlus className="h-4 w-4" /> Patient Registration
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('hospital')
                setErrorMsg('')
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${
                tab === 'hospital' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Building2 className="h-4 w-4" /> Hospital Onboarding
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {tab === 'patient' ? (
            <form onSubmit={handlePatientSubmit} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    required
                    value={patientForm.full_name}
                    onChange={(e) => setPatientForm({ ...patientForm, full_name: e.target.value })}
                    className="input-field"
                    placeholder="Jane Doe"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={patientForm.email}
                    onChange={(e) => setPatientForm({ ...patientForm, email: e.target.value })}
                    className="input-field"
                    placeholder="jane@example.com"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                  <input
                    value={patientForm.phone}
                    onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })}
                    className="input-field"
                    placeholder="+91-9876543210"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={patientForm.date_of_birth}
                    onChange={(e) => setPatientForm({ ...patientForm, date_of_birth: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gender (Optional)</label>
                  <select
                    value={patientForm.gender}
                    onChange={(e) => setPatientForm({ ...patientForm, gender: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Prefer not to say</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                  <input
                    value={patientForm.address}
                    onChange={(e) => setPatientForm({ ...patientForm, address: e.target.value })}
                    className="input-field"
                    placeholder="City / Neighborhood"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password * (min 8 chars)</label>
                  <input
                    type="password"
                    required
                    value={patientForm.password}
                    onChange={(e) => setPatientForm({ ...patientForm, password: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password *</label>
                  <input
                    type="password"
                    required
                    value={patientForm.confirm_password}
                    onChange={(e) => setPatientForm({ ...patientForm, confirm_password: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-600 pt-1">
                <input
                  type="checkbox"
                  checked={patientForm.consent_given}
                  onChange={(e) => setPatientForm({ ...patientForm, consent_given: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  I consent to Smart Healthcare storing my account and appointment details for healthcare coordination.
                </span>
              </label>

              <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                {submitting ? 'Creating Account...' : 'Register as Patient'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleHospitalSubmit} className="mt-6 space-y-4">
              <div className="rounded-xl bg-teal-50 border border-teal-200 p-3 text-xs text-teal-900">
                New hospital registrations are reviewed by a Super Administrator before appearing in patient searches.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Full Name *</label>
                  <input
                    required
                    value={hospitalForm.admin_full_name}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, admin_full_name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Login Email *</label>
                  <input
                    type="email"
                    required
                    value={hospitalForm.admin_email}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, admin_email: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Hospital Name *</label>
                  <input
                    required
                    value={hospitalForm.hospital_name}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, hospital_name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Registration Number *</label>
                  <input
                    required
                    value={hospitalForm.registration_number}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, registration_number: e.target.value })}
                    className="input-field"
                    placeholder="e.g. REG-KA-2026-101"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Hospital Email *</label>
                  <input
                    type="email"
                    required
                    value={hospitalForm.hospital_email}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, hospital_email: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Number *</label>
                  <input
                    required
                    value={hospitalForm.contact_number}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, contact_number: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City *</label>
                  <input
                    required
                    value={hospitalForm.city}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, city: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">State</label>
                  <input
                    value={hospitalForm.state}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, state: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Address *</label>
                <input
                  required
                  value={hospitalForm.address}
                  onChange={(e) => setHospitalForm({ ...hospitalForm, address: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={hospitalForm.description}
                  onChange={(e) => setHospitalForm({ ...hospitalForm, description: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password *</label>
                  <input
                    type="password"
                    required
                    value={hospitalForm.password}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, password: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password *</label>
                  <input
                    type="password"
                    required
                    value={hospitalForm.confirm_password}
                    onChange={(e) => setHospitalForm({ ...hospitalForm, confirm_password: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
              <button type="submit" disabled={submitting} className="btn-teal w-full py-2.5">
                {submitting ? 'Submitting Registration...' : 'Submit Hospital for Verification'}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-slate-600">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-brand-600 hover:underline">
              Sign In
            </Link>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  )
}
