import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1'

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('sh_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('sh_token')
      localStorage.removeItem('sh_user')
    }
    return Promise.reject(error)
  }
)

export function extractErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  const detail = err?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => `${d.loc?.slice(-1)[0] || 'Field'}: ${d.msg}`).join(', ')
  }
  return err?.message || fallback
}

export const authApi = {
  registerPatient: (data) => api.post('/auth/register/patient', data),
  registerHospital: (data) => api.post('/auth/register/hospital', data),
  login: (data) => api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
  forgotPassword: (data) => api.post('/auth/forgot-password', data),
  resetPassword: (data) => api.post('/auth/reset-password', data),
  getPatientProfile: () => api.get('/auth/patient/profile'),
  updatePatientProfile: (data) => api.put('/auth/patient/profile', data),
  uploadPatientAvatar: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api.post('/auth/patient/profile/avatar', fd)
  },
}

export const publicApi = {
  listHospitals: (params) => api.get('/hospitals', { params }),
  getHospital: (id) => api.get(`/hospitals/${id}`),
  listDoctors: (params) => api.get('/doctors', { params }),
  getDoctor: (id) => api.get(`/doctors/${id}`),
  getDoctorSlots: (id, targetDate) => api.get(`/doctors/${id}/slots`, { params: { target_date: targetDate } }),
}

export const appointmentsApi = {
  book: (data) => api.post('/appointments', data),
  myAppointments: (params) => api.get('/appointments/my', { params }),
  cancel: (id, reason) => api.post(`/appointments/${id}/cancel`, null, { params: { reason } }),
  reschedule: (id, data) => api.post(`/appointments/${id}/reschedule`, data),
  updateStatus: (id, data) => api.patch(`/appointments/${id}/status`, data),
  updateQueue: (id, queue_status) => api.patch(`/appointments/${id}/queue`, { queue_status }),
}

export const doctorApi = {
  dashboard: () => api.get('/doctor/dashboard'),
  getProfile: () => api.get('/doctor/profile'),
  updateProfile: (data) => api.put('/doctor/profile', data),
  toggleAvailability: (data) => api.post('/doctor/availability/toggle', data),
  listSchedules: () => api.get('/doctor/schedules'),
  addSchedule: (data) => api.post('/doctor/schedules', data),
  deleteSchedule: (id) => api.delete(`/doctor/schedules/${id}`),
  listLeaves: () => api.get('/doctor/leaves'),
  addLeave: (data) => api.post('/doctor/leaves', data),
  cancelLeave: (id) => api.delete(`/doctor/leaves/${id}`),
}

export const hospitalAdminApi = {
  getHospital: () => api.get('/hospital-admin/hospital'),
  updateHospital: (data) => api.put('/hospital-admin/hospital', data),
  uploadLogo: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api.post('/hospital-admin/hospital/logo', fd)
  },
  listDepartments: () => api.get('/hospital-admin/departments'),
  addDepartment: (data) => api.post('/hospital-admin/departments', data),
  updateDepartment: (id, data) => api.put(`/hospital-admin/departments/${id}`, data),
  deleteDepartment: (id) => api.delete(`/hospital-admin/departments/${id}`),
  listBeds: () => api.get('/hospital-admin/beds'),
  upsertBed: (data) => api.put('/hospital-admin/beds', data),
  listDoctors: () => api.get('/hospital-admin/doctors'),
  addDoctor: (data) => api.post('/hospital-admin/doctors', data),
  updateDoctor: (id, data) => api.put(`/hospital-admin/doctors/${id}`, data),
  deactivateDoctor: (id) => api.delete(`/hospital-admin/doctors/${id}`),
  addDoctorSchedule: (doctorId, data) => api.post(`/hospital-admin/doctors/${doctorId}/schedules`, data),
  deleteDoctorSchedule: (doctorId, schedId) =>
    api.delete(`/hospital-admin/doctors/${doctorId}/schedules/${schedId}`),
  listAppointments: (params) => api.get('/hospital-admin/appointments', { params }),
}

export const superAdminApi = {
  analytics: () => api.get('/super-admin/analytics'),
  listHospitals: (statusFilter) =>
    api.get('/super-admin/hospitals', { params: statusFilter ? { status_filter: statusFilter } : {} }),
  verifyHospital: (id, data) => api.post(`/super-admin/hospitals/${id}/verify`, data),
  listUsers: (role) => api.get('/super-admin/users', { params: role ? { role } : {} }),
  toggleUserActive: (id) => api.patch(`/super-admin/users/${id}/toggle-active`),
  bedReports: () => api.get('/super-admin/bed-reports'),
  auditLogs: () => api.get('/super-admin/audit-logs'),
}

export const patientToolsApi = {
  notifications: () => api.get('/notifications'),
  markRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.post('/notifications/read-all'),
  uploadPrescription: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api.post('/prescriptions/upload', fd)
  },
  listPrescriptions: () => api.get('/prescriptions'),
  confirmPrescription: (id, data) => api.post(`/prescriptions/${id}/confirm`, data),
  listReminders: () => api.get('/reminders'),
  createReminder: (data) => api.post('/reminders', data),
  updateReminder: (id, data) => api.patch(`/reminders/${id}`, data),
  markReminderTaken: (id) => api.post(`/reminders/${id}/mark-taken`),
  deleteReminder: (id) => api.delete(`/reminders/${id}`),
}

export const chatbotApi = {
  sendMessage: (message, session_id) => api.post('/chatbot/message', { message, session_id }),
  history: (sessionId) => api.get(`/chatbot/history/${sessionId}`),
}

export default api
