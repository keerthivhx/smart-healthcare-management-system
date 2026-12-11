import { useEffect, useState } from 'react'
import {
  Activity,
  Ban,
  BedDouble,
  Building2,
  CheckCircle2,
  LayoutDashboard,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import DashboardLayout from '../layouts/DashboardLayout'
import ConfirmDialog from '../components/ConfirmDialog'
import { useToast } from '../context/ToastContext'
import { extractErrorMessage, superAdminApi } from '../services/api'

const VERIF_BADGES = {
  Approved: 'bg-mint-50 text-mint-800 border-mint-200',
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  Suspended: 'bg-slate-200 text-slate-800 border-slate-300',
}

export default function SuperAdminDashboard() {
  const { showSuccess, showError } = useToast()
  const [tab, setTab] = useState('overview')
  const [analytics, setAnalytics] = useState(null)
  const [hospitals, setHospitals] = useState([])
  const [users, setUsers] = useState([])
  const [bedReports, setBedReports] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [loading, setLoading] = useState(true)

  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [suspendTarget, setSuspendTarget] = useState(null)
  const [toggleUserTarget, setToggleUserTarget] = useState(null)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [aRes, hRes, uRes, bRes, lRes] = await Promise.all([
        superAdminApi.analytics(),
        superAdminApi.listHospitals(),
        superAdminApi.listUsers(),
        superAdminApi.bedReports(),
        superAdminApi.auditLogs(),
      ])
      setAnalytics(aRes.data)
      setHospitals(hRes.data || [])
      setUsers(uRes.data || [])
      setBedReports(bRes.data || [])
      setAuditLogs(lRes.data || [])
    } catch (err) {
      showError(extractErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleVerify = async (hospitalId, statusVal, reason = null) => {
    try {
      await superAdminApi.verifyHospital(hospitalId, {
        status: statusVal,
        rejection_reason: reason,
      })
      showSuccess(`Hospital updated to ${statusVal}.`)
      setRejectTarget(null)
      setRejectReason('')
      setSuspendTarget(null)
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const handleToggleUser = async () => {
    if (!toggleUserTarget) return
    try {
      const res = await superAdminApi.toggleUserActive(toggleUserTarget.id)
      showSuccess(`User ${res.data.is_active ? 'activated' : 'deactivated'}.`)
      setToggleUserTarget(null)
      loadAll()
    } catch (err) {
      showError(extractErrorMessage(err))
    }
  }

  const totals = analytics?.totals || {}
  const navItems = [
    { key: 'overview', label: 'Platform Analytics', icon: LayoutDashboard },
    {
      key: 'verifications',
      label: 'Hospital Verification',
      icon: ShieldCheck,
      badge: totals.pending_verifications || 0,
    },
    { key: 'users', label: 'User Accounts', icon: Users, badge: users.length },
    { key: 'beds', label: 'Reported Beds', icon: BedDouble },
    { key: 'audit', label: 'Platform Activity', icon: Activity },
  ]

  return (
    <DashboardLayout navItems={navItems} activeTab={tab} onTabChange={setTab}>
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading platform administration...</div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="card-surface p-5">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Total Users</p>
                  <p className="mt-1 text-3xl font-bold text-slate-900">{totals.users}</p>
                </div>
                <div className="card-surface p-5">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Hospitals</p>
                  <p className="mt-1 text-3xl font-bold text-brand-600">{totals.hospitals}</p>
                </div>
                <div className="card-surface p-5">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Doctors</p>
                  <p className="mt-1 text-3xl font-bold text-teal-700">{totals.doctors}</p>
                </div>
                <div className="card-surface p-5">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Appointments</p>
                  <p className="mt-1 text-3xl font-bold text-mint-600">{totals.appointments}</p>
                </div>
                <div className="card-surface p-5 col-span-2 lg:col-span-1">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Pending Reviews</p>
                  <p className="mt-1 text-3xl font-bold text-amber-600">{totals.pending_verifications}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="card-surface p-5">
                  <h2 className="font-bold text-slate-900 mb-3">Hospitals by Verification Status</h2>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics?.hospitals_by_status || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="status" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="card-surface p-5">
                  <h2 className="font-bold text-slate-900 mb-3">Appointments by Status</h2>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics?.appointments_by_status || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="status" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#0d9488" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'verifications' && (
            <div className="space-y-4">
              {hospitals.map((h) => (
                <div key={h.id} className="card-surface p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <Building2 className="h-4 w-4 text-brand-600" />
                      <h3 className="text-lg font-bold text-slate-900">{h.name}</h3>
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${VERIF_BADGES[h.verification_status]}`}>
                        {h.verification_status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {h.address}, {h.city} • Reg No: <strong>{h.registration_number}</strong> • Email: {h.email}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Doctors: {h.doctors_count} • Departments: {h.departments_count} • Reported Beds: {h.available_reported_beds}/{h.total_reported_beds}
                    </p>
                    {h.rejection_reason && (
                      <p className="mt-1.5 text-xs text-rose-700 font-medium">Reason: {h.rejection_reason}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {h.verification_status !== 'Approved' && (
                      <button
                        onClick={() => handleVerify(h.id, 'Approved')}
                        className="btn-teal py-2 px-3 text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                    )}
                    {h.verification_status === 'Pending' && (
                      <button
                        onClick={() => setRejectTarget(h)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        Reject
                      </button>
                    )}
                    {h.verification_status === 'Approved' && (
                      <button
                        onClick={() => setSuspendTarget(h)}
                        className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        <Ban className="h-3.5 w-3.5 inline mr-1" /> Suspend
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'users' && (
            <div className="card-surface overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{u.full_name}</td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-brand-50 px-2 py-0.5 font-medium text-brand-700">{u.role}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={u.is_active ? 'text-mint-700 font-semibold' : 'text-rose-600 font-semibold'}>
                          {u.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {u.role !== 'super_admin' && (
                          <button
                            onClick={() => setToggleUserTarget(u)}
                            className="btn-outline py-1 px-2.5 text-xs"
                          >
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'beds' && (
            <div className="card-surface overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Hospital</th>
                    <th className="px-4 py-3">City</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Available / Total</th>
                    <th className="px-4 py-3">Last Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bedReports.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{b.hospital_name}</td>
                      <td className="px-4 py-3 text-slate-600">{b.city}</td>
                      <td className="px-4 py-3">{b.bed_category}</td>
                      <td className="px-4 py-3 font-bold text-teal-700">
                        {b.available_beds} / {b.total_beds} ({b.occupied_beds} occ.)
                      </td>
                      <td className="px-4 py-3 text-slate-500">{new Date(b.updated_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'audit' && (
            <div className="card-surface divide-y divide-slate-100">
              {auditLogs.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">No platform activity logged yet.</p>
              ) : (
                auditLogs.map((l) => (
                  <div key={l.id} className="px-4 py-3 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-brand-700">{l.action}</span>
                      <span className="ml-2 text-slate-600">
                        {l.entity_type} #{l.entity_id ?? '-'} {l.details ? `— ${l.details}` : ''}
                      </span>
                    </div>
                    <span className="text-slate-400">{new Date(l.created_at).toLocaleString()}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-bold text-slate-900">Reject {rejectTarget.name}</h3>
              <button onClick={() => setRejectTarget(null)}><X className="h-5 w-5" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleVerify(rejectTarget.id, 'Rejected', rejectReason)
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Rejection Reason *</label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="input-field"
                  placeholder="Provide a clear reason for the hospital administrator..."
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRejectTarget(null)} className="btn-outline">Cancel</button>
                <button type="submit" className="rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">
                  Reject Application
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(suspendTarget)}
        title="Suspend Hospital?"
        message={`Suspending ${suspendTarget?.name} will remove it from public patient searches until reactivated.`}
        confirmLabel="Suspend Hospital"
        onConfirm={() => handleVerify(suspendTarget.id, 'Suspended', 'Suspended by Super Administrator')}
        onCancel={() => setSuspendTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(toggleUserTarget)}
        title={`${toggleUserTarget?.is_active ? 'Deactivate' : 'Activate'} User?`}
        message={`Are you sure you want to ${toggleUserTarget?.is_active ? 'deactivate' : 'activate'} ${toggleUserTarget?.email}?`}
        confirmLabel="Confirm"
        onConfirm={handleToggleUser}
        onCancel={() => setToggleUserTarget(null)}
      />
    </DashboardLayout>
  )
}
