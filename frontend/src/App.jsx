import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import ProtectedRoute from './components/ProtectedRoute'
import ChatbotWidget from './components/ChatbotWidget'

import LandingPage from './pages/LandingPage'
import PublicHospitalsPage from './pages/PublicHospitalsPage'
import PublicDoctorsPage from './pages/PublicDoctorsPage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'

import PatientDashboard from './dashboards/PatientDashboard'
import DoctorDashboard from './dashboards/DoctorDashboard'
import HospitalAdminDashboard from './dashboards/HospitalAdminDashboard'
import SuperAdminDashboard from './dashboards/SuperAdminDashboard'

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/hospitals" element={<PublicHospitalsPage />} />
            <Route path="/doctors" element={<PublicDoctorsPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />

            <Route
              path="/dashboard/patient"
              element={
                <ProtectedRoute allowedRoles={['patient']}>
                  <PatientDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/doctor"
              element={
                <ProtectedRoute allowedRoles={['doctor']}>
                  <DoctorDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/hospital"
              element={
                <ProtectedRoute allowedRoles={['hospital_admin']}>
                  <HospitalAdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/super-admin"
              element={
                <ProtectedRoute allowedRoles={['super_admin']}>
                  <SuperAdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <ChatbotWidget />
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}
