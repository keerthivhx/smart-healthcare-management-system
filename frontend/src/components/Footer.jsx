import { HeartPulse, Mail, MapPin, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-slate-900 text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div>
          <div className="flex items-center gap-2.5 text-white">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600">
              <HeartPulse className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold">Smart Healthcare</span>
          </div>
          <p className="mt-3 text-sm text-slate-400 leading-relaxed">
            Unified multi-hospital platform connecting patients, verified hospitals, and doctors for
            transparent availability, scheduling, and queue coordination.
          </p>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white uppercase tracking-wider">Explore</h4>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/hospitals" className="hover:text-teal-400 transition">Verified Hospitals</Link></li>
            <li><Link to="/doctors" className="hover:text-teal-400 transition">Find a Doctor</Link></li>
            <li><Link to="/register" className="hover:text-teal-400 transition">Patient Registration</Link></li>
            <li><Link to="/register?type=hospital" className="hover:text-teal-400 transition">Hospital Onboarding</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white uppercase tracking-wider">Portals</h4>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/login?role=patient" className="hover:text-teal-400 transition">Patient Login</Link></li>
            <li><Link to="/login?role=doctor" className="hover:text-teal-400 transition">Doctor Login</Link></li>
            <li><Link to="/login?role=hospital_admin" className="hover:text-teal-400 transition">Hospital Admin Login</Link></li>
            <li><Link to="/login?role=super_admin" className="hover:text-teal-400 transition">Super Admin Login</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white uppercase tracking-wider">Support & Safety</h4>
          <ul className="mt-3 space-y-2 text-sm text-slate-400">
            <li className="flex items-center gap-2"><Phone className="h-4 w-4 text-teal-400" /> +91-80-4000-1122</li>
            <li className="flex items-center gap-2"><Mail className="h-4 w-4 text-teal-400" /> support@smarthealthcare.local</li>
            <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-teal-400" /> Bengaluru, India</li>
          </ul>
          <p className="mt-3 text-xs text-amber-300/90">
            Coordination tool only — in a medical emergency, contact local emergency services immediately.
          </p>
        </div>
      </div>
      <div className="border-t border-slate-800 py-4 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} Smart Healthcare Platform. Capstone Project. Bed availability depends on hospital updates.
      </div>
    </footer>
  )
}
