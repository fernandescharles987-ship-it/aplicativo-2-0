import { useEffect, useRef, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { fetchProfile, initialProfile, type ProfileData } from './lib/profile'
import LoginPage from './pages/Login'
import BlankPage from './pages/Blank'
import ProfileSetupPage from './pages/ProfileSetup'
import ResetPasswordPage from './pages/ResetPassword'
import { SplashScreen, waitMinimum } from './components/Loading'

type ProfileState =
  | { status: 'loading' }
  | { status: 'needed'; initial: ProfileData }
  | { status: 'complete'; profile: ProfileData }

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [recovery, setRecovery] = useState(() => window.location.hash.includes('type=recovery'))
  const [profile, setProfile] = useState<ProfileState>({ status: 'loading' })
  const profileUserRef = useRef<string | null>(null)

  useEffect(() => {
    let active = true

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        setSession(data.session)
        setAuthLoading(false)
      })
      .catch(() => {
        if (!active) return
        setSession(null)
        setAuthLoading(false)
      })

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') {
        setRecovery(false)
        profileUserRef.current = null
        setProfile({ status: 'loading' })
      }
      setSession(nextSession)
      setAuthLoading(false)
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const user: User | null = session?.user ?? null

  // Ao entrar (ou ao abrir já com sessão), verifica se o perfil já está
  // completo. Enquanto verifica, ecrã de espera — nunca página branca vazia.
  useEffect(() => {
    if (!user) return
    if (profileUserRef.current === user.id) return
    profileUserRef.current = user.id
    let active = true
    setProfile({ status: 'loading' })
    const startedAt = Date.now()
    fetchProfile(user)
      .then(async ({ profile: existing }) => {
        // «A preparar a tua conta…» fica visível um mínimo, mesmo que
        // a verificação do perfil responda de imediato.
        await waitMinimum(startedAt)
        if (!active) return
        if (existing?.perfil_completo) setProfile({ status: 'complete', profile: existing })
        else setProfile({ status: 'needed', initial: initialProfile(user, existing) })
      })
      .catch(async () => {
        await waitMinimum(startedAt)
        if (!active) return
        setProfile({ status: 'needed', initial: initialProfile(user, null) })
      })
    return () => {
      active = false
    }
  }, [user])

  if (authLoading) return <SplashScreen />
  if (!user) return <LoginPage />
  if (recovery) return <ResetPasswordPage onDone={() => setRecovery(false)} />
  if (profile.status === 'loading') return <SplashScreen text="A preparar a tua conta…" />
  if (profile.status === 'needed') {
    return (
      <ProfileSetupPage
        user={user}
        initial={profile.initial}
        onDone={(saved) => setProfile({ status: 'complete', profile: saved })}
      />
    )
  }
  return (
    <BlankPage
      user={user}
      profile={profile.profile}
      onProfileChange={(saved) => setProfile({ status: 'complete', profile: saved })}
    />
  )
}
