import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { signOut } from '../lib/supabase'
import type { ProfileData } from '../lib/profile'
import { BrandMark, Spinner, WaitingOverlay, waitMinimum, Wordmark } from '../components/Loading'
import { OfflineBanner } from '../components/Feedback'
import {
  IconCalendar,
  IconCard,
  IconChart,
  IconChevron,
  IconClose,
  IconHelp,
  IconHome,
  IconSettings,
  IconSignOut,
  IconSwap,
  IconTarget,
  IconWallet,
} from '../components/Icons'
import HomePage from './Home'
import GlobalSearch from '../components/GlobalSearch'
import Onboarding from '../components/Onboarding'
import ProfileSetupPage from './ProfileSetup'

// Abas pesadas carregam a pedido: o arranque fica leve no telemóvel.
const CalendarPage = lazy(() => import('./Calendar'))
const GoalsPage = lazy(() => import('./Goals'))
const SettingsPage = lazy(() => import('./Settings'))
const HelpPage = lazy(() => import('./Help'))
const LegalPage = lazy(() => import('./Legal'))

interface Props {
  user: User
  profile: ProfileData
  onProfileChange: (profile: ProfileData, aviso?: string) => void
  profileAviso?: string
}

export type View =
  | 'home'
  | 'calendar'
  | 'goals'
  | 'settings'
  | 'profile'
  | 'help'
  | 'privacy'
  | 'terms'

const TAB_VIEWS: View[] = ['home', 'calendar', 'goals', 'settings']

const EM_BREVE: { label: string; icon: ReactNode }[] = [
  { label: 'Relatórios', icon: <IconChart /> },
  { label: 'Contas', icon: <IconWallet /> },
  { label: 'Transações', icon: <IconSwap /> },
  { label: 'Cartões', icon: <IconCard /> },
]

function PageSkeleton({ label }: { label: string }) {
  return (
    <main className="page" aria-label={label} role="status">
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-card" />
      <div className="skeleton skeleton-card" />
      <div className="skeleton skeleton-card skeleton-short" />
    </main>
  )
}

/**
 * Estrutura da app depois do login: barra de abas fixa (Início,
 * Calendário, Objetivos, Definições) + menu lateral completo.
 * Navegação previsível, sempre a um toque, como num produto grande.
 */
export default function AppShell({ user, profile, onProfileChange, profileAviso }: Props) {
  const [view, setView] = useState<View>('home')
  const [menuMounted, setMenuMounted] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [onboarding, setOnboarding] = useState(() => {
    try {
      return !window.localStorage.getItem(`norte-onboarding-${user.id}`)
    } catch {
      return false
    }
  })

  function finishOnboarding() {
    try {
      window.localStorage.setItem(`norte-onboarding-${user.id}`, '1')
    } catch {
      /* dispositivo sem armazenamento: mostra outra vez, sem partir nada */
    }
    setOnboarding(false)
  }
  const [error, setError] = useState('')
  const closeTimer = useRef<number | null>(null)
  const drawerCloseRef = useRef<HTMLButtonElement | null>(null)

  const email = user.email ?? ''
  const nome = profile.nome.trim() || email.split('@')[0] || 'A tua conta'
  const foto = profile.foto_base64 ?? profile.foto_url
  const iniciais = nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase())
    .join('')

  function openMenu() {
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    setMenuMounted(true)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setMenuOpen(true)
        drawerCloseRef.current?.focus()
      }),
    )
  }

  function closeMenu() {
    setMenuOpen(false)
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setMenuMounted(false), 280)
  }

  function navigate(next: View) {
    closeMenu()
    setView(next)
    window.scrollTo({ top: 0 })
  }

  useEffect(() => {
    if (!menuMounted) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !signingOut) closeMenu()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuMounted, signingOut])

  async function handleSignOut() {
    setError('')
    setSigningOut(true)
    const startedAt = Date.now()
    try {
      await waitMinimum(startedAt)
      await signOut()
      // O App deteta a sessão terminada e volta ao login.
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível sair. Tenta outra vez.')
      setSigningOut(false)
    }
  }

  if (view === 'profile') {
    return (
      <ProfileSetupPage
        user={user}
        initial={profile}
        variant="edit"
        onBack={() => setView('settings')}
        onDone={(saved, aviso) => {
          onProfileChange(saved, aviso)
          setView('settings')
        }}
      />
    )
  }

  const tabAtiva: View = TAB_VIEWS.includes(view) ? view : 'settings'

  const tabs: { view: View; label: string; icon: ReactNode }[] = [
    { view: 'home', label: 'Início', icon: <IconHome size={22} /> },
    { view: 'calendar', label: 'Calendário', icon: <IconCalendar size={22} /> },
    { view: 'goals', label: 'Objetivos', icon: <IconTarget size={22} /> },
    { view: 'settings', label: 'Definições', icon: <IconSettings size={22} /> },
  ]

  const drawerItems: { view: View; label: string; icon: ReactNode }[] = [
    { view: 'home', label: 'Início', icon: <IconHome /> },
    { view: 'calendar', label: 'Calendário', icon: <IconCalendar /> },
    { view: 'goals', label: 'Objetivos', icon: <IconTarget /> },
  ]

  return (
    <div className="shell">
      <a className="skip-link" href="#conteudo">
        Saltar para o conteúdo
      </a>
      <OfflineBanner />
      {error && (
        <p className="notice notice-error shell-error" role="alert">
          {error}
        </p>
      )}

      <div id="conteudo" className="shell-content" key={view}>
        {view === 'home' && (
          <HomePage
            user={user}
            profile={profile}
            profileAviso={profileAviso}
            onOpenMenu={openMenu}
            onNavigate={(v) => navigate(v)}
            onSearch={() => setSearchOpen(true)}
          />
        )}
        <Suspense fallback={<PageSkeleton label="A abrir…" />}>
          {view === 'calendar' && (
            <CalendarPage
              user={user}
              profile={profile}
              onOpenMenu={openMenu}
              onOpenProfile={() => navigate('profile')}
            />
          )}
          {view === 'goals' && <GoalsPage user={user} onOpenMenu={openMenu} />}
          {view === 'settings' && (
            <SettingsPage
              user={user}
              profile={profile}
              onOpenMenu={openMenu}
              onNavigate={(v) => navigate(v)}
              onSignOut={() => void handleSignOut()}
              signingOut={signingOut}
            />
          )}
          {view === 'help' && (
            <HelpPage onOpenMenu={openMenu} onBack={() => navigate('settings')} />
          )}
          {(view === 'privacy' || view === 'terms') && (
            <LegalPage kind={view} onOpenMenu={openMenu} onBack={() => navigate('settings')} />
          )}
        </Suspense>
      </div>

      <nav className="tabbar" aria-label="Navegação principal">
        {tabs.map((tab) => (
          <button
            key={tab.view}
            type="button"
            className={`tabbar-item${tabAtiva === tab.view ? ' tabbar-item-active' : ''}`}
            aria-current={tabAtiva === tab.view ? 'page' : undefined}
            onClick={() => navigate(tab.view)}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      {menuMounted && (
        <div className={`drawer-root${menuOpen ? ' drawer-open' : ''}`}>
          <button
            type="button"
            className="drawer-backdrop"
            aria-label="Fechar o menu"
            disabled={signingOut}
            onClick={closeMenu}
          />
          <aside className="drawer" role="dialog" aria-modal="true" aria-label="Menu">
            <button
              ref={drawerCloseRef}
              type="button"
              className="drawer-close"
              aria-label="Fechar o menu"
              disabled={signingOut}
              onClick={closeMenu}
            >
              <IconClose />
            </button>

            <button
              type="button"
              className="drawer-profile"
              aria-label="Abrir o teu perfil"
              disabled={signingOut}
              onClick={() => navigate('profile')}
            >
              {foto ? (
                <img className="drawer-avatar" src={foto} alt="A tua foto de perfil" />
              ) : (
                <span className="drawer-avatar drawer-avatar-initials" aria-hidden="true">
                  {iniciais || '?'}
                </span>
              )}
              <strong className="drawer-name">{nome}</strong>
              {email && <span className="drawer-email">{email}</span>}
              <span className="drawer-profile-hint">Ver perfil</span>
            </button>

            <nav className="drawer-nav" aria-label="Menu do aplicativo">
              {drawerItems.map((item) => (
                <button
                  key={item.view}
                  type="button"
                  className={`drawer-item${view === item.view ? ' drawer-item-active' : ''}`}
                  aria-current={view === item.view ? 'page' : undefined}
                  disabled={signingOut}
                  onClick={() => navigate(item.view)}
                >
                  <span className="drawer-item-icon">{item.icon}</span>
                  <span className="drawer-item-label">{item.label}</span>
                  <span className="drawer-chevron">
                    <IconChevron />
                  </span>
                </button>
              ))}

              <p className="drawer-section">Em breve</p>
              {EM_BREVE.map((item) => (
                <div key={item.label} className="drawer-item drawer-item-disabled" aria-disabled="true">
                  <span className="drawer-item-icon">{item.icon}</span>
                  <span className="drawer-item-label">{item.label}</span>
                  <span className="drawer-soon">Em breve</span>
                </div>
              ))}

              <div className="drawer-spacer" />

              <button
                type="button"
                className={`drawer-item${view === 'settings' ? ' drawer-item-active' : ''}`}
                aria-current={view === 'settings' ? 'page' : undefined}
                disabled={signingOut}
                onClick={() => navigate('settings')}
              >
                <span className="drawer-item-icon">
                  <IconSettings />
                </span>
                <span className="drawer-item-label">Definições</span>
                <span className="drawer-chevron">
                  <IconChevron />
                </span>
              </button>
              <button
                type="button"
                className={`drawer-item${view === 'help' ? ' drawer-item-active' : ''}`}
                aria-current={view === 'help' ? 'page' : undefined}
                disabled={signingOut}
                onClick={() => navigate('help')}
              >
                <span className="drawer-item-icon">
                  <IconHelp />
                </span>
                <span className="drawer-item-label">Ajuda</span>
                <span className="drawer-chevron">
                  <IconChevron />
                </span>
              </button>

              <div className="drawer-brand" aria-hidden="true">
                <span className="drawer-brand-mark">
                  <BrandMark size={17} />
                </span>
                <Wordmark />
              </div>

              <button
                type="button"
                className="drawer-item drawer-item-signout"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
              >
                <span className="drawer-item-icon">
                  {signingOut ? <Spinner label="A sair…" /> : <IconSignOut />}
                </span>
                <span className="drawer-item-label">{signingOut ? 'A sair…' : 'Sair'}</span>
                <span className="drawer-chevron">
                  <IconChevron />
                </span>
              </button>
            </nav>
          </aside>
        </div>
      )}

      {searchOpen && (
        <GlobalSearch
          user={user}
          onClose={() => setSearchOpen(false)}
          onNavigate={(v) => navigate(v)}
        />
      )}
      {onboarding && !searchOpen && (
        <Onboarding
          onDone={finishOnboarding}
          onCreateGoal={() => {
            finishOnboarding()
            navigate('goals')
          }}
        />
      )}
      {signingOut && <WaitingOverlay text="A sair…" />}
    </div>
  )
}
