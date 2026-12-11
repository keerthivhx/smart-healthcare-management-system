import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { HeartPulse, Menu, X, LayoutDashboard } from 'lucide-react'
import { getDashboardPath, useAuth } from '../context/AuthContext'

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { user, logout } = useAuth()
  const location = useLocation()

  const isHome = location.pathname === '/'

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-teal-600 text-white shadow-sm">
            <HeartPulse className="h-5 w-5" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-slate-900">Smart Healthcare</span>
            <span className="hidden sm:block text-[11px] font-medium text-teal-700">
              Multi-Hospital Care Network
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <Link to="/" className="hover:text-brand-600 transition">Home</Link>
          <a href={isHome ? '#about' : '/#about'} className="hover:text-brand-600 transition">About</a>
          <a href={isHome ? '#services' : '/#services'} className="hover:text-brand-600 transition">Services</a>
          <Link to="/hospitals" className="hover:text-brand-600 transition">Hospitals</Link>
          <Link to="/doctors" className="hover:text-brand-600 transition">Doctors</Link>
          <a href={isHome ? '#contact' : '/#contact'} className="hover:text-brand-600 transition">Contact</a>
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <>
              <Link to={getDashboardPath(user.role)} className="btn-teal">
                <LayoutDashboard className="h-4 w-4" />
                Dashboard
              </Link>
              <button onClick={logout} className="btn-outline">
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-outline">Login</Link>
              <Link to="/register" className="btn-primary">Register</Link>
            </>
          )}
        </div>

        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="md:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Toggle Menu"
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
          <div className="flex flex-col gap-2 text-sm font-medium text-slate-700">
            <Link to="/" onClick={() => setMobileOpen(false)} className="py-1.5">Home</Link>
            <a href="/#about" onClick={() => setMobileOpen(false)} className="py-1.5">About</a>
            <a href="/#services" onClick={() => setMobileOpen(false)} className="py-1.5">Services</a>
            <Link to="/hospitals" onClick={() => setMobileOpen(false)} className="py-1.5">Hospitals</Link>
            <Link to="/doctors" onClick={() => setMobileOpen(false)} className="py-1.5">Doctors</Link>
            <a href="/#contact" onClick={() => setMobileOpen(false)} className="py-1.5">Contact</a>
          </div>
          <div className="pt-2 border-t border-slate-100 flex gap-2">
            {user ? (
              <>
                <Link to={getDashboardPath(user.role)} onClick={() => setMobileOpen(false)} className="btn-teal flex-1">
                  Dashboard
                </Link>
                <button onClick={() => { logout(); setMobileOpen(false) }} className="btn-outline flex-1">
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/login" onClick={() => setMobileOpen(false)} className="btn-outline flex-1">Login</Link>
                <Link to="/register" onClick={() => setMobileOpen(false)} className="btn-primary flex-1">Register</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
