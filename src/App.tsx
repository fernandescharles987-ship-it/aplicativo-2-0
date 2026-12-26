import { useEffect, useRef, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { fetchProfile, initialProfile, type ProfileData } from './lib/profile'
import { fetchEvents } from './lib/calendar'
import { fetchGoals } from './lib/goals'
import { fetchAccounts } from './lib/accounts'
import { fetchBudget } from './lib/budget'
import {
  SESSION_EXPIRED_MESSAGE,
  clearActivity,
  effectiveLastActivity,
  isSessionExpired,
  readActivityRecord,
  writeActivity,
} from './lib/sessionActivity'
import LoginPage from './pages/Login'
import BlankPage from './pages/Blank'
import ProfileSetupPage from './pages/ProfileSetup'
import ResetPasswordPage from './pages/ResetPassword'
import { SplashScreen, waitMinimum } from './components/Loading'

type ProfileState =
  | { status: 'loading' }
  | { status: 'needed'; initial: ProfileData }
  | { status: 'complete'; profile: ProfileData }

/**
 * Antes de terminar a sessão por inatividade, tenta confirmar as
 * alterações pendentes deste utilizador (perfil, Calendário,
 * Objetivos e Contas sincronizam os pendentes ao ler). Com limite de tempo
 * para não prender o ecrã: o que não confirmar continua marcado
 * como pendente, chaveado por utilizador, e sincroniza na próxima
 * entrada da mesma conta — nunca aparece noutra conta.
 */
async function tentarConfirmarPendentes(user: User): Promise<void> {
  const tarefas = Promise.allSettled([fetchProfile(user), fetchEvents(user), fetchGoals(user), fetchAccounts(user), fetchBudget(user)])
  const limite = new Promise<void>((resolve) => window.setTimeout(resolve, 8_000))
  await Promise.race([tarefas, limite])
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  // A verificação inicial de inatividade tem de acabar antes de
  // mostrar qualquer dado: sessão restaurada após >10 min fora
  // termina logo, sem piscar o conteúdo.
  const [bootChecked, setBootChecked] = useState(false)
  const [expiring, setExpiring] = useState(false)
  const [sessionNotice, setSessionNotice] = useState('')
  const [recovery, setRecovery] = useState(() => window.location.hash.includes('type=recovery'))
  const [profile, setProfile] = useState<ProfileState>({ status: 'loading' })
  const [profileAviso, setProfileAviso] = useState('')
  const profileUserRef = useRef<string | null>(null)
  const expiringRef = useRef(false)
  const bootCheckedRef = useRef(false)

  // Termina a sessão neste dispositivo por inatividade: esconde já
  // os dados, tenta confirmar pendentes, faz signOut local (só
  // este dispositivo — o outro telefone não é expulso) e volta ao
  // login com a mensagem. Vale para email e Google.
  const expireSession = async (expiredUser: User): Promise<void> => {
    if (expiringRef.current) return
    expiringRef.current = true
    setExpiring(true)
    try {
      await tentarConfirmarPendentes(expiredUser)
    } catch {
      /* pendentes ficam marcados para a próxima entrada */
    }
    try {
      await supabase.auth.signOut({ scope: 'local' })
    } catch {
      /* limpa-se a sessão local à mão abaixo */
    }
    // Garantia: nenhuma sessão guardada neste dispositivo sobrevive
    // à expiração (senão um recarregar ressuscitava-a).
    try {
      for (const key of Object.keys(window.localStorage)) {
        if (key.startsWith('sb-') && key.endsWith('-auth-token'))
          window.localStorage.removeItem(key)
      }
    } catch {
      /* ignora */
    }
    clearActivity(expiredUser.id)
    profileUserRef.current = null
    setProfile({ status: 'loading' })
    setRecovery(false)
    setSession(null)
    setSessionNotice(SESSION_EXPIRED_MESSAGE)
    bootCheckedRef.current = true
    setBootChecked(true)
    setAuthLoading(false)
    expiringRef.current = false
    setExpiring(false)
  }
  const expireSessionRef = useRef(expireSession)
  expireSessionRef.current = expireSession

  useEffect(() => {
    let active = true

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return
        const restored = data.session
        if (restored?.user) {
          const last = effectiveLastActivity(
            readActivityRecord(),
            restored.user.id,
            restored.user.last_sign_in_at,
          )
          if (last !== null && isSessionExpired(last, Date.now())) {
            await expireSessionRef.current(restored.user)
            return
          }
          // Abrir a app com sessão válida conta como atividade.
          writeActivity(restored.user.id)
        }
        if (!active) return
        setSession(restored)
        bootCheckedRef.current = true
        setBootChecked(true)
        setAuthLoading(false)
      })
      .catch(() => {
        if (!active) return
        setSession(null)
        bootCheckedRef.current = true
        setBootChecked(true)
        setAuthLoading(false)
      })

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_IN' && nextSession?.user) {
        // Entrada nova (email ou Google) conta como atividade e
        // limpa o aviso de sessão terminada.
        writeActivity(nextSession.user.id)
        setSessionNotice('')
      }
      if (event === 'SIGNED_OUT') {
        setRecovery(false)
        profileUserRef.current = null
        setProfile({ status: 'loading' })
      }
      setSession(nextSession)
      if (bootCheckedRef.current) setAuthLoading(false)
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  // Temporizador de inatividade (10 min): toques, teclas e
  // navegação renovam o prazo. O registo guardado é partilhado
  // entre separadores do mesmo navegador e faz o tempo com a
  // página escondida/fechada contar: ao voltar, verifica primeiro
  // e só depois regista o regresso como atividade.
  const sessionUserId = session?.user?.id ?? null
  const sessionUserRef = useRef<User | null>(null)
  sessionUserRef.current = session?.user ?? null
  useEffect(() => {
    if (!sessionUserId || !bootChecked) return
    let lastWrite = 0
    const registar = () => {
      const now = Date.now()
      if (now - lastWrite < 1_000) return
      lastWrite = now
      writeActivity(sessionUserId, now)
    }
    const verificar = (): boolean => {
      const currentUser = sessionUserRef.current
      if (!currentUser || currentUser.id !== sessionUserId) return false
      const last = effectiveLastActivity(
        readActivityRecord(),
        sessionUserId,
        currentUser.last_sign_in_at,
      )
      if (last !== null && isSessionExpired(last, Date.now())) {
        void expireSessionRef.current(currentUser)
        return true
      }
      return false
    }
    const aoVoltar = () => {
      if (document.visibilityState !== 'visible') return
      if (!verificar()) registar()
    }
    const id = window.setInterval(verificar, 5_000)
    window.addEventListener('pointerdown', registar, { passive: true })
    window.addEventListener('touchstart', registar, { passive: true })
    window.addEventListener('keydown', registar)
    window.addEventListener('input', registar)
    window.addEventListener('wheel', registar, { passive: true })
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    window.addEventListener('pageshow', aoVoltar)
    window.addEventListener('storage', verificar)
    verificar()
    return () => {
      window.clearInterval(id)
      window.removeEventListener('pointerdown', registar)
      window.removeEventListener('touchstart', registar)
      window.removeEventListener('keydown', registar)
      window.removeEventListener('input', registar)
      window.removeEventListener('wheel', registar)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoVoltar)
      window.removeEventListener('pageshow', aoVoltar)
      window.removeEventListener('storage', verificar)
    }
  }, [sessionUserId, bootChecked])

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

  if (expiring) return <SplashScreen text="A terminar a sessão…" />
  if (authLoading || !bootChecked) return <SplashScreen />
  if (!user) return <LoginPage notice={sessionNotice} />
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
    <BlankPage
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
