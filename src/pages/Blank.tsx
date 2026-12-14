import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { signOut } from '../lib/supabase'
import type { ProfileData } from '../lib/profile'
import { BrandMark, Spinner, WaitingOverlay, waitMinimum, Wordmark } from '../components/Loading'
import ProfileSetupPage from './ProfileSetup'
import CalendarPage from './Calendar'
import GoalsPage from './Goals'

interface Props {
  user: User
  profile: ProfileData
  onProfileChange: (profile: ProfileData, aviso?: string) => void
  profileAviso?: string
}

type View = 'home' | 'profile' | 'calendar' | 'goals'

interface MenuItem {
  label: string
  icon: ReactNode
}

/**
 * Opções visíveis no menu, como na referência. Por agora ainda não têm
 * aba/página: ficam presentes mas não clicáveis. «Início» navega para a
 * página em branco atual, «Calendário» e «Objetivos» abrem as suas abas e o perfil
 * no topo abre a página de perfil. Depois alteramos, passo a passo.
 */
const MENU_ITEMS: MenuItem[] = [
  { label: 'Relatórios', icon: <IconChart /> },
  { label: 'Contas', icon: <IconWallet /> },
  { label: 'Transações', icon: <IconSwap /> },
  { label: 'Cartões', icon: <IconCard /> },
]

/**
 * Página em branco após o login (o «home» por agora), com botão de menu.
 * O menu lateral mostra o perfil clicável no topo, as opções do
 * aplicativo (ainda sem aba, exceto Início, Calendário e Objetivos) e «Sair» no fundo.
 */
export default function BlankPage({ user, profile, onProfileChange, profileAviso }: Props) {
  const [view, setView] = useState<View>('home')
  const [menuMounted, setMenuMounted] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [openingCalendar, setOpeningCalendar] = useState(false)
  const [openingGoals, setOpeningGoals] = useState(false)
  const [error, setError] = useState('')
  const closeTimer = useRef<number | null>(null)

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
    // Dois frames para o navegador aplicar o estado inicial (fechado)
    // antes de deslizar para aberto.
    requestAnimationFrame(() => requestAnimationFrame(() => setMenuOpen(true)))
  }

  function closeMenu() {
    setMenuOpen(false)
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setMenuMounted(false), 300)
  }

  function goHome() {
    setView('home')
    closeMenu()
  }

  function goProfile() {
    setView('profile')
    closeMenu()
  }

  async function goCalendar() {
    closeMenu()
    if (view === 'calendar') return
    setOpeningCalendar(true)
    // Efeito de espera visível ao abrir a página, como nas outras transições.
    await waitMinimum(Date.now())
    setView('calendar')
    setOpeningCalendar(false)
  }

  async function goGoals() {
    closeMenu()
    if (view === 'goals') return
    setOpeningGoals(true)
    await waitMinimum(Date.now())
    setView('goals')
    setOpeningGoals(false)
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
      // Véu «A sair…» visível um mínimo antes de terminar a sessão
      // (depois disso o App volta logo ao login).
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
        onBack={() => setView('home')}
        onDone={(saved, aviso) => {
          onProfileChange(saved, aviso)
          setView('home')
        }}
      />
    )
  }

  return (
    <div className="blank-page">
      {view !== 'calendar' && view !== 'goals' && (
      <button
        type="button"
        className="menu-button"
        aria-label="Abrir o menu"
        aria-expanded={menuOpen}
        onClick={openMenu}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      )}

      {error && (
        <p className="blank-error" role="alert">
          {error}
        </p>
      )}
      {profileAviso && view === 'home' && (
        <p className="gcal-local-note" role="status">
          {profileAviso}
        </p>
      )}

      {view === 'goals' && <GoalsPage user={user} onOpenMenu={openMenu} />}

      {view === 'calendar' && (
        <CalendarPage
          user={user}
          profile={profile}
          onOpenMenu={openMenu}
          onOpenProfile={() => setView('profile')}
        />
      )}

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
              type="button"
              className="drawer-close"
              aria-label="Fechar o menu"
              disabled={signingOut}
              onClick={closeMenu}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>

            <button
              type="button"
              className="drawer-profile"
              aria-label="Abrir o teu perfil"
              disabled={signingOut}
              onClick={goProfile}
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
              <button
                type="button"
                className={`drawer-item${view === 'home' ? ' drawer-item-active' : ''}`}
                aria-current={view === 'home' ? 'page' : undefined}
                disabled={signingOut}
                onClick={goHome}
              >
                <span className="drawer-item-icon"><IconHome /></span>
                <span className="drawer-item-label">Início</span>
                <Chevron />
              </button>

              <button
                type="button"
                className={`drawer-item${view === 'calendar' ? ' drawer-item-active' : ''}`}
                aria-current={view === 'calendar' ? 'page' : undefined}
                disabled={signingOut || openingCalendar}
                onClick={goCalendar}
              >
                <span className="drawer-item-icon"><IconCalendar /></span>
                <span className="drawer-item-label">Calendário</span>
                <Chevron />
              </button>

              <button
                type="button"
                className={`drawer-item${view === 'goals' ? ' drawer-item-active' : ''}`}
                aria-current={view === 'goals' ? 'page' : undefined}
                disabled={signingOut || openingGoals}
                onClick={goGoals}
              >
                <span className="drawer-item-icon"><IconTarget /></span>
                <span className="drawer-item-label">Objetivos</span>
                <Chevron />
              </button>

              {MENU_ITEMS.map((item) => (
                <div
                  key={item.label}
                  className="drawer-item drawer-item-disabled"
                  aria-disabled="true"
                >
                  <span className="drawer-item-icon">{item.icon}</span>
                  <span className="drawer-item-label">{item.label}</span>
                  <Chevron />
                </div>
              ))}

              <div className="drawer-spacer" />

              <div className="drawer-item drawer-item-disabled" aria-disabled="true">
                <span className="drawer-item-icon"><IconSettings /></span>
                <span className="drawer-item-label">Definições</span>
                <Chevron />
              </div>

              <div className="drawer-brand" aria-hidden="true">
                <span className="drawer-brand-mark"><BrandMark size={17} /></span>
                <Wordmark />
              </div>

              <button
                type="button"
                className="drawer-item drawer-item-signout"
                disabled={signingOut}
                onClick={handleSignOut}
              >
                <span className="drawer-item-icon">
                  {signingOut ? (
                    <Spinner label="A sair…" />
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <path d="m16 17 5-5-5-5" />
                      <path d="M21 12H9" />
                    </svg>
                  )}
                </span>
                <span className="drawer-item-label">{signingOut ? 'A sair…' : 'Sair'}</span>
                <Chevron />
              </button>
            </nav>
          </aside>
        </div>
      )}

      {openingCalendar && <WaitingOverlay text="A abrir o calendário…" />}
      {openingGoals && <WaitingOverlay text="A abrir os objetivos…" />}
      {signingOut && <WaitingOverlay text="A sair…" />}
    </div>
  )
}

function Chevron() {
  return (
    <svg className="drawer-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false">
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

function IconHome() {
  return (
    <Icon>
      <path d="m3 10.5 9-7.5 9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </Icon>
  )
}

function IconCalendar() {
  return (
    <Icon>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18" />
      <path d="M8 3v4M16 3v4" />
      <circle cx="8.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="14.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </Icon>
  )
}

function IconChart() {
  return (
    <Icon>
      <path d="M4 20V10" />
      <path d="M10 20V4" />
      <path d="M16 20v-8" />
      <path d="M21 20H3" />
    </Icon>
  )
}

function IconWallet() {
  return (
    <Icon>
      <path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" />
      <path d="M3 7v11a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Z" />
      <circle cx="16.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </Icon>
  )
}

function IconSwap() {
  return (
    <Icon>
      <path d="M4 7h13" />
      <path d="m13.5 3.5 3.5 3.5-3.5 3.5" />
      <path d="M20 17H7" />
      <path d="m10.5 13.5-3.5 3.5 3.5 3.5" />
    </Icon>
  )
}

function IconCard() {
  return (
    <Icon>
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
      <path d="M2.5 10h19" />
      <path d="M6 15h4" />
    </Icon>
  )
}

function IconTarget() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </Icon>
  )
}

function IconSettings() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" />
    </Icon>
  )
}
