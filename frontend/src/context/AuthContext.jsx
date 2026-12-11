import { createContext, useContext, useEffect, useState } from 'react'
import { authApi } from '../services/api'

const AuthContext = createContext(null)

export function getDashboardPath(role) {
  switch (role) {
    case 'patient':
      return '/dashboard/patient'
    case 'doctor':
      return '/dashboard/doctor'
    case 'hospital_admin':
      return '/dashboard/hospital'
    case 'super_admin':
      return '/dashboard/super-admin'
    default:
      return '/'
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('sh_user')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('sh_token')))

  useEffect(() => {
    const token = localStorage.getItem('sh_token')
    if (!token) {
      setLoading(false)
      return
    }
    authApi
      .me()
      .then((res) => {
        setUser(res.data)
        localStorage.setItem('sh_user', JSON.stringify(res.data))
      })
      .catch(() => {
        localStorage.removeItem('sh_token')
        localStorage.removeItem('sh_user')
        setUser(null)
      })
      .finally(() => setLoading(false))
  }, [])

  const saveAuth = (token, userData) => {
    localStorage.setItem('sh_token', token)
    localStorage.setItem('sh_user', JSON.stringify(userData))
    setUser(userData)
    return userData
  }

  const login = async (email, password, expectedRole) => {
    const res = await authApi.login({
      email,
      password,
      expected_role: expectedRole || null,
    })
    return saveAuth(res.data.access_token, res.data.user)
  }

  const registerPatient = async (payload) => {
    const res = await authApi.registerPatient(payload)
    return saveAuth(res.data.access_token, res.data.user)
  }

  const registerHospital = async (payload) => {
    const res = await authApi.registerHospital(payload)
    return saveAuth(res.data.access_token, res.data.user)
  }

  const logout = () => {
    localStorage.removeItem('sh_token')
    localStorage.removeItem('sh_user')
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, login, registerPatient, registerHospital, logout }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
