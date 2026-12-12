import { useEffect, useMemo, useState } from 'react'
import type { PropsWithChildren } from 'react'
import { clearAccessToken, getAccessToken, setAccessToken } from './authStorage'
import { getMyStaffProfile, loginStaff } from '../lib/api'
import type { StaffRole, StaffUser } from '../types/api'
import { AuthContext, type AuthContextValue } from './authContext'

function roleOf(profile: StaffUser | null): StaffRole {
  return profile?.role === 'SUPER' || profile?.role === 'ADMIN' ? profile.role : 'STAFF'
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [accessToken, setAccessTokenState] = useState<string>(() => getAccessToken())
  const [profile, setProfile] = useState<StaffUser | null>(null)

  // The role is not kept in the browser: it is asked for whenever the page loads or the tab is returned to,
  // so a change made by an administrator shows up without logging in again. The server checks it regardless.
  useEffect(() => {
    if (!accessToken) {
      return
    }

    let cancelled = false
    const load = () => {
      getMyStaffProfile()
        .then((result) => {
          if (!cancelled) {
            setProfile(result)
          }
        })
        .catch(() => undefined)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        load()
      }
    }

    load()
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [accessToken])

  const value = useMemo<AuthContextValue>(() => {
    const role = roleOf(accessToken ? profile : null)

    return {
      isAuthenticated: accessToken.length > 0,
      accessToken,
      profile: accessToken ? profile : null,
      role,
      canAdmin: role === 'ADMIN' || role === 'SUPER',
      isSuper: role === 'SUPER',
      login: async (staffId: string, password: string) => {
        const result = await loginStaff({ staffId, password })
        setAccessToken(result.accessToken)
        setProfile(result.staff ?? null)
        setAccessTokenState(result.accessToken)
      },
      logout: () => {
        clearAccessToken()
        setProfile(null)
        setAccessTokenState('')
      },
    }
  }, [accessToken, profile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
