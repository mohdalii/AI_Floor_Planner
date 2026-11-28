import { useCallback, useEffect, useMemo, useState } from 'react'
import { tokenStore } from '../services/api'
import * as auth from '../services/auth'
import { AuthContext } from './authContext'

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(() => !tokenStore.get())

  // restore the session from a saved token
  useEffect(() => {
    if (!tokenStore.get()) {
      return undefined
    }
    let active = true
    auth
      .currentUser()
      .then((current) => active && setUser(current))
      .catch(() => tokenStore.clear())
      .finally(() => active && setReady(true))
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (email, password) => {
    const { token, user: account } = await auth.login(email, password)
    tokenStore.set(token)
    setUser(account)
    return account
  }, [])

  const register = useCallback(async (name, email, password) => {
    const { token, user: account } = await auth.register(name, email, password)
    tokenStore.set(token)
    setUser(account)
    return account
  }, [])

  const logout = useCallback(() => {
    tokenStore.clear()
    setUser(null)
  }, [])

  const value = useMemo(() => ({ user, ready, login, register, logout }), [user, ready, login, register, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
