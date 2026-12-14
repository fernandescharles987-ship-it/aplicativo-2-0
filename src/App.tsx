import { useEffect, useRef, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { fetchProfile, initialProfile, type ProfileData } from './lib/profile'
import LoginPage from './pages/Login'
import AppShell from './pages/AppShell'
import ProfileSetupPage from './pages/ProfileSetup'
import ResetPasswordPage from './pages/ResetPassword'
import { SplashScreen, waitMinimum } from './components/Loading'
import { ToastProvider } from './components/Feedback'
import ErrorBoundary from './components/ErrorBoundary'

type ProfileState =
  | { status: 'loading' }
  | { status: 'needed'; initial: ProfileData }
  | { status: 'complete'; profile: ProfileData }

function AppInner() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [recovery, setRecovery] = useState(() => window.location.hash.includes('type=recovery'))
  const [profile, setProfile] = useState<ProfileState>({ status: 'loading' })
  const [profileAviso, setProfileAviso] = useState('')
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
      .then(async ({ profile: existing, localOnly, conflito }) => {
        if (conflito) setProfileAviso(conflito)
        else if (localOnly && existing?.perfil_completo)
          setProfileAviso(
            'Perfil guardado neste dispositivo, a aguardar confirmação do servidor. Sincroniza sozinho quando a ligação voltar.',
          )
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

  // Receber alterações do perfil feitas noutro dispositivo, sem
  // botão: de 30 em 30 segundos e ao voltar à página. O servidor é
  // a fonte oficial; pendentes locais sincronizam nesta leitura.
  const profileStatusRef = useRef(profile.status)
  profileStatusRef.current = profile.status
  useEffect(() => {
    if (!user) return
    let active = true
    let inFlight = false
    const sincronizar = () => {
      if (!active || inFlight || profileStatusRef.current !== 'complete') return
      if (document.visibilityState !== 'visible') return
      inFlight = true
      fetchProfile(user)
        .then(({ profile: existing, localOnly, conflito }) => {
          if (!active || !existing?.perfil_completo) return
          setProfile((atual) =>
            atual.status === 'complete' &&
            JSON.stringify(atual.profile) === JSON.stringify(existing)
              ? atual
              : { status: 'complete', profile: existing },
          )
          if (conflito) setProfileAviso(conflito)
          else if (!localOnly) setProfileAviso('')
        })
        .catch(() => { /* tenta no próximo ciclo */ })
        .finally(() => { inFlight = false })
    }
    const id = window.setInterval(sincronizar, 30_000)
    document.addEventListener('visibilitychange', sincronizar)
    window.addEventListener('focus', sincronizar)
    window.addEventListener('pageshow', sincronizar)
    window.addEventListener('online', sincronizar)
    return () => {
      active = false
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', sincronizar)
      window.removeEventListener('focus', sincronizar)
      window.removeEventListener('pageshow', sincronizar)
      window.removeEventListener('online', sincronizar)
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
        onDone={(saved, aviso) => {
          setProfileAviso(aviso ?? '')
          setProfile({ status: 'complete', profile: saved })
        }}
      />
    )
  }
  return (
    <AppShell
      user={user}
      profile={profile.profile}
      profileAviso={profileAviso}
      onProfileChange={(saved, aviso) => {
        setProfileAviso(aviso ?? '')
        setProfile({ status: 'complete', profile: saved })
      }}
    />
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppInner />
      </ToastProvider>
    </ErrorBoundary>
  )
}
