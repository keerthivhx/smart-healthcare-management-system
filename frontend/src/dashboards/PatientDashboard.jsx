import { useEffect, useState } from 'react'
import {
  AlarmClock,
  BedDouble,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  LayoutDashboard,
  Pill,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react'
import DashboardLayout from '../layouts/DashboardLayout'
import ConfirmDialog from '../components/ConfirmDialog'
import { useToast } from '../context/ToastContext'
import {
  appointmentsApi,
  authApi,
  extractErrorMessage,
  patientToolsApi,
  publicApi,
} from '../services/api'

const STATUS_BADGES = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Confirmed: 'bg-teal-50 text-teal-800 border-teal-200',
  Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-rose-50 text-rose-800 border-rose-200',
}

export default function PatientDashboard() {
  const { showSuccess, showError, showInfo } = useToast()
  const [tab, setTab] = useState('overview')

  // Core state
  const [appointments, setAppointments] = useState([])
  const [hospitals, setHospitals] = useState([])
  const [doctors, setDoctors] = useState([])
  const [prescriptions, setPrescriptions] = useState([])
  const [reminders, setReminders] = useState([])
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  // Search & Booking state
  const [docQuery, setDocQuery] = useState('')
  const [docSpec, setDocSpec] = useState('')
  const [docHospId, setDocHospId] = useState('')
  const [bookingDoc, setBookingDoc] = useState(null)
  const [bookingDate, setBookingDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return d.toISOString().slice(0, 10)
  })
  const [slots, setSlots] = useState([])
  const [selectedSlot, setSelectedSlot] = useState('')
  const [visitReason, setVisitReason] = useState('')
  const [bookingBusy, setBookingBusy] = useState(false)

  // Reschedule & Cancel state
  const [cancelTarget, setCancelTarget] = useState(null)
  const [rescheduleTarget, setRescheduleTarget] = useState(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleSlots, setRescheduleSlots] = useState([])
  const [rescheduleSlot, setRescheduleSlot] = useState('')

  // Prescription OCR & Review state
  const [uploadingRx, setUploadingRx] = useState(false)
  const [reviewRx, setReviewRx] = useState(null)
  const [reviewMeds, setReviewMeds] = useState([])
  const [defaultTimes, setDefaultTimes] = useState('08:00,20:00')
  const [createRemindersFlag, setCreateRemindersFlag] = useState(true)
  const [manualRem, setManualRem] = useState({
    medicine_name: '',
    confirmed_dosage: '',
    reminder_times: '08:00,20:00',
    instructions: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: '',
    patient_confirmed: false,
  })

  // Profile form state
  const [profileForm, setProfileForm] = useState({
    full_name: '',
    phone: '',
    date_of_birth: '',
    age: '',
    gender: '',
    address: '',
    blood_group: '',
    emergency_contact: '',
  })

  const loadAll = async () => {
    setLoading(true)
    try {
      const [aptRes, hospRes, docRes, rxRes, remRes, profRes] = await Promise.all([
        appointmentsApi.myAppointments(),
        publicApi.listHospitals(),
        publicApi.listDoctors(),
        patientToolsApi.listPrescriptions(),
        patientToolsApi.listReminders(),
        authApi.getPatientProfile(),
      ])
      setAppointments(aptRes.data || [])
      setHospitals(hospRes.data || [])
      setDoctors(docRes.data || [])
      setPrescriptions(rxRes.data || [])
      setReminders(remRes.data || [])
      const p = profRes.data
      setProfile(p)
      setProfileForm({
        full_name: p.full_name || '',
        phone: p.phone || '',
        date_of_birth: p.date_of_birth || '',
        age: p.age ?? '',
        gender: p.gender || '',
        address: p.address || '',
        blood_group: p.blood_group || '',
        emergency_contact: p.emergency_contact || '',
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

  const upcomingApts = appointments.filter((a) => a.status === 'Pending' || a.status === 'Confirmed')
  const activeReminders = reminders.filter((r) => r.is_active)

  // Search doctors
  const searchDoctors = async (e) => {
    if (e) e.preventDefault()
    try {
      const res = await publicApi.listDoctors({
        q: docQuery || undefined,
        specialization: docSpec || undefined,
        hospital_id: docHospId || undefined,
      })
      setDoctors(res.data || [])
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const loadDoctorSlots = async (docId, dStr, setter) => {
    try {
      const res = await publicApi.getDoctorSlots(docId, dStr)
      setter(res.data || [])
    } catch (err) {
      showError(extractErrorMessage(err))
      setter([])
    }
  }

  const handleBook = async (e) => {
    e.preventDefault()
    if (!selectedSlot) return showError('Please select a time slot.')
    setBookingBusy(true)
    try {
      const res = await appointmentsApi.book({
        hospital_id: bookingDoc.hospital_id,
        doctor_id: bookingDoc.id,
        appointment_date: bookingDate,
        slot_start: selectedSlot,
        reason_for_visit: visitReason || undefined,
      })
      showSuccess(`Booked ${res.data.appointment_uid} (Status: ${res.data.status})`)
      setBookingDoc(null)
      setSelectedSlot('')
      setVisitReason('')
      await loadAll()
      setTab('appointments')
    } catch (err) {
      showError(extractErrorMessage(err))
      loadDoctorSlots(bookingDoc.id, bookingDate, setSlots)
    } finally {
      setBookingBusy(false)
    }
  }

  const handleCancel = async () => {
    if (!cancelTarget) return
    try {
      await appointmentsApi.cancel(cancelTarget.id, 'Cancelled by patient')
      showSuccess(`Appointment ${cancelTarget.appointment_uid} cancelled.`)
      setCancelTarget(null)
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const openReschedule = (apt) => {
    setRescheduleTarget(apt)
    setRescheduleDate(apt.appointment_date)
    setRescheduleSlot('')
    loadDoctorSlots(apt.doctor_id, apt.appointment_date, setRescheduleSlots)
  }

  const handleReschedule = async (e) => {
    e.preventDefault()
    if (!rescheduleSlot) return showError('Pick a new available slot.')
    try {
      await appointmentsApi.reschedule(rescheduleTarget.id, {
        appointment_date: rescheduleDate,
        slot_start: rescheduleSlot,
      })
      showSuccess(`Appointment ${rescheduleTarget.appointment_uid} rescheduled.`)
      setRescheduleTarget(null)
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  // Prescription OCR upload & confirm
  const handleRxUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingRx(true)
    try {
      const res = await patientToolsApi.uploadPrescription(file)
      const rx = res.data
      showSuccess('Prescription uploaded and scanned. Please review and confirm details.')
      setReviewRx(rx)
      setReviewMeds(
        rx.medicines?.length > 0
          ? rx.medicines.map((m) => ({
              medicine_name: m.medicine_name || '',
              dosage: m.dosage || '',
              frequency: m.frequency || '',
              timing_instructions: m.timing_instructions || '',
              duration_days: m.duration_days || '',
            }))
          : [
              {
                medicine_name: '',
                dosage: '',
                frequency: '',
                timing_instructions: '',
                duration_days: '',
              },
            ]
      )
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    } finally {
      setUploadingRx(false)
      e.target.value = ''
    }
  }

  const handleConfirmRx = async (e) => {
    e.preventDefault()
    const validMeds = reviewMeds.filter((m) => m.medicine_name.trim() && m.dosage.trim())
    if (validMeds.length === 0) {
      return showError('Please enter and confirm both medicine name and dosage for at least one medicine.')
    }
    try {
      await patientToolsApi.confirmPrescription(reviewRx.id, {
        medicines: validMeds.map((m) => ({
          medicine_name: m.medicine_name.trim(),
          dosage: m.dosage.trim(),
          frequency: m.frequency || undefined,
          timing_instructions: m.timing_instructions || undefined,
          duration_days: m.duration_days ? Number(m.duration_days) : undefined,
        })),
        create_reminders: createRemindersFlag,
        default_times: defaultTimes.split(',').map((t) => t.trim()).filter(Boolean),
      })
      showSuccess('Prescription confirmed and reminders scheduled!')
      setReviewRx(null)
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleCreateManualReminder = async (e) => {
    e.preventDefault()
    if (!manualRem.patient_confirmed) {
      return showError('Please check the confirmation box verifying dosage and timing.')
    }
    try {
      await patientToolsApi.createReminder({
        ...manualRem,
        end_date: manualRem.end_date || null,
      })
      showSuccess('Medicine reminder created.')
      setManualRem({
        medicine_name: '',
        confirmed_dosage: '',
        reminder_times: '08:00,20:00',
        instructions: '',
        start_date: new Date().toISOString().slice(0, 10),
        end_date: '',
        patient_confirmed: false,
      })
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const enableBrowserAlarms = async () => {
    if (!('Notification' in window)) {
      return showInfo('Browser desktop notifications are not supported in this browser.')
    }
    const perm = await Notification.requestPermission()
    if (perm === 'granted') {
      new Notification('Smart Healthcare Medicine Alarm Active', {
        body: `You have ${activeReminders.length} active medicine reminder(s).`,
      })
      showSuccess('Browser notifications enabled for medicine reminders!')
    } else {
      showInfo('Notification permission was not granted. Reminders remain visible on your dashboard.')
    }
  }

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    try {
      await authApi.updatePatientProfile({
        full_name: profileForm.full_name,
        phone: profileForm.phone || null,
        date_of_birth: profileForm.date_of_birth || null,
        age: profileForm.age !== '' ? Number(profileForm.age) : null,
        gender: profileForm.gender || null,
        address: profileForm.address || null,
        blood_group: profileForm.blood_group || null,
        emergency_contact: profileForm.emergency_contact || null,
      })
      showSuccess('Patient profile updated.')
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const navItems = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'book', label: 'Find & Book Doctor', icon: CalendarPlus },
    { key: 'appointments', label: 'My Appointments', icon: Calendar, badge: upcomingApts.length },
    { key: 'beds', label: 'Bed Availability', icon: BedDouble },
    { key: 'prescriptions', label: 'Prescriptions & Reminders', icon: Pill, badge: activeReminders.length },
    { key: 'profile', label: 'My Profile', icon: User },
  ]

  return (
    <DashboardLayout navItems={navItems} activeTab={tab} onTabChange={setTab}>
      {loading && (
        <div className="py-12 text-center text-sm text-slate-500">Loading patient dashboard...</div>
      )}

      {!loading && tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="card-surface p-5 border-l-4 border-l-brand-600">
              <p className="text-xs font-semibold text-slate-500 uppercase">Upcoming Appointments</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">{upcomingApts.length}</p>
            </div>
            <div className="card-surface p-5 border-l-4 border-l-teal-600">
              <p className="text-xs font-semibold text-slate-500 uppercase">Active Med Reminders</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">{activeReminders.length}</p>
            </div>
            <div className="card-surface p-5 border-l-4 border-l-mint-600">
              <p className="text-xs font-semibold text-slate-500 uppercase">Verified Hospitals</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">{hospitals.length}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card-surface p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-bold text-slate-900">Next Appointments & Queue Tokens</h2>
                <button onClick={() => setTab('book')} className="text-xs font-semibold text-brand-600 hover:underline">
                  + Book New
                </button>
              </div>
              {upcomingApts.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">No upcoming appointments.</p>
              ) : (
                <div className="space-y-3">
                  {upcomingApts.slice(0, 3).map((a) => (
                    <div key={a.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">{a.doctor_name}</p>
                          <p className="text-xs text-teal-700">{a.doctor_specialization} • {a.hospital_name}</p>
                          <p className="mt-1 text-xs text-slate-600">
                            {a.appointment_date} at {a.slot_start.slice(0, 5)} ({a.appointment_uid})
                          </p>
                        </div>
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGES[a.status]}`}>
                          {a.status}
                        </span>
                      </div>
                      {a.queue_info && (
                        <div className="mt-3 rounded-lg bg-teal-50 border border-teal-200 p-2.5 text-xs text-teal-900">
                          <div className="flex items-center justify-between font-semibold">
                            <span>Token: {a.queue_info.token_code}</span>
                            <span>Patients ahead: {a.queue_info.patients_ahead}</span>
                            {a.queue_info.estimated_wait_minutes != null && (
                              <span>~{a.queue_info.estimated_wait_minutes} min wait (approx.)</span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-teal-800">{a.queue_info.estimate_note}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card-surface p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-bold text-slate-900">Today&apos;s Medicine Reminders</h2>
                <button onClick={enableBrowserAlarms} className="btn-outline py-1.5 px-3 text-xs">
                  <AlarmClock className="h-3.5 w-3.5" /> Enable Alerts
                </button>
              </div>
              {activeReminders.length === 0 ? (
                <div className="text-center py-6">
                  <p className="text-sm text-slate-500">No active reminders.</p>
                  <button onClick={() => setTab('prescriptions')} className="mt-2 text-xs font-semibold text-teal-700 hover:underline">
                    Upload a prescription or add a reminder →
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeReminders.slice(0, 4).map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {r.medicine_name} <span className="text-xs font-normal text-teal-700">({r.confirmed_dosage})</span>
                        </p>
                        <p className="text-xs text-slate-500">
                          Times: <strong>{r.reminder_times}</strong> {r.instructions ? `• ${r.instructions}` : ''}
                        </p>
                      </div>
                      <button
                        onClick={async () => {
                          await patientToolsApi.markReminderTaken(r.id)
                          showSuccess(`Marked ${r.medicine_name} as taken.`)
                          loadAll()
                        }}
                        className="btn-teal py-1.5 px-3 text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Taken
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {!loading && tab === 'book' && (
        <div className="space-y-6">
          <form onSubmit={searchDoctors} className="card-surface p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              value={docQuery}
              onChange={(e) => setDocQuery(e.target.value)}
              placeholder="Doctor name..."
              className="input-field"
            />
            <input
              value={docSpec}
              onChange={(e) => setDocSpec(e.target.value)}
              placeholder="Specialization (e.g. Cardiology)"
              className="input-field"
            />
            <select value={docHospId} onChange={(e) => setDocHospId(e.target.value)} className="input-field">
              <option value="">All Approved Hospitals</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.city})
                </option>
              ))}
            </select>
            <button type="submit" className="btn-primary">
              <Search className="h-4 w-4" /> Filter Doctors
            </button>
          </form>

          {doctors.length === 0 ? (
            <div className="card-surface p-10 text-center text-sm text-slate-500">
              No doctors matched your search criteria.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {doctors.map((d) => (
                <div key={d.id} className="card-surface p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-slate-900">{d.full_name}</h3>
                        <p className="text-xs font-semibold text-teal-700">{d.specialization}</p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                          d.emergency_unavailable
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : d.is_available
                            ? 'bg-mint-50 text-mint-700 border-mint-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {d.emergency_unavailable ? 'Emergency Off' : d.is_available ? 'Available' : 'Unavailable'}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-600">{d.qualifications}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {d.hospital_name} • {d.experience_years} yrs exp {d.consultation_fee ? `• ₹${d.consultation_fee}` : ''}
                    </p>
                    {d.consultation_info && (
                      <p className="mt-2 text-[11px] text-slate-500 italic">{d.consultation_info}</p>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setBookingDoc(d)
                      setSelectedSlot('')
                      loadDoctorSlots(d.id, bookingDate, setSlots)
                    }}
                    className="mt-4 btn-primary w-full text-xs"
                  >
                    <CalendarPlus className="h-4 w-4" /> Select Slot & Book
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!loading && tab === 'appointments' && (
        <div className="space-y-4">
          {appointments.length === 0 ? (
            <div className="card-surface p-12 text-center text-slate-500">
              You have no appointments yet. Go to &quot;Find & Book Doctor&quot; to schedule one.
            </div>
          ) : (
            appointments.map((a) => (
              <div key={a.id} className="card-surface p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-xs font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded">
                        {a.appointment_uid}
                      </span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGES[a.status]}`}>
                        {a.status}
                      </span>
                    </div>
                    <h3 className="mt-2 font-bold text-slate-900">
                      {a.doctor_name} <span className="text-sm font-medium text-teal-700">({a.doctor_specialization})</span>
                    </h3>
                    <p className="text-xs text-slate-600">
                      {a.hospital_name} • {a.appointment_date} | {a.slot_start.slice(0, 5)} – {a.slot_end.slice(0, 5)}
                    </p>
                    {a.reason_for_visit && <p className="mt-1 text-xs text-slate-500">Reason: {a.reason_for_visit}</p>}
                  </div>

                  {(a.status === 'Pending' || a.status === 'Confirmed') && (
                    <div className="flex gap-2">
                      <button onClick={() => openReschedule(a)} className="btn-outline text-xs py-2">
                        <RefreshCw className="h-3.5 w-3.5" /> Reschedule
                      </button>
                      <button
                        onClick={() => setCancelTarget(a)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                {a.queue_info && (
                  <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Queue Token: <strong className="text-teal-700">{a.queue_info.token_code}</strong> ({a.queue_info.queue_status})
                    </span>
                    <span>Patients Ahead: <strong>{a.queue_info.patients_ahead}</strong></span>
                    <span>
                      Approx. Wait:{' '}
                      <strong>
                        {a.queue_info.estimated_wait_minutes != null
                          ? `~${a.queue_info.estimated_wait_minutes} min (approx.)`
                          : 'N/A'}
                      </strong>
                    </span>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {!loading && tab === 'beds' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              <strong>Important Notice:</strong> Reported bed counts depend on updates submitted by participating hospitals and do not guarantee emergency admission. Always check the last-updated timestamp and contact the hospital directly for urgent cases.
            </span>
          </div>

          {hospitals.map((h) => (
            <div key={h.id} className="card-surface p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{h.name}</h3>
                  <p className="text-xs text-slate-500">
                    {h.address}, {h.city} • {h.contact_number}
                  </p>
                </div>
              </div>
              {h.beds?.length === 0 ? (
                <p className="text-xs text-slate-500">No bed availability reported by this hospital yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {h.beds.map((b) => (
                    <div key={b.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <p className="text-xs font-bold text-slate-800">{b.bed_category}</p>
                      <p className="mt-1.5 text-2xl font-bold text-teal-700">{b.available_beds}</p>
                      <p className="text-[11px] text-slate-600">
                        Available of {b.total_beds} total ({b.occupied_beds} occupied)
                      </p>
                      <p className="mt-2 text-[10px] text-slate-400 flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {new Date(b.updated_at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!loading && tab === 'prescriptions' && (
        <div className="space-y-6">
          <div className="rounded-xl bg-blue-50 border border-blue-200 p-3.5 text-xs text-blue-900 flex items-start gap-2">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" />
            <span>
              Upload a prescription image or PDF for OCR text extraction. You must review and confirm exact medicine names, dosages, and timings before reminders are created. The system never independently prescribes or guesses missing dosages.
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Upload Prescription Card */}
            <div className="card-surface p-5">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <FileText className="h-5 w-5 text-brand-600" /> Upload Prescription (OCR)
              </h2>
              <label className="mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 cursor-pointer hover:border-teal-500 transition">
                <Upload className="h-7 w-7 text-teal-600" />
                <span className="mt-2 text-sm font-semibold text-slate-800">
                  {uploadingRx ? 'Uploading & running OCR...' : 'Click to upload PNG, JPG, or PDF'}
                </span>
                <span className="mt-1 text-xs text-slate-500">Max 10 MB • Private to your account</span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.pdf"
                  onChange={handleRxUpload}
                  disabled={uploadingRx}
                  className="hidden"
                />
              </label>

              <h3 className="mt-5 text-xs font-bold uppercase text-slate-500">Uploaded Prescriptions</h3>
              <div className="mt-2 space-y-2 max-h-64 overflow-y-auto">
                {prescriptions.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">No prescriptions uploaded yet.</p>
                ) : (
                  prescriptions.map((rx) => (
                    <div key={rx.id} className="rounded-xl border border-slate-200 p-3 text-xs flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-800">{rx.original_filename}</p>
                        <p className="text-slate-500">
                          Status: <strong>{rx.review_status}</strong> • Engine: {rx.ocr_engine || 'N/A'}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setReviewRx(rx)
                          setReviewMeds(
                            rx.medicines?.length > 0
                              ? rx.medicines.map((m) => ({
                                  medicine_name: m.medicine_name || '',
                                  dosage: m.dosage || '',
                                  frequency: m.frequency || '',
                                  timing_instructions: m.timing_instructions || '',
                                  duration_days: m.duration_days || '',
                                }))
                              : [{ medicine_name: '', dosage: '', frequency: '', timing_instructions: '', duration_days: '' }]
                          )
                        }}
                        className="btn-outline py-1 px-2.5 text-xs"
                      >
                        Review
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Manual Confirmed Reminder Form */}
            <div className="card-surface p-5">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <Plus className="h-5 w-5 text-teal-600" /> Add Confirmed Medicine Reminder
              </h2>
              <form onSubmit={handleCreateManualReminder} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Medicine Name *</label>
                    <input
                      required
                      value={manualRem.medicine_name}
                      onChange={(e) => setManualRem({ ...manualRem, medicine_name: e.target.value })}
                      className="input-field"
                      placeholder="e.g. Paracetamol"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Confirmed Dosage *</label>
                    <input
                      required
                      value={manualRem.confirmed_dosage}
                      onChange={(e) => setManualRem({ ...manualRem, confirmed_dosage: e.target.value })}
                      className="input-field"
                      placeholder="e.g. 500 mg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Reminder Times (HH:MM) *</label>
                    <input
                      required
                      value={manualRem.reminder_times}
                      onChange={(e) => setManualRem({ ...manualRem, reminder_times: e.target.value })}
                      className="input-field"
                      placeholder="08:00,20:00"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date *</label>
                    <input
                      type="date"
                      required
                      value={manualRem.start_date}
                      onChange={(e) => setManualRem({ ...manualRem, start_date: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Instructions</label>
                  <input
                    value={manualRem.instructions}
                    onChange={(e) => setManualRem({ ...manualRem, instructions: e.target.value })}
                    className="input-field"
                    placeholder="e.g. After meals"
                  />
                </div>
                <label className="flex items-start gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={manualRem.patient_confirmed}
                    onChange={(e) => setManualRem({ ...manualRem, patient_confirmed: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>I confirm this dosage and schedule matches my doctor&apos;s prescription.</span>
                </label>
                <button type="submit" className="btn-teal w-full">Save Medicine Reminder</button>
              </form>
            </div>
          </div>

          {/* Active & Paused Reminders List */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-slate-900">My Medicine Schedules</h2>
              <button onClick={enableBrowserAlarms} className="btn-outline text-xs py-1.5 px-3">
                <AlarmClock className="h-3.5 w-3.5" /> Test Browser Alarm
              </button>
            </div>
            {reminders.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">No medicine reminders created yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {reminders.map((r) => (
                  <div key={r.id} className="rounded-xl border border-slate-200 p-4 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-slate-900">{r.medicine_name}</h4>
                        <span className="rounded bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                          {r.confirmed_dosage}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Times: <strong>{r.reminder_times}</strong> {r.instructions ? `• ${r.instructions}` : ''}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        From {r.start_date} {r.end_date ? `to ${r.end_date}` : ''}
                        {r.last_taken_at ? ` • Last taken: ${new Date(r.last_taken_at).toLocaleString()}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <button
                        onClick={async () => {
                          await patientToolsApi.updateReminder(r.id, { is_active: !r.is_active })
                          loadAll()
                        }}
                        className="btn-outline py-1 px-2 text-[11px]"
                      >
                        {r.is_active ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        onClick={async () => {
                          await patientToolsApi.deleteReminder(r.id)
                          showSuccess('Reminder deleted.')
                          loadAll()
                        }}
                        className="text-rose-600 hover:text-rose-800 p-1 self-end"
                        title="Delete reminder"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {!loading && tab === 'profile' && (
        <div className="card-surface p-6 max-w-2xl">
          <h2 className="text-lg font-bold text-slate-900">Patient Profile</h2>
          <p className="text-xs text-slate-500 mt-1">Keep your contact and emergency details up to date.</p>
          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  required
                  value={profileForm.full_name}
                  onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                <input
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={profileForm.date_of_birth}
                  onChange={(e) => setProfileForm({ ...profileForm, date_of_birth: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Age</label>
                <input
                  type="number"
                  min={0}
                  max={130}
                  value={profileForm.age}
                  onChange={(e) => setProfileForm({ ...profileForm, age: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Gender</label>
                <select
                  value={profileForm.gender}
                  onChange={(e) => setProfileForm({ ...profileForm, gender: e.target.value })}
                  className="input-field"
                >
                  <option value="">Not specified</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Blood Group</label>
                <input
                  value={profileForm.blood_group}
                  onChange={(e) => setProfileForm({ ...profileForm, blood_group: e.target.value })}
                  className="input-field"
                  placeholder="e.g. O+"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
              <input
                value={profileForm.address}
                onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Emergency Contact</label>
              <input
                value={profileForm.emergency_contact}
                onChange={(e) => setProfileForm({ ...profileForm, emergency_contact: e.target.value })}
                className="input-field"
                placeholder="Name & Phone"
              />
            </div>
            <button type="submit" className="btn-primary">Save Profile</button>
          </form>
        </div>
      )}

      {/* Book Appointment Modal */}
      {bookingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Book with {bookingDoc.full_name}</h3>
                <p className="text-xs text-teal-700">{bookingDoc.specialization} • {bookingDoc.hospital_name}</p>
              </div>
              <button onClick={() => setBookingDoc(null)}><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleBook} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Appointment Date</label>
                <input
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={bookingDate}
                  onChange={(e) => {
                    setBookingDate(e.target.value)
                    loadDoctorSlots(bookingDoc.id, e.target.value, setSlots)
                  }}
                  className="input-field"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Available Slots</label>
                {slots.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">No schedule windows on this date.</p>
                ) : (
                  <div className="grid grid-cols-4 gap-2 max-h-48 overflow-y-auto">
                    {slots.map((s) => (
                      <button
                        key={s.slot_start}
                        type="button"
                        disabled={!s.is_available}
                        title={s.unavailable_reason || 'Available'}
                        onClick={() => setSelectedSlot(s.slot_start)}
                        className={`rounded-lg border px-2 py-2 text-xs font-semibold ${
                          !s.is_available
                            ? 'bg-slate-100 text-slate-400 line-through cursor-not-allowed'
                            : selectedSlot === s.slot_start
                            ? 'bg-brand-600 text-white border-brand-600'
                            : 'bg-white border-teal-200 text-teal-800 hover:bg-teal-50'
                        }`}
                      >
                        {s.slot_start.slice(0, 5)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason for Visit</label>
                <input
                  value={visitReason}
                  onChange={(e) => setVisitReason(e.target.value)}
                  className="input-field"
                  placeholder="Optional reason..."
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setBookingDoc(null)} className="btn-outline">Close</button>
                <button type="submit" disabled={bookingBusy || !selectedSlot} className="btn-primary">
                  {bookingBusy ? 'Booking...' : 'Confirm Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-bold text-slate-900">Reschedule {rescheduleTarget.appointment_uid}</h3>
              <button onClick={() => setRescheduleTarget(null)}><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleReschedule} className="mt-4 space-y-4">
              <input
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                value={rescheduleDate}
                onChange={(e) => {
                  setRescheduleDate(e.target.value)
                  loadDoctorSlots(rescheduleTarget.doctor_id, e.target.value, setRescheduleSlots)
                }}
                className="input-field"
                required
              />
              <div className="grid grid-cols-4 gap-2 max-h-48 overflow-y-auto">
                {rescheduleSlots.map((s) => (
                  <button
                    key={s.slot_start}
                    type="button"
                    disabled={!s.is_available}
                    onClick={() => setRescheduleSlot(s.slot_start)}
                    className={`rounded-lg border px-2 py-2 text-xs font-semibold ${
                      !s.is_available
                        ? 'bg-slate-100 text-slate-400 line-through cursor-not-allowed'
                        : rescheduleSlot === s.slot_start
                        ? 'bg-brand-600 text-white border-brand-600'
                        : 'bg-white border-teal-200 text-teal-800 hover:bg-teal-50'
                    }`}
                  >
                    {s.slot_start.slice(0, 5)}
                  </button>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRescheduleTarget(null)} className="btn-outline">Cancel</button>
                <button type="submit" disabled={!rescheduleSlot} className="btn-teal">Save New Slot</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OCR Review & Confirmation Modal */}
      {reviewRx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Review Extracted Prescription</h3>
                <p className="text-xs text-slate-500">
                  {reviewRx.original_filename} • OCR Engine: {reviewRx.ocr_engine}
                </p>
              </div>
              <button onClick={() => setReviewRx(null)}><X className="h-5 w-5" /></button>
            </div>

            {reviewRx.extracted_text ? (
              <pre className="mt-3 max-h-32 overflow-y-auto rounded-xl bg-slate-900 text-slate-100 p-3 text-xs whitespace-pre-wrap">
                {reviewRx.extracted_text}
              </pre>
            ) : (
              <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                No automatic text could be extracted ({reviewRx.ocr_engine}). Please enter the medicines and dosages from your prescription manually below.
              </div>
            )}

            <form onSubmit={handleConfirmRx} className="mt-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase text-slate-600">
                  Confirm Medicine Names & Dosages (Required)
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    setReviewMeds([
                      ...reviewMeds,
                      { medicine_name: '', dosage: '', frequency: '', timing_instructions: '', duration_days: '' },
                    ])
                  }
                  className="text-xs font-semibold text-brand-600 hover:underline"
                >
                  + Add Row
                </button>
              </div>

              {reviewMeds.map((m, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-5 gap-2 rounded-xl border border-slate-200 p-2.5 bg-slate-50">
                  <input
                    required
                    placeholder="Medicine *"
                    value={m.medicine_name}
                    onChange={(e) => {
                      const copy = [...reviewMeds]
                      copy[idx].medicine_name = e.target.value
                      setReviewMeds(copy)
                    }}
                    className="input-field py-1.5 text-xs sm:col-span-2"
                  />
                  <input
                    required
                    placeholder="Dosage * (e.g. 500 mg)"
                    value={m.dosage}
                    onChange={(e) => {
                      const copy = [...reviewMeds]
                      copy[idx].dosage = e.target.value
                      setReviewMeds(copy)
                    }}
                    className="input-field py-1.5 text-xs"
                  />
                  <input
                    placeholder="Timing (e.g. After food)"
                    value={m.timing_instructions}
                    onChange={(e) => {
                      const copy = [...reviewMeds]
                      copy[idx].timing_instructions = e.target.value
                      setReviewMeds(copy)
                    }}
                    className="input-field py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder="Days"
                    value={m.duration_days}
                    onChange={(e) => {
                      const copy = [...reviewMeds]
                      copy[idx].duration_days = e.target.value
                      setReviewMeds(copy)
                    }}
                    className="input-field py-1.5 text-xs"
                  />
                </div>
              ))}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Reminder Times (HH:MM)</label>
                  <input
                    value={defaultTimes}
                    onChange={(e) => setDefaultTimes(e.target.value)}
                    className="input-field"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 pt-5">
                  <input
                    type="checkbox"
                    checked={createRemindersFlag}
                    onChange={(e) => setCreateRemindersFlag(e.target.checked)}
                  />
                  Create active reminders after confirming
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReviewRx(null)} className="btn-outline">Cancel</button>
                <button type="submit" className="btn-teal">Confirm Prescription & Schedule</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Appointment?"
        message={`Are you sure you want to cancel appointment ${cancelTarget?.appointment_uid} with ${cancelTarget?.doctor_name}?`}
        confirmLabel="Yes, Cancel Appointment"
        onConfirm={handleCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </DashboardLayout>
  )
}
