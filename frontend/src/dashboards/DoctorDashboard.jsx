import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  CalendarOff,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  Power,
  Trash2,
  User,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import DashboardLayout from '../layouts/DashboardLayout'
import ConfirmDialog from '../components/ConfirmDialog'
import { useToast } from '../context/ToastContext'
import { appointmentsApi, doctorApi, extractErrorMessage } from '../services/api'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export default function DoctorDashboard() {
  const { showSuccess, showError } = useToast()
  const [tab, setTab] = useState('overview')
  const [dash, setDash] = useState(null)
  const [profile, setProfile] = useState(null)
  const [schedules, setSchedules] = useState([])
  const [leaves, setLeaves] = useState([])
  const [loading, setLoading] = useState(true)

  const [emergencyNote, setEmergencyNote] = useState('')
  const [schedForm, setSchedForm] = useState({
    day_of_week: 0,
    start_time: '09:00',
    end_time: '13:00',
    slot_duration_minutes: 20,
  })
  const [leaveForm, setLeaveForm] = useState({
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    start_time: '',
    end_time: '',
    reason_category: 'Planned Leave',
    reason: '',
    is_emergency: false,
  })
  const [profForm, setProfForm] = useState({
    full_name: '',
    phone: '',
    qualifications: '',
    specialization: '',
    experience_years: 0,
    registration_number: '',
    consultation_fee: '',
    consultation_mode: 'In-Person',
    consultation_info: '',
    bio: '',
  })
  const [cancelApt, setCancelApt] = useState(null)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [dRes, pRes, sRes, lRes] = await Promise.all([
        doctorApi.dashboard(),
        doctorApi.getProfile(),
        doctorApi.listSchedules(),
        doctorApi.listLeaves(),
      ])
      setDash(dRes.data)
      setProfile(pRes.data)
      setSchedules(sRes.data || [])
      setLeaves(lRes.data || [])
      const p = pRes.data
      setProfForm({
        full_name: p.full_name || '',
        phone: p.phone || '',
        qualifications: p.qualifications || '',
        specialization: p.specialization || '',
        experience_years: p.experience_years || 0,
        registration_number: p.registration_number || '',
        consultation_fee: p.consultation_fee ?? '',
        consultation_mode: p.consultation_mode || 'In-Person',
        consultation_info: p.consultation_info || '',
        bio: p.bio || '',
      })
    } catch (err) {
      showError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const toggleAvailability = async (isAvailable, emergencyUnavailable) => {
    try {
      await doctorApi.toggleAvailability({
        is_available: isAvailable,
        emergency_unavailable: emergencyUnavailable,
        emergency_note: emergencyUnavailable ? emergencyNote || 'Emergency unavailability reported' : '',
      })
      showSuccess('Availability status updated.')
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const updateAptStatus = async (aptId, statusVal) => {
    try {
      await appointmentsApi.updateStatus(aptId, { status: statusVal })
      showSuccess(`Appointment marked ${statusVal}.`)
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const updateQueue = async (aptId, queueStatus) => {
    try {
      await appointmentsApi.updateQueue(aptId, queueStatus)
      showSuccess(`Queue updated to ${queueStatus}.`)
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleAddSchedule = async (e) => {
    e.preventDefault()
    try {
      await doctorApi.addSchedule({
        day_of_week: Number(schedForm.day_of_week),
        start_time: `${schedForm.start_time}:00`,
        end_time: `${schedForm.end_time}:00`,
        slot_duration_minutes: Number(schedForm.slot_duration_minutes),
      })
      showSuccess('Schedule window added.')
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleAddLeave = async (e) => {
    e.preventDefault()
    try {
      await doctorApi.addLeave({
        start_date: leaveForm.start_date,
        end_date: leaveForm.end_date,
        start_time: leaveForm.start_time ? `${leaveForm.start_time}:00` : null,
        end_time: leaveForm.end_time ? `${leaveForm.end_time}:00` : null,
        reason_category: leaveForm.reason_category,
        reason: leaveForm.reason || undefined,
        is_emergency: leaveForm.is_emergency || leaveForm.reason_category === 'Emergency Unavailability',
      })
      showSuccess('Leave recorded and affected patients notified.')
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    try {
      await doctorApi.updateProfile({
        ...profForm,
        experience_years: Number(profForm.experience_years),
        consultation_fee: profForm.consultation_fee !== '' ? Number(profForm.consultation_fee) : null,
      })
      showSuccess('Doctor profile updated.')
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const navItems = [
    { key: 'overview', label: 'Dashboard & Queue', icon: LayoutDashboard },
    { key: 'appointments', label: 'Appointments', icon: Calendar, badge: dash?.stats?.upcoming_appointments || 0 },
    { key: 'schedule', label: 'Working Schedule', icon: Clock },
    { key: 'leaves', label: 'Leave & Emergency', icon: CalendarOff },
    { key: 'profile', label: 'Doctor Profile', icon: User },
  ]

  const stats = dash?.stats || {}
  const chartData = [
    { name: 'Today', count: stats.today_appointments || 0 },
    { name: 'Upcoming', count: stats.upcoming_appointments || 0 },
    { name: 'Completed', count: stats.completed_appointments || 0 },
    { name: 'Cancelled', count: stats.cancelled_appointments || 0 },
  ]

  return (
    <DashboardLayout navItems={navItems} activeTab={tab} onTabChange={setTab}>
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading doctor portal...</div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              {/* Stats */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="card-surface p-4">
                  <p className="text-xs text-slate-500 font-semibold">Total</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{stats.total_appointments}</p>
                </div>
                <div className="card-surface p-4">
                  <p className="text-xs text-slate-500 font-semibold">Today</p>
                  <p className="mt-1 text-2xl font-bold text-brand-600">{stats.today_appointments}</p>
                </div>
                <div className="card-surface p-4">
                  <p className="text-xs text-slate-500 font-semibold">Upcoming</p>
                  <p className="mt-1 text-2xl font-bold text-teal-700">{stats.upcoming_appointments}</p>
                </div>
                <div className="card-surface p-4">
                  <p className="text-xs text-slate-500 font-semibold">Completed</p>
                  <p className="mt-1 text-2xl font-bold text-mint-600">{stats.completed_appointments}</p>
                </div>
                <div className="card-surface p-4 col-span-2 lg:col-span-1">
                  <p className="text-xs text-slate-500 font-semibold">Status</p>
                  <p
                    className={`mt-1 text-sm font-bold ${
                      stats.emergency_unavailable
                        ? 'text-rose-600'
                        : stats.is_available
                        ? 'text-mint-600'
                        : 'text-amber-600'
                    }`}
                  >
                    {stats.emergency_unavailable
                      ? 'Emergency Off'
                      : stats.is_available
                      ? 'Available'
                      : 'Unavailable'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Availability Control */}
                <div className="card-surface p-5">
                  <h2 className="font-bold text-slate-900 flex items-center gap-2">
                    <Power className="h-5 w-5 text-teal-600" /> Quick Availability & Emergency
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Reporting emergency unavailability blocks open slots and alerts patients with active bookings.
                  </p>
                  <input
                    value={emergencyNote}
                    onChange={(e) => setEmergencyNote(e.target.value)}
                    placeholder="Optional emergency note..."
                    className="input-field mt-3"
                  />
                  <div className="mt-3 flex flex-col gap-2">
                    <button
                      onClick={() => toggleAvailability(true, false)}
                      className="btn-teal w-full text-xs"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Set Available
                    </button>
                    <button
                      onClick={() => toggleAvailability(false, true)}
                      className="rounded-lg bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 flex items-center justify-center gap-2"
                    >
                      <AlertTriangle className="h-4 w-4" /> Report Emergency Unavailability
                    </button>
                  </div>
                </div>

                {/* Chart */}
                <div className="card-surface p-5 lg:col-span-2">
                  <h2 className="font-bold text-slate-900 mb-3">Appointment Overview</h2>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#0d9488" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Today's Appointments & Queue */}
              <div className="card-surface p-5">
                <h2 className="font-bold text-slate-900 mb-3">Today&apos;s Appointments & Queue</h2>
                {dash?.today_list?.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">No appointments scheduled for today.</p>
                ) : (
                  <div className="space-y-3">
                    {dash.today_list.map((a) => (
                      <div key={a.id} className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            {a.queue_info && (
                              <span className="rounded bg-teal-100 px-2 py-0.5 text-xs font-bold text-teal-800">
                                {a.queue_info.token_code}
                              </span>
                            )}
                            <span className="font-bold text-slate-900">{a.patient_name}</span>
                            <span className="text-xs text-slate-500">({a.status})</span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1">
                            Slot: {a.slot_start.slice(0, 5)} – {a.slot_end.slice(0, 5)} • {a.reason_for_visit || 'General consultation'}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {a.status === 'Pending' && (
                            <button onClick={() => updateAptStatus(a.id, 'Confirmed')} className="btn-teal py-1.5 px-3 text-xs">
                              Confirm & Issue Token
                            </button>
                          )}
                          {a.status === 'Confirmed' && (
                            <>
                              <button onClick={() => updateQueue(a.id, 'In Consultation')} className="btn-outline py-1.5 px-3 text-xs">
                                Start Consult
                              </button>
                              <button onClick={() => updateAptStatus(a.id, 'Completed')} className="btn-primary py-1.5 px-3 text-xs">
                                Complete
                              </button>
                            </>
                          )}
                          {(a.status === 'Pending' || a.status === 'Confirmed') && (
                            <button
                              onClick={() => setCancelApt(a)}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'appointments' && (
            <div className="space-y-3">
              {dash?.all_appointments?.length === 0 ? (
                <div className="card-surface p-10 text-center text-sm text-slate-500">No appointments found.</div>
              ) : (
                dash.all_appointments.map((a) => (
                  <div key={a.id} className="card-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-brand-700">{a.appointment_uid}</span>
                        {a.queue_info && (
                          <span className="rounded bg-teal-50 border border-teal-200 px-2 py-0.5 text-xs font-semibold text-teal-800">
                            Token {a.queue_info.token_code} ({a.queue_info.queue_status})
                          </span>
                        )}
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold">{a.status}</span>
                      </div>
                      <p className="mt-1 font-semibold text-slate-900">
                        Patient: {a.patient_name} {a.patient_phone ? `• ${a.patient_phone}` : ''}
                      </p>
                      <p className="text-xs text-slate-600">
                        {a.appointment_date} at {a.slot_start.slice(0, 5)} – {a.slot_end.slice(0, 5)}
                        {a.reason_for_visit ? ` • ${a.reason_for_visit}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {a.status === 'Pending' && (
                        <button onClick={() => updateAptStatus(a.id, 'Confirmed')} className="btn-teal py-1.5 px-3 text-xs">
                          Confirm
                        </button>
                      )}
                      {a.status === 'Confirmed' && (
                        <button onClick={() => updateAptStatus(a.id, 'Completed')} className="btn-primary py-1.5 px-3 text-xs">
                          Mark Completed
                        </button>
                      )}
                      {(a.status === 'Pending' || a.status === 'Confirmed') && (
                        <button
                          onClick={() => setCancelApt(a)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'schedule' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form onSubmit={handleAddSchedule} className="card-surface p-5 space-y-3 h-fit">
                <h2 className="font-bold text-slate-900">Add Working Hours</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Day of Week</label>
                  <select
                    value={schedForm.day_of_week}
                    onChange={(e) => setSchedForm({ ...schedForm, day_of_week: e.target.value })}
                    className="input-field"
                  >
                    {DAYS.map((d, i) => (
                      <option key={d} value={i}>{d}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                    <input
                      type="time"
                      required
                      value={schedForm.start_time}
                      onChange={(e) => setSchedForm({ ...schedForm, start_time: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
                    <input
                      type="time"
                      required
                      value={schedForm.end_time}
                      onChange={(e) => setSchedForm({ ...schedForm, end_time: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Slot Duration (Minutes)</label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    required
                    value={schedForm.slot_duration_minutes}
                    onChange={(e) => setSchedForm({ ...schedForm, slot_duration_minutes: e.target.value })}
                    className="input-field"
                  />
                </div>
                <button type="submit" className="btn-primary w-full">Add Schedule Window</button>
              </form>

              <div className="card-surface p-5 lg:col-span-2">
                <h2 className="font-bold text-slate-900 mb-3">Configured Weekly Schedule</h2>
                {schedules.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">No schedule windows configured yet.</p>
                ) : (
                  <div className="space-y-2">
                    {schedules.map((s) => (
                      <div key={s.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-sm">
                        <div>
                          <span className="font-semibold text-slate-900">{DAYS[s.day_of_week]}</span>
                          <span className="ml-3 text-slate-600">
                            {s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)}
                          </span>
                          <span className="ml-2 rounded bg-teal-50 px-2 py-0.5 text-xs text-teal-800">
                            {s.slot_duration_minutes} min slots
                          </span>
                        </div>
                        <button
                          onClick={async () => {
                            await doctorApi.deleteSchedule(s.id)
                            showSuccess('Schedule window removed.')
                            loadAll()
                          }}
                          className="text-rose-600 hover:text-rose-800 p-1"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'leaves' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form onSubmit={handleAddLeave} className="card-surface p-5 space-y-3 h-fit">
                <h2 className="font-bold text-slate-900">Mark Planned Leave / Unavailability</h2>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                    <input
                      type="date"
                      required
                      value={leaveForm.start_date}
                      onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">End Date</label>
                    <input
                      type="date"
                      required
                      value={leaveForm.end_date}
                      onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">From Time (Optional)</label>
                    <input
                      type="time"
                      value={leaveForm.start_time}
                      onChange={(e) => setLeaveForm({ ...leaveForm, start_time: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">To Time (Optional)</label>
                    <input
                      type="time"
                      value={leaveForm.end_time}
                      onChange={(e) => setLeaveForm({ ...leaveForm, end_time: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={leaveForm.reason_category}
                    onChange={(e) => setLeaveForm({ ...leaveForm, reason_category: e.target.value })}
                    className="input-field"
                  >
                    <option value="Planned Leave">Planned Leave</option>
                    <option value="Emergency Unavailability">Emergency Unavailability</option>
                    <option value="Conference">Conference</option>
                    <option value="Personal">Personal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Reason / Note</label>
                  <textarea
                    rows={2}
                    value={leaveForm.reason}
                    onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                    className="input-field"
                  />
                </div>
                <button type="submit" className="btn-primary w-full">Save Leave & Notify Patients</button>
              </form>

              <div className="card-surface p-5 lg:col-span-2">
                <h2 className="font-bold text-slate-900 mb-3">Leave History</h2>
                {leaves.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">No leaves recorded.</p>
                ) : (
                  <div className="space-y-2">
                    {leaves.map((lv) => (
                      <div key={lv.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs">
                        <div>
                          <span className="font-bold text-slate-900">{lv.reason_category}</span>
                          <span className="ml-2 text-slate-500">
                            {lv.start_date} to {lv.end_date}
                            {lv.start_time ? ` (${lv.start_time.slice(0, 5)}-${lv.end_time.slice(0, 5)})` : ' (Full Day)'}
                          </span>
                          {lv.reason && <p className="mt-1 text-slate-600">{lv.reason}</p>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">{lv.status}</span>
                          {lv.status === 'Active' && (
                            <button
                              onClick={async () => {
                                await doctorApi.cancelLeave(lv.id)
                                showSuccess('Leave cancelled.')
                                loadAll()
                              }}
                              className="text-rose-600 hover:underline font-semibold"
                            >
                              Cancel Leave
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="card-surface p-6 max-w-2xl">
              <h2 className="text-lg font-bold text-slate-900">Doctor Profile</h2>
              <p className="text-xs text-slate-500">Affiliated Hospital: {profile?.hospital_name}</p>
              <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                    <input required value={profForm.full_name} onChange={(e) => setProfForm({ ...profForm, full_name: e.target.value })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                    <input value={profForm.phone} onChange={(e) => setProfForm({ ...profForm, phone: e.target.value })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Qualifications</label>
                    <input required value={profForm.qualifications} onChange={(e) => setProfForm({ ...profForm, qualifications: e.target.value })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Specialization</label>
                    <input required value={profForm.specialization} onChange={(e) => setProfForm({ ...profForm, specialization: e.target.value })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Experience (Years)</label>
                    <input type="number" value={profForm.experience_years} onChange={(e) => setProfForm({ ...profForm, experience_years: e.target.value })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Registration No.</label>
                    <input value={profForm.registration_number} onChange={(e) => setProfForm({ ...profForm, registration_number: e.target.value })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Consultation Fee</label>
                    <input type="number" value={profForm.consultation_fee} onChange={(e) => setProfForm({ ...profForm, consultation_fee: e.target.value })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Consultation Mode</label>
                    <select value={profForm.consultation_mode} onChange={(e) => setProfForm({ ...profForm, consultation_mode: e.target.value })} className="input-field">
                      <option value="In-Person">In-Person</option>
                      <option value="Online (Future WebRTC)">Online (Future WebRTC)</option>
                      <option value="Both">Both</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Consultation Info</label>
                  <input value={profForm.consultation_info} onChange={(e) => setProfForm({ ...profForm, consultation_info: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bio</label>
                  <textarea rows={3} value={profForm.bio} onChange={(e) => setProfForm({ ...profForm, bio: e.target.value })} className="input-field" />
                </div>
                <button type="submit" className="btn-primary">Save Doctor Profile</button>
              </form>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(cancelApt)}
        title="Cancel Patient Appointment?"
        message={`Cancel appointment ${cancelApt?.appointment_uid} for ${cancelApt?.patient_name}? The patient will be notified immediately.`}
        confirmLabel="Cancel Appointment"
        onConfirm={async () => {
          await updateAptStatus(cancelApt.id, 'Cancelled')
          setCancelApt(null)
        }}
        onCancel={() => setCancelApt(null)}
      />
    </DashboardLayout>
  )
}
