import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  BedDouble,
  BellRing,
  Bot,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { publicApi } from '../services/api'

export default function LandingPage() {
  const [hospitals, setHospitals] = useState([])
  const [loadingHosp, setLoadingHosp] = useState(true)

  useEffect(() => {
    publicApi
      .listHospitals()
      .then((res) => setHospitals((res.data || []).slice(0, 6)))
      .catch(() => setHospitals([]))
      .finally(() => setLoadingHosp(false))
  }, [])

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-50 via-white to-teal-50 border-b border-slate-200">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3.5 py-1 text-xs font-semibold text-teal-800">
              <ShieldCheck className="h-4 w-4 text-teal-600" />
              Verified Multi-Hospital Coordination Platform
            </span>
            <h1 className="mt-5 text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-tight">
              Healthcare Access Made Simple
            </h1>
            <p className="mt-4 text-lg text-slate-600 leading-relaxed max-w-xl">
              Find verified hospitals, discover available doctors, book appointments and manage your
              healthcare journey through one platform.
            </p>

            <div className="mt-8 flex flex-wrap gap-3.5">
              <Link to="/doctors" className="btn-primary px-6 py-3 text-base shadow-sm">
                <Stethoscope className="h-5 w-5" />
                Find a Doctor
              </Link>
              <Link to="/hospitals" className="btn-teal px-6 py-3 text-base shadow-sm">
                <Building2 className="h-5 w-5" />
                Explore Hospitals
              </Link>
              <Link to="/register" className="btn-outline px-6 py-3 text-base">
                Register Now
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-6 text-xs font-medium text-slate-500">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-mint-600" /> Verified Hospitals Only
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-mint-600" /> Double-Booking Prevention
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-mint-600" /> Queue Token & Wait Estimates
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="card-surface p-5 border-t-4 border-t-brand-600">
              <CalendarCheck className="h-8 w-8 text-brand-600" />
              <h3 className="mt-3 font-semibold text-slate-900">Schedule-Aware Booking</h3>
              <p className="mt-1 text-xs text-slate-600">
                Real-time doctor working hours, planned leave blocking, and instant conflict checks.
              </p>
            </div>
            <div className="card-surface p-5 border-t-4 border-t-teal-600 mt-4">
              <BedDouble className="h-8 w-8 text-teal-600" />
              <h3 className="mt-3 font-semibold text-slate-900">Hospital Bed Updates</h3>
              <p className="mt-1 text-xs text-slate-600">
                Category-wise bed counts maintained by hospital admins with clear last-updated timestamps.
              </p>
            </div>
            <div className="card-surface p-5 border-t-4 border-t-mint-600">
              <FileText className="h-8 w-8 text-mint-600" />
              <h3 className="mt-3 font-semibold text-slate-900">OCR & Med Reminders</h3>
              <p className="mt-1 text-xs text-slate-600">
                Upload prescriptions for OCR text extraction and confirm dosages before setting reminders.
              </p>
            </div>
            <div className="card-surface p-5 border-t-4 border-t-brand-500 mt-4">
              <Bot className="h-8 w-8 text-brand-600" />
              <h3 className="mt-3 font-semibold text-slate-900">AI Care Navigator</h3>
              <p className="mt-1 text-xs text-slate-600">
                Gemini-powered assistant grounded strictly in approved hospital and doctor database records.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* About & How It Works */}
      <section id="about" className="py-16 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-3xl font-bold text-slate-900">How Smart Healthcare Works</h2>
            <p className="mt-3 text-slate-600">
              Connecting patients, doctors, hospital administrators, and platform verification in four
              transparent steps.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                step: '01',
                title: 'Hospital Verification',
                desc: 'Hospitals register with registration details and become searchable only after Super Admin approval.',
                icon: ShieldCheck,
              },
              {
                step: '02',
                title: 'Search & Compare',
                desc: 'Patients search verified hospitals by city or department, and filter doctors by specialization.',
                icon: Search,
              },
              {
                step: '03',
                title: 'Book & Get Token',
                desc: 'Select an open time slot with automatic leave & double-booking checks, and receive a queue token.',
                icon: Clock,
              },
              {
                step: '04',
                title: 'Track & Remind',
                desc: 'Monitor approximate queue wait, receive schedule-change alerts, and manage prescription reminders.',
                icon: BellRing,
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.step} className="card-surface p-6 relative">
                  <span className="text-xs font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-full">
                    Step {item.step}
                  </span>
                  <Icon className="mt-4 h-7 w-7 text-brand-600" />
                  <h3 className="mt-3 text-lg font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Approved Hospitals Public Directory Preview */}
      <section className="py-16 bg-slate-50 border-y border-slate-200">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl font-bold text-slate-900">Verified Participating Hospitals</h2>
              <p className="mt-2 text-slate-600">
                Only Super-Admin-approved hospitals appear in public listings.
              </p>
            </div>
            <Link to="/hospitals" className="btn-outline">
              View All Hospitals
            </Link>
          </div>

          {loadingHosp ? (
            <div className="mt-8 text-center py-12 text-slate-500">Loading verified hospitals...</div>
          ) : hospitals.length === 0 ? (
            <div className="mt-8 card-surface p-10 text-center text-slate-500">
              No verified hospitals are currently listed. Hospital administrators can register to apply for verification.
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {hospitals.map((h) => {
                const totalBeds = h.beds?.reduce((sum, b) => sum + b.total_beds, 0) || 0
                const availBeds = h.beds?.reduce((sum, b) => sum + b.available_beds, 0) || 0
                return (
                  <div key={h.id} className="card-surface p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-lg font-bold text-slate-900">{h.name}</h3>
                        <span className="shrink-0 rounded-full bg-mint-50 border border-mint-200 px-2.5 py-0.5 text-[11px] font-semibold text-mint-700">
                          Verified
                        </span>
                      </div>
                      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-slate-500">
                        <MapPin className="h-4 w-4 text-teal-600 shrink-0" />
                        {h.address}, {h.city}
                      </p>
                      <p className="mt-2 text-xs text-slate-600 line-clamp-2">{h.description}</p>

                      {h.departments?.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {h.departments.slice(0, 3).map((d) => (
                            <span
                              key={d.id}
                              className="rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700"
                            >
                              {d.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="text-slate-600">
                        Reported Beds:{' '}
                        <strong className="text-teal-700">
                          {totalBeds > 0 ? `${availBeds} / ${totalBeds} avail.` : 'Not reported'}
                        </strong>
                      </span>
                      <Link to={`/hospitals?highlight=${h.id}`} className="font-semibold text-brand-600 hover:underline">
                        Details →
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* Our Services & Healthcare Features */}
      <section id="services" className="py-16 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-3xl font-bold text-slate-900">Our Services & Role Portals</h2>
            <p className="mt-3 text-slate-600">
              Dedicated dashboards and permissions tailored for every stakeholder in the care ecosystem.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                title: 'Patient Portal',
                items: ['Hospital & doctor search', 'Slot booking & reschedule', 'Live queue token & wait estimate', 'OCR prescription reminders'],
                color: 'border-t-brand-600',
              },
              {
                title: 'Doctor Portal',
                items: ['Weekly schedule & slot duration', 'Planned leave & emergency toggle', 'Appointment confirmation & completion', 'Patient queue management'],
                color: 'border-t-teal-600',
              },
              {
                title: 'Hospital Admin',
                items: ['Department & doctor onboarding', 'Bed counts by ward category', 'Hospital appointment monitoring', 'Profile & logo updates'],
                color: 'border-t-mint-600',
              },
              {
                title: 'Super Admin',
                items: ['Hospital verification workflow', 'Approve, reject or suspend listings', 'User & role governance', 'Platform analytics & audit logs'],
                color: 'border-t-slate-700',
              },
            ].map((role) => (
              <div key={role.title} className={`card-surface p-6 border-t-4 ${role.color}`}>
                <h3 className="text-lg font-bold text-slate-900">{role.title}</h3>
                <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
                  {role.items.map((it) => (
                    <li key={it} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-teal-600 shrink-0 mt-0.5" />
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Why Choose Us */}
      <section className="py-16 bg-gradient-to-r from-brand-700 to-teal-700 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-3 gap-8 items-center">
          <div className="lg:col-span-1">
            <h2 className="text-3xl font-bold">Why Choose Smart Healthcare?</h2>
            <p className="mt-3 text-teal-100 text-sm leading-relaxed">
              Built with database-enforced conflict prevention, strict role-based security, and transparent operational timestamps.
            </p>
          </div>
          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl bg-white/10 backdrop-blur p-5 border border-white/15">
              <Activity className="h-6 w-6 text-mint-100" />
              <h4 className="mt-3 font-semibold">Zero Double Booking</h4>
              <p className="mt-1 text-xs text-teal-100">Transactional slot validation & DB constraints protect every appointment.</p>
            </div>
            <div className="rounded-xl bg-white/10 backdrop-blur p-5 border border-white/15">
              <Users className="h-6 w-6 text-mint-100" />
              <h4 className="mt-3 font-semibold">Human-Confirmed OCR</h4>
              <p className="mt-1 text-xs text-teal-100">Patients always review & confirm dosages before reminders activate.</p>
            </div>
            <div className="rounded-xl bg-white/10 backdrop-blur p-5 border border-white/15">
              <ShieldCheck className="h-6 w-6 text-mint-100" />
              <h4 className="mt-3 font-semibold">Grounded AI Guidance</h4>
              <p className="mt-1 text-xs text-teal-100">Chatbot answers exclusively from verified hospital & doctor records.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="py-16 bg-slate-50">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-bold text-slate-900">Contact & Hospital Onboarding</h2>
          <p className="mt-3 text-slate-600">
            Want to onboard your hospital or need assistance with your patient account? Reach out or register directly online.
          </p>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="card-surface p-5">
              <Phone className="h-6 w-6 text-brand-600 mx-auto" />
              <p className="mt-2 text-sm font-semibold text-slate-900">Helpline</p>
              <p className="mt-1 text-xs text-slate-600">+91-80-4000-1122</p>
            </div>
            <div className="card-surface p-5">
              <Mail className="h-6 w-6 text-teal-600 mx-auto" />
              <p className="mt-2 text-sm font-semibold text-slate-900">Support Email</p>
              <p className="mt-1 text-xs text-slate-600">support@smarthealthcare.local</p>
            </div>
            <div className="card-surface p-5">
              <Building2 className="h-6 w-6 text-mint-600 mx-auto" />
              <p className="mt-2 text-sm font-semibold text-slate-900">Partner Hospitals</p>
              <Link to="/register?type=hospital" className="mt-1 inline-block text-xs font-semibold text-brand-600 hover:underline">
                Apply for Verification →
              </Link>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  )
}
