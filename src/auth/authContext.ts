import { createContext } from 'react'
import type { StaffRole, StaffUser } from '../types/api'

export type AuthContextValue = {
  isAuthenticated: boolean
  accessToken: string
  /** The signed-in account. Null until it has loaded. */
  profile: StaffUser | null
  role: StaffRole
  /** Admin and Super: reload stock, clear the previous report, manage staff accounts. */
  canAdmin: boolean
  isSuper: boolean
  login: (staffId: string, password: string) => Promise<void>
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
