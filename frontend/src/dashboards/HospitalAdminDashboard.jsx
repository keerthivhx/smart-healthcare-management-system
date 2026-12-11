import { useEffect, useState } from 'react'
import {
  BedDouble,
  Building2,
  Calendar,
  FolderKanban,
  LayoutDashboard,
  Plus,
  Stethoscope,
  Trash2,
  Upload,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import DashboardLayout from '../layouts/DashboardLayout'
import ConfirmDialog from '../components/ConfirmDialog'
import { useToast } from '../context/ToastContext'
import { appointmentsApi, extractErrorMessage, hospitalAdminApi } from '../services/api'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function HospitalAdminDashboard() {
  const { showSuccess, showError } = useToast()
  const [tab, setTab] = useState('overview')
  const [hospital, setHospital] = useState(null)
  const [departments, setDepartments] = useState([])
  const [doctors, setDoctors] = useState([])
  const [beds, setBeds] = useState([])
  const [appointments, setAppointments] = useState([])
  const [loading, setLoading] = useState(true)

  // Forms
  const [hospForm, setHospForm] = useState({
    name: '',
    address: '',
    city: '',
    state: '',
    contact_number: '',
    email: '',
    operating_hours: '',
    description: '',
  })
  const [deptForm, setDeptForm] = useState({ name: '', head_name: '', floor_or_wing: '', description: '' })
  const [bedForm, setBedForm] = useState({ bed_category: 'General Ward', total_beds: 50, occupied_beds: 20, notes: '' })
  const [docForm, setDocForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    qualifications: '',
    specialization: '',
    experience_years: 2,
    registration_number: '',
    consultation_fee: 500,
    consultation_mode: 'In-Person',
    department_ids: [],
  })
  const [schedTargetDoc, setSchedTargetDoc] = useState('')
  const [schedForm, setSchedForm] = useState({
    day_of_week: 0,
    start_time: '09:00',
    end_time: '13:00',
    slot_duration_minutes: 20,
  })
  const [aptFilterDoc, setAptFilterDoc] = useState('')
  const [aptFilterStatus, setAptFilterStatus] = useState('')
  const [deactivateTarget, setDeactivateTarget] = useState(null)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [hRes, dRes, docRes, bRes, aRes] = await Promise.all([
        hospitalAdminApi.getHospital(),
        hospitalAdminApi.listDepartments(),
        hospitalAdminApi.listDoctors(),
        hospitalAdminApi.listBeds(),
        hospitalAdminApi.listAppointments({
          doctor_id: aptFilterDoc || undefined,
          status: aptFilterStatus || undefined,
        }),
      ])
      const h = hRes.data
      setHospital(h)
      setHospForm({
        name: h.name || '',
        address: h.address || '',
        city: h.city || '',
        state: h.state || '',
        contact_number: h.contact_number || '',
        email: h.email || '',
        operating_hours: h.operating_hours || '',
        description: h.description || '',
      })
      setDepartments(dRes.data || [])
      setDoctors(docRes.data || [])
      setBeds(bRes.data || [])
      setAppointments(aRes.data || [])
    } catch (err) {
      showError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleSaveHospital = async (e) => {
    e.preventDefault()
    try {
      await hospitalAdminApi.updateHospital(hospForm)
      showSuccess('Hospital profile updated.')
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      await hospitalAdminApi.uploadLogo(file)
      showSuccess('Hospital logo uploaded.')
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleAddDepartment = async (e) => {
    e.preventDefault()
    try {
      await hospitalAdminApi.addDepartment(deptForm)
      showSuccess('Department added.')
      setDeptForm({ name: '', head_name: '', floor_or_wing: '', description: '' })
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleUpsertBed = async (e) => {
    e.preventDefault()
    if (Number(bedForm.occupied_beds) > Number(bedForm.total_beds)) {
      return showError('Occupied beds cannot exceed total beds.')
    }
    try {
      await hospitalAdminApi.upsertBed({
        bed_category: bedForm.bed_category,
        total_beds: Number(bedForm.total_beds),
        occupied_beds: Number(bedForm.occupied_beds),
        notes: bedForm.notes || undefined,
      })
      showSuccess(`Bed availability updated for ${bedForm.bed_category}.`)
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleAddDoctor = async (e) => {
    e.preventDefault()
    try {
      await hospitalAdminApi.addDoctor({
        ...docForm,
        experience_years: Number(docForm.experience_years),
        consultation_fee: docForm.consultation_fee ? Number(docForm.consultation_fee) : null,
      })
      showSuccess('Doctor added to hospital.')
      setDocForm({
        full_name: '',
        email: '',
        phone: '',
        password: '',
        qualifications: '',
        specialization: '',
        experience_years: 2,
        registration_number: '',
        consultation_fee: 500,
        consultation_mode: 'In-Person',
        department_ids: [],
      })
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleAddScheduleForDoc = async (e) => {
    e.preventDefault()
    if (!schedTargetDoc) return showError('Select a doctor first.')
    try {
      await hospitalAdminApi.addDoctorSchedule(schedTargetDoc, {
        day_of_week: Number(schedForm.day_of_week),
        start_time: `${schedForm.start_time}:00`,
        end_time: `${schedForm.end_time}:00`,
        slot_duration_minutes: Number(schedForm.slot_duration_minutes),
      })
      showSuccess('Doctor schedule added.')
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const totalBeds = beds.reduce((s, b) => s + b.total_beds, 0)
  const availBeds = beds.reduce((s, b) => s + b.available_beds, 0)

  const navItems = [
    { key: 'overview', label: 'Hospital Overview', icon: LayoutDashboard },
    { key: 'beds', label: 'Bed Management', icon: BedDouble },
    { key: 'doctors', label: 'Doctors & Schedules', icon: Stethoscope, badge: doctors.length },
    { key: 'departments', label: 'Departments', icon: FolderKanban, badge: departments.length },
    { key: 'appointments', label: 'Appointments', icon: Calendar, badge: appointments.length },
    { key: 'hospital', label: 'Hospital Profile', icon: Building2 },
  ]

  return (
    <DashboardLayout navItems={navItems} activeTab={tab} onTabChange={setTab}>
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading hospital administration...</div>
      ) : (
        <div className="space-y-6">
          {/* Verification Status Banner */}
          {hospital && (
            <div
              className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm ${
                hospital.verification_status === 'Approved'
                  ? 'bg-mint-50 border-mint-200 text-mint-900'
                  : hospital.verification_status === 'Pending'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div>
                <strong>{hospital.name}</strong> — Platform Verification Status:{' '}
                <span className="font-bold underline">{hospital.verification_status}</span>
                {hospital.verification_status === 'Pending' &&
                  ' (Your hospital will appear in patient searches once approved by a Super Administrator.)'}
              </div>
              <span className="text-xs font-mono">Reg: {hospital.registration_number}</span>
            </div>
          )}

          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="card-surface p-5">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Doctors</p>
                  <p className="mt-1 text-3xl font-bold text-slate-900">{doctors.length}</p>
                </div>
                <div className="card-surface p-5">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Departments</p>
                  <p className="mt-1 text-3xl font-bold text-brand-600">{departments.length}</p>
                </div>
                <div className="card-surface p-5">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Available Beds</p>
                  <p className="mt-1 text-3xl font-bold text-teal-700">
                    {availBeds} <span className="text-sm font-normal text-slate-500">/ {totalBeds}</span>
                  </p>
                </div>
                <div className="card-surface p-5">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Appointments</p>
                  <p className="mt-1 text-3xl font-bold text-slate-900">{appointments.length}</p>
                </div>
              </div>

              <div className="card-surface p-5">
                <h2 className="font-bold text-slate-900 mb-3">Bed Capacity by Ward Category</h2>
                {beds.length === 0 ? (
                  <p className="text-sm text-slate-500 py-8 text-center">No bed categories entered yet.</p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={beds}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="bed_category" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="occupied_beds" name="Occupied" fill="#2563eb" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="available_beds" name="Available" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'beds' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form onSubmit={handleUpsertBed} className="card-surface p-5 space-y-3 h-fit">
                <h2 className="font-bold text-slate-900">Update Bed Availability</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bed Category</label>
                  <input
                    required
                    value={bedForm.bed_category}
                    onChange={(e) => setBedForm({ ...bedForm, bed_category: e.target.value })}
                    className="input-field"
                    placeholder="e.g. General Ward, ICU, Emergency"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Total Beds</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={bedForm.total_beds}
                      onChange={(e) => setBedForm({ ...bedForm, total_beds: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Occupied Beds</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={bedForm.occupied_beds}
                      onChange={(e) => setBedForm({ ...bedForm, occupied_beds: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>
                <p className="text-xs text-teal-700 font-semibold">
                  Calculated Available:{' '}
                  {Math.max(0, Number(bedForm.total_beds || 0) - Number(bedForm.occupied_beds || 0))}
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                  <input
                    value={bedForm.notes}
                    onChange={(e) => setBedForm({ ...bedForm, notes: e.target.value })}
                    className="input-field"
                    placeholder="Optional update note"
                  />
                </div>
                <button type="submit" className="btn-teal w-full">Save Bed Count</button>
              </form>

              <div className="card-surface p-5 lg:col-span-2 space-y-3">
                <h2 className="font-bold text-slate-900">Current Hospital Bed Status</h2>
                {beds.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">No bed categories recorded yet.</p>
                ) : (
                  beds.map((b) => (
                    <div key={b.id} className="rounded-xl border border-slate-200 p-4 flex items-center justify-between">
                      <div>
                        <p className="font-bold text-slate-900">{b.bed_category}</p>
                        <p className="text-xs text-slate-500">
                          Last updated: {new Date(b.updated_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right text-xs">
                          <p className="font-bold text-teal-700 text-base">{b.available_beds} Free</p>
                          <p className="text-slate-500">{b.occupied_beds} Occupied / {b.total_beds} Total</p>
                        </div>
                        <button
                          onClick={() =>
                            setBedForm({
                              bed_category: b.bed_category,
                              total_beds: b.total_beds,
                              occupied_beds: b.occupied_beds,
                              notes: b.notes || '',
                            })
                          }
                          className="btn-outline py-1 px-2.5 text-xs"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'doctors' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form onSubmit={handleAddDoctor} className="card-surface p-5 space-y-3">
                  <h2 className="font-bold text-slate-900 flex items-center gap-2">
                    <Plus className="h-4 w-4 text-brand-600" /> Add Doctor to Hospital
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input required placeholder="Full Name *" value={docForm.full_name} onChange={(e) => setDocForm({ ...docForm, full_name: e.target.value })} className="input-field" />
                    <input type="email" required placeholder="Login Email *" value={docForm.email} onChange={(e) => setDocForm({ ...docForm, email: e.target.value })} className="input-field" />
                    <input type="password" required minLength={8} placeholder="Temp Password (8+ chars) *" value={docForm.password} onChange={(e) => setDocForm({ ...docForm, password: e.target.value })} className="input-field" />
                    <input placeholder="Phone" value={docForm.phone} onChange={(e) => setDocForm({ ...docForm, phone: e.target.value })} className="input-field" />
                    <input required placeholder="Specialization *" value={docForm.specialization} onChange={(e) => setDocForm({ ...docForm, specialization: e.target.value })} className="input-field" />
                    <input required placeholder="Qualifications *" value={docForm.qualifications} onChange={(e) => setDocForm({ ...docForm, qualifications: e.target.value })} className="input-field" />
                    <input type="number" min={0} placeholder="Exp (Years)" value={docForm.experience_years} onChange={(e) => setDocForm({ ...docForm, experience_years: e.target.value })} className="input-field" />
                    <input type="number" min={0} placeholder="Consultation Fee" value={docForm.consultation_fee} onChange={(e) => setDocForm({ ...docForm, consultation_fee: e.target.value })} className="input-field" />
                  </div>
                  {departments.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Assign Departments</label>
                      <div className="flex flex-wrap gap-2">
                        {departments.map((d) => {
                          const checked = docForm.department_ids.includes(d.id)
                          return (
                            <label key={d.id} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked
                                    ? [...docForm.department_ids, d.id]
                                    : docForm.department_ids.filter((id) => id !== d.id)
                                  setDocForm({ ...docForm, department_ids: next })
                                }}
                              />
                              {d.name}
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  <button type="submit" className="btn-primary w-full">Create Doctor Account</button>
                </form>

                <form onSubmit={handleAddScheduleForDoc} className="card-surface p-5 space-y-3 h-fit">
                  <h2 className="font-bold text-slate-900">Manage Doctor Weekly Schedule</h2>
                  <select required value={schedTargetDoc} onChange={(e) => setSchedTargetDoc(e.target.value)} className="input-field">
                    <option value="">Select Doctor...</option>
                    {doctors.filter((d) => d.is_active).map((d) => (
                      <option key={d.id} value={d.id}>{d.full_name} ({d.specialization})</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-3">
                    <select value={schedForm.day_of_week} onChange={(e) => setSchedForm({ ...schedForm, day_of_week: e.target.value })} className="input-field">
                      {DAYS.map((day, idx) => (
                        <option key={day} value={idx}>{day}</option>
                      ))}
                    </select>
                    <input type="number" min={5} max={180} value={schedForm.slot_duration_minutes} onChange={(e) => setSchedForm({ ...schedForm, slot_duration_minutes: e.target.value })} className="input-field" placeholder="Slot mins" />
                    <input type="time" value={schedForm.start_time} onChange={(e) => setSchedForm({ ...schedForm, start_time: e.target.value })} className="input-field" />
                    <input type="time" value={schedForm.end_time} onChange={(e) => setSchedForm({ ...schedForm, end_time: e.target.value })} className="input-field" />
                  </div>
                  <button type="submit" className="btn-teal w-full">Add Schedule Window</button>
                </form>
              </div>

              <div className="card-surface p-5 space-y-3">
                <h2 className="font-bold text-slate-900">Hospital Doctors ({doctors.length})</h2>
                {doctors.map((d) => (
                  <div key={d.id} className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-slate-900">{d.full_name}</h3>
                        <span className="text-xs font-semibold text-teal-700">{d.specialization}</span>
                        {!d.is_active && <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] text-rose-700">Deactivated</span>}
                      </div>
                      <p className="text-xs text-slate-600">{d.qualifications} • {d.email}</p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Schedules: {d.schedules?.length || 0} windows • Departments: {d.departments?.map((x) => x.name).join(', ') || 'None'}
                      </p>
                    </div>
                    {d.is_active && (
                      <button
                        onClick={() => setDeactivateTarget(d)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                      >
                        Deactivate
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'departments' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form onSubmit={handleAddDepartment} className="card-surface p-5 space-y-3 h-fit">
                <h2 className="font-bold text-slate-900">Add Department</h2>
                <input required placeholder="Department Name *" value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} className="input-field" />
                <input placeholder="Department Head" value={deptForm.head_name} onChange={(e) => setDeptForm({ ...deptForm, head_name: e.target.value })} className="input-field" />
                <input placeholder="Floor / Wing" value={deptForm.floor_or_wing} onChange={(e) => setDeptForm({ ...deptForm, floor_or_wing: e.target.value })} className="input-field" />
                <textarea rows={2} placeholder="Description" value={deptForm.description} onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })} className="input-field" />
                <button type="submit" className="btn-primary w-full">Add Department</button>
              </form>
              <div className="card-surface p-5 lg:col-span-2 space-y-2">
                <h2 className="font-bold text-slate-900 mb-3">Hospital Departments</h2>
                {departments.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">No departments added yet.</p>
                ) : (
                  departments.map((d) => (
                    <div key={d.id} className="rounded-xl border border-slate-200 p-3.5 flex items-center justify-between">
                      <div>
                        <p className="font-bold text-slate-900">{d.name}</p>
                        <p className="text-xs text-slate-500">
                          {d.head_name ? `Head: ${d.head_name}` : ''} {d.floor_or_wing ? `• ${d.floor_or_wing}` : ''}
                        </p>
                        {d.description && <p className="text-xs text-slate-600 mt-1">{d.description}</p>}
                      </div>
                      <button
                        onClick={async () => {
                          await hospitalAdminApi.deleteDepartment(d.id)
                          showSuccess('Department removed.')
                          loadAll()
                        }}
                        className="text-rose-600 hover:text-rose-800 p-1"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'appointments' && (
            <div className="space-y-4">
              <div className="card-surface p-4 flex flex-wrap gap-3 items-center">
                <select value={aptFilterDoc} onChange={(e) => setAptFilterDoc(e.target.value)} className="input-field w-auto min-w-[200px]">
                  <option value="">All Doctors</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>{d.full_name}</option>
                  ))}
                </select>
                <select value={aptFilterStatus} onChange={(e) => setAptFilterStatus(e.target.value)} className="input-field w-auto">
                  <option value="">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
                <button onClick={loadAll} className="btn-primary text-xs">Apply Filters</button>
              </div>

              {appointments.length === 0 ? (
                <div className="card-surface p-10 text-center text-sm text-slate-500">No appointments matched.</div>
              ) : (
                appointments.map((a) => (
                  <div key={a.id} className="card-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono font-bold text-brand-700">{a.appointment_uid} • {a.status}</p>
                      <p className="font-semibold text-slate-900">
                        {a.patient_name} → {a.doctor_name} ({a.doctor_specialization})
                      </p>
                      <p className="text-xs text-slate-600">
                        {a.appointment_date} at {a.slot_start.slice(0, 5)}
                        {a.queue_info ? ` • Token ${a.queue_info.token_code} (${a.queue_info.queue_status})` : ''}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {a.status === 'Pending' && (
                        <button
                          onClick={async () => {
                            await appointmentsApi.updateStatus(a.id, { status: 'Confirmed' })
                            showSuccess('Confirmed appointment.')
                            loadAll()
                          }}
                          className="btn-teal py-1.5 px-3 text-xs"
                        >
                          Confirm
                        </button>
                      )}
                      {a.status === 'Confirmed' && (
                        <button
                          onClick={async () => {
                            await appointmentsApi.updateStatus(a.id, { status: 'Completed' })
                            showSuccess('Completed appointment.')
                            loadAll()
                          }}
                          className="btn-primary py-1.5 px-3 text-xs"
                        >
                          Complete
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'hospital' && (
            <div className="card-surface p-6 max-w-2xl">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">Hospital Profile</h2>
                <label className="btn-outline text-xs cursor-pointer">
                  <Upload className="h-3.5 w-3.5" /> Upload Logo
                  <input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={handleLogoUpload} className="hidden" />
                </label>
              </div>
              <form onSubmit={handleSaveHospital} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input required value={hospForm.name} onChange={(e) => setHospForm({ ...hospForm, name: e.target.value })} className="input-field" placeholder="Hospital Name" />
                  <input required value={hospForm.contact_number} onChange={(e) => setHospForm({ ...hospForm, contact_number: e.target.value })} className="input-field" placeholder="Contact Number" />
                  <input required type="email" value={hospForm.email} onChange={(e) => setHospForm({ ...hospForm, email: e.target.value })} className="input-field" placeholder="Email" />
                  <input value={hospForm.operating_hours} onChange={(e) => setHospForm({ ...hospForm, operating_hours: e.target.value })} className="input-field" placeholder="Operating Hours" />
                  <input required value={hospForm.city} onChange={(e) => setHospForm({ ...hospForm, city: e.target.value })} className="input-field" placeholder="City" />
                  <input value={hospForm.state} onChange={(e) => setHospForm({ ...hospForm, state: e.target.value })} className="input-field" placeholder="State" />
                </div>
                <input required value={hospForm.address} onChange={(e) => setHospForm({ ...hospForm, address: e.target.value })} className="input-field" placeholder="Address" />
                <textarea rows={3} value={hospForm.description} onChange={(e) => setHospForm({ ...hospForm, description: e.target.value })} className="input-field" placeholder="Description" />
                <button type="submit" className="btn-primary">Save Hospital Details</button>
              </form>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Deactivate Doctor?"
        message={`Deactivating ${deactivateTarget?.full_name} will disable their login and hide them from patient search.`}
        confirmLabel="Deactivate Doctor"
        onConfirm={async () => {
          await hospitalAdminApi.deactivateDoctor(deactivateTarget.id)
          showSuccess('Doctor deactivated.')
          setDeactivateTarget(null)
          loadAll()
        }}
        onCancel={() => setDeactivateTarget(null)}
      />
    </DashboardLayout>
  )
}
