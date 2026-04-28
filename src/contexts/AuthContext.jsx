import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import toast from 'react-hot-toast'

const AuthContext = createContext({})

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}

export const AuthProvider = ({ children }) => {
  const [user, setUser]       = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  // ─── fetch profile row from public.users ───────────────────────────────────
  const fetchProfile = useCallback(async (userId) => {
    try {
      // Step 1: fetch the user row (no join — avoids ambiguous relationship error)
      const { data: userData, error: userError } = await supabase
        .from('users')
        .select('*')
        .eq('id', userId)
        .maybeSingle()

      if (userError) {
        console.error('fetchProfile error:', userError.message)
        setProfile(null)
        return
      }

      if (!userData) {
        setProfile(null)
        return
      }

      // Step 2: if user has a department, fetch it separately
      let department = null
      if (userData.department_id) {
        const { data: deptData } = await supabase
          .from('departments')
          .select('id, name, short_code')
          .eq('id', userData.department_id)
          .maybeSingle()
        department = deptData ?? null
      }

      setProfile({ ...userData, department })
    } catch (err) {
      console.error('fetchProfile unexpected:', err)
      setProfile(null)
    } finally {
      setLoading(false)
    }
  }, [])

  // ─── initialise on mount ───────────────────────────────────────────────────
  useEffect(() => {
    // 1. Check existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUser(session.user)
        fetchProfile(session.user.id)
      } else {
        setLoading(false)
      }
    })

    // 2. Listen for future auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session?.user) {
          setUser(session.user)
          fetchProfile(session.user.id)
        } else {
          setUser(null)
          setProfile(null)
          setLoading(false)
        }
      }
    )

    return () => subscription.unsubscribe()
  }, [fetchProfile])

  // ─── auth actions ──────────────────────────────────────────────────────────
  const signIn = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      toast.error(error.message)
      return { data: null, error }
    }
    return { data, error: null }
  }

  const signUp = async (email, password, userData) => {
    try {
      const { data: authData, error: authError } = await supabase.auth.signUp({ email, password })
      if (authError) throw authError
      if (!authData.user) throw new Error('User creation failed')

      const { error: profileError } = await supabase.from('users').insert([{
        id: authData.user.id,
        email,
        full_name: userData.full_name,
        title_prefix: userData.title_prefix,
        role: 'teacher',
        department_id: userData.department_id,
        is_active: false,
      }])
      if (profileError) throw profileError

      await supabase.auth.signOut()
      toast.success('Registration successful! Please wait for admin approval.')
      return { data: authData, error: null }
    } catch (error) {
      toast.error(error.message || 'Failed to sign up')
      return { data: null, error }
    }
  }

  const signOut = async () => {
    await supabase.auth.signOut()
    setUser(null)
    setProfile(null)
  }

  const updateProfile = async (updates) => {
    try {
      const { error } = await supabase.from('users').update(updates).eq('id', user.id)
      if (error) throw error
      await fetchProfile(user.id)
      toast.success('Profile updated!')
      return { error: null }
    } catch (error) {
      toast.error('Failed to update profile')
      return { error }
    }
  }

  return (
    <AuthContext.Provider value={{
      user,
      profile,
      loading,
      signIn,
      signUp,
      signOut,
      updateProfile,
      isAdmin:       profile?.role === 'admin',
      isHOD:         profile?.role === 'hod',
      isCoordinator: profile?.role === 'coordinator',
      isTeacher:     profile?.role === 'teacher',
    }}>
      {children}
    </AuthContext.Provider>
  )
}
