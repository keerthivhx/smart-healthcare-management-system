import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BedDouble, Building2, Clock, Info, Mail, MapPin, Phone, Search, X } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { publicApi, extractErrorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'

export default function PublicHospitalsPage() {
  const [searchParams] = useSearchParams()
  const { showError } = useToast()
  const [hospitals, setHospitals] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [city, setCity] = useState('')
  const [department, setDepartment] = useState('')
  const [selected, setSelected] = useState(null)

  const fetchHospitals = async () => {
    setLoading(true)
    try {
      const res = await publicApi.listHospitals({
        q: q || undefined,
        city: city || undefined,
        department: department || undefined,
      })
      const list = res.data || []
      setHospitals(list)
      const hl = searchParams.get('highlight')
      if (hl) {
        const match = list.find((h) => String(h.id) === hl)
        if (match) setSelected(match)
      }
    } catch (err) {
      showError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchHospitals()
  }, [])

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 mx-auto max-w-7xl w-full px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Verified Hospitals Directory</h1>
            <p className="mt-1 text-sm text-slate-600">
              Showing only Super-Admin-approved hospitals. Bed availability reflects hospital-reported updates.
            </p>
          </div>
          <Link to="/doctors" className="btn-teal">Find Doctors</Link>
        </div>

        {/* Search Filters */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            fetchHospitals()
          }}
          className="mt-6 card-surface p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
        >
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Hospital name..."
            className="input-field"
          />
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City or location..."
            className="input-field"
          />
          <input
            type="text"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            placeholder="Department / specialty..."
            className="input-field"
          />
          <button type="submit" className="btn-primary">
            <Search className="h-4 w-4" /> Search Hospitals
          </button>
        </form>

        {loading ? (
          <div className="py-16 text-center text-slate-500">Searching verified hospitals...</div>
        ) : hospitals.length === 0 ? (
          <div className="mt-8 card-surface p-12 text-center">
            <Building2 className="h-10 w-10 text-slate-300 mx-auto" />
            <h3 className="mt-3 font-semibold text-slate-800">No matching verified hospitals found</h3>
            <p className="mt-1 text-sm text-slate-500">Try clearing your city or department filters.</p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {hospitals.map((h) => {
              const totalBeds = h.beds?.reduce((s, b) => s + b.total_beds, 0) || 0
              const availBeds = h.beds?.reduce((s, b) => s + b.available_beds, 0) || 0
              return (
                <div key={h.id} className="card-surface p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-bold text-slate-900">{h.name}</h2>
                      <span className="rounded-full bg-mint-50 border border-mint-200 px-2.5 py-0.5 text-[11px] font-semibold text-mint-700">
                        Approved
                      </span>
                    </div>
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-600">
                      <MapPin className="h-4 w-4 text-teal-600 shrink-0" />
                      {h.address}, {h.city} {h.state ? `, ${h.state}` : ''}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      <Phone className="h-3.5 w-3.5 text-brand-600" /> {h.contact_number}
                    </p>
                    {h.operating_hours && (
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                        <Clock className="h-3.5 w-3.5 text-teal-600" /> {h.operating_hours}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {h.departments?.map((d) => (
                        <span key={d.id} className="rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
                          {d.name}
                        </span>
                      ))}
                    </div>

                    <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-3">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                        <span className="flex items-center gap-1.5">
                          <BedDouble className="h-4 w-4 text-teal-600" /> Reported Bed Availability
                        </span>
                        <span className="text-teal-700">
                          {totalBeds > 0 ? `${availBeds} / ${totalBeds} free` : 'N/A'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex gap-2">
                    <button onClick={() => setSelected(h)} className="btn-outline flex-1 text-xs">
                      View Details & Beds
                    </button>
                    <Link to={`/doctors?hospital_id=${h.id}`} className="btn-primary flex-1 text-xs">
                      View Doctors
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Detail Modal */}
        {selected && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">{selected.name}</h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {selected.address}, {selected.city} {selected.state || ''}
                  </p>
                </div>
                <button onClick={() => setSelected(null)} className="rounded-lg p-1.5 hover:bg-slate-100">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <p className="mt-4 text-sm text-slate-700">{selected.description}</p>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl">
                <p className="flex items-center gap-1.5"><Phone className="h-4 w-4 text-brand-600" /> {selected.contact_number}</p>
                <p className="flex items-center gap-1.5"><Mail className="h-4 w-4 text-teal-600" /> {selected.email}</p>
                <p className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-teal-600" /> {selected.operating_hours || 'Hours not specified'}</p>
                <p>Reg. No: <strong>{selected.registration_number}</strong></p>
              </div>

              <h3 className="mt-6 text-sm font-bold text-slate-900">Departments</h3>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {selected.departments?.length ? (
                  selected.departments.map((d) => (
                    <div key={d.id} className="rounded-lg border border-slate-200 p-2.5 text-xs">
                      <p className="font-semibold text-slate-800">{d.name}</p>
                      {d.floor_or_wing && <p className="text-slate-500">{d.floor_or_wing}</p>}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">No departments listed.</p>
                )}
              </div>

              <h3 className="mt-6 text-sm font-bold text-slate-900">Reported Bed Availability</h3>
              <div className="mt-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 flex items-start gap-2 text-xs text-amber-900">
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <span>Bed counts depend on manual hospital administrator updates and are not a guarantee of emergency admission.</span>
              </div>

              <div className="mt-3 space-y-2">
                {selected.beds?.length ? (
                  selected.beds.map((b) => (
                    <div key={b.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-800">{b.bed_category}</p>
                        <p className="text-slate-400">Last updated: {new Date(b.updated_at).toLocaleString()}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-teal-700">{b.available_beds} Available</p>
                        <p className="text-slate-500">
                          {b.occupied_beds} Occupied / {b.total_beds} Total
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">No bed availability data reported yet.</p>
                )}
              </div>

              <div className="mt-6 flex justify-end gap-3">
                <button onClick={() => setSelected(null)} className="btn-outline">Close</button>
                <Link to={`/doctors?hospital_id=${selected.id}`} className="btn-primary">
                  Book Doctor at This Hospital
                </Link>
              </div>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  )
}
