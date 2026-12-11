import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Search,
  Stethoscope,
  X,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { appointmentsApi, extractErrorMessage, publicApi } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function PublicDoctorsPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { showSuccess, showError } = useToast()

  const [doctors, setDoctors] = useState([])
  const [hospitals, setHospitals] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [specialization, setSpecialization] = useState('')
  const [hospitalId, setHospitalId] = useState(searchParams.get('hospital_id') || '')

  // Booking modal state
  const [bookingDoc, setBookingDoc] = useState(null)
  const [targetDate, setTargetDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return d.toISOString().slice(0, 10)
  })
  const [slots, setSlots] = useState([])
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loadData = async (hospFilter = hospitalId) => {
    setLoading(true)
    try {
      const [docRes, hospRes] = await Promise.all([
        publicApi.listDoctors({
          q: q || undefined,
          specialization: specialization || undefined,
          hospital_id: hospFilter || undefined,
        }),
        publicApi.listHospitals(),
      ])
      setDoctors(docRes.data || [])
      setHospitals(hospRes.data || [])
    } catch (err) {
      showError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const fetchSlots = async (docId, dateStr) => {
    setLoadingSlots(true)
    setSelectedSlot(null)
    try {
      const res = await publicApi.getDoctorSlots(docId, dateStr)
      setSlots(res.data || [])
    } catch (err) {
      showError(extractErrorMessage(err))
      setSlots([])
    } finally {
      setLoadingSlots(false)
    }
  }

  const openBooking = (doc) => {
    setBookingDoc(doc)
    fetchSlots(doc.id, targetDate)
  }

  const handleBook = async (e) => {
    e.preventDefault()
    if (!user) {
      showError('Please log in as a Patient to book an appointment.')
      navigate('/login?role=patient')
      return
    }
    if (user.role !== 'patient') {
      showError('Only Patient accounts can book appointments.')
      return
    }
    if (!selectedSlot) {
      showError('Please select an available time slot.')
      return
    }
    setSubmitting(true)
    try {
      const res = await appointmentsApi.book({
        hospital_id: bookingDoc.hospital_id,
        doctor_id: bookingDoc.id,
        appointment_date: targetDate,
        slot_start: selectedSlot,
        reason_for_visit: reason || undefined,
      })
      showSuccess(`Appointment booked (${res.data.appointment_uid})! Status: ${res.data.status}.`)
      setBookingDoc(null)
      setReason('')
      navigate('/dashboard/patient')
    } catch (err) {
      showError(extractErrorMessage(err))
      fetchSlots(bookingDoc.id, targetDate)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 mx-auto max-w-7xl w-full px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Find Doctors & Check Availability</h1>
          <p className="mt-1 text-sm text-slate-600">
            Discover verified specialists, view consultation schedules, and book open appointment slots.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            loadData()
          }}
          className="mt-6 card-surface p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
        >
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Doctor name or qualification..."
            className="input-field"
          />
          <input
            type="text"
            value={specialization}
            onChange={(e) => setSpecialization(e.target.value)}
            placeholder="Specialization (e.g. Cardiology)"
            className="input-field"
          />
          <select
            value={hospitalId}
            onChange={(e) => setHospitalId(e.target.value)}
            className="input-field"
          >
            <option value="">All Approved Hospitals</option>
            {hospitals.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.city})
              </option>
            ))}
          </select>
          <button type="submit" className="btn-primary">
            <Search className="h-4 w-4" /> Search Doctors
          </button>
        </form>

        {loading ? (
          <div className="py-16 text-center text-slate-500">Loading available doctors...</div>
        ) : doctors.length === 0 ? (
          <div className="mt-8 card-surface p-12 text-center">
            <Stethoscope className="h-10 w-10 text-slate-300 mx-auto" />
            <h3 className="mt-3 font-semibold text-slate-800">No doctors matched your filters</h3>
            <p className="mt-1 text-sm text-slate-500">Try searching a broader specialization or selecting all hospitals.</p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {doctors.map((d) => (
              <div key={d.id} className="card-surface p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">{d.full_name}</h2>
                      <p className="text-sm font-semibold text-teal-700">{d.specialization}</p>
                    </div>
                    {d.emergency_unavailable ? (
                      <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                        Emergency Unavailable
                      </span>
                    ) : d.is_available ? (
                      <span className="rounded-full bg-mint-50 border border-mint-200 px-2.5 py-0.5 text-[11px] font-semibold text-mint-700">
                        Available
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                        Unavailable
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-xs text-slate-600">{d.qualifications}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {d.experience_years} years experience • {d.consultation_mode}
                    {d.consultation_fee != null ? ` • ₹${d.consultation_fee}` : ''}
                  </p>

                  <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-brand-700">
                    <Building2 className="h-4 w-4 shrink-0" />
                    <span>
                      {d.hospital_name} ({d.hospital_city})
                    </span>
                  </div>

                  {d.bio && <p className="mt-2 text-xs text-slate-600 line-clamp-2">{d.bio}</p>}

                  {d.schedules?.length > 0 && (
                    <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-600">
                      <p className="font-semibold text-slate-700 mb-1 flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-teal-600" /> Weekly Schedule
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {d.schedules.slice(0, 4).map((s) => (
                          <span key={s.id} className="rounded bg-white border border-slate-200 px-1.5 py-0.5">
                            {DAY_NAMES[s.day_of_week]} {s.start_time.slice(0, 5)}-{s.end_time.slice(0, 5)}
                          </span>
                        ))}
                        {d.schedules.length > 4 && <span>+{d.schedules.length - 4} more</span>}
                      </div>
                    </div>
                  )}
                </div>

                <button onClick={() => openBooking(d)} className="mt-5 btn-primary w-full">
                  <Calendar className="h-4 w-4" /> Check Slots & Book
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Booking Modal */}
        {bookingDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Book with {bookingDoc.full_name}</h2>
                  <p className="text-sm text-teal-700 font-medium">
                    {bookingDoc.specialization} • {bookingDoc.hospital_name}
                  </p>
                </div>
                <button onClick={() => setBookingDoc(null)} className="rounded-lg p-1.5 hover:bg-slate-100">
                  <X className="h-5 w-5" />
                </button>
              </div>

              {bookingDoc.emergency_unavailable && (
                <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-start gap-2 text-xs text-rose-800">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Doctor reported emergency unavailability: {bookingDoc.emergency_note || 'Slots temporarily blocked.'}
                  </span>
                </div>
              )}

              <form onSubmit={handleBook} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Select Appointment Date</label>
                  <input
                    type="date"
                    min={new Date().toISOString().slice(0, 10)}
                    value={targetDate}
                    onChange={(e) => {
                      setTargetDate(e.target.value)
                      fetchSlots(bookingDoc.id, e.target.value)
                    }}
                    className="input-field"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Available Time Slots</label>
                  {loadingSlots ? (
                    <p className="text-xs text-slate-500 py-4">Loading doctor schedule slots...</p>
                  ) : slots.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500 text-center">
                      No consultation schedule configured on this day. Please pick another date.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-52 overflow-y-auto p-1">
                      {slots.map((s) => {
                        const startStr = s.slot_start.slice(0, 5)
                        const isPicked = selectedSlot === s.slot_start
                        return (
                          <button
                            key={s.slot_start}
                            type="button"
                            disabled={!s.is_available}
                            title={s.unavailable_reason || 'Available'}
                            onClick={() => setSelectedSlot(s.slot_start)}
                            className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                              !s.is_available
                                ? 'bg-slate-100 border-slate-200 text-slate-400 line-through cursor-not-allowed'
                                : isPicked
                                ? 'bg-brand-600 border-brand-600 text-white'
                                : 'bg-white border-teal-200 text-teal-800 hover:bg-teal-50'
                            }`}
                          >
                            {startStr}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Reason for Visit (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Briefly describe symptoms or consultation purpose..."
                    className="input-field"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button type="button" onClick={() => setBookingDoc(null)} className="btn-outline">
                    Cancel
                  </button>
                  <button type="submit" disabled={submitting || !selectedSlot} className="btn-primary">
                    <CheckCircle2 className="h-4 w-4" />
                    {submitting ? 'Booking...' : 'Confirm Appointment'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  )
}
