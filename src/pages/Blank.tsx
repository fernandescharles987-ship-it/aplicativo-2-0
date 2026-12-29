import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { signOut } from '../lib/supabase'
import type { ProfileData } from '../lib/profile'
import { BrandMark, Spinner, WaitingOverlay, waitMinimum, Wordmark } from '../components/Loading'
import ProfileSetupPage from './ProfileSetup'
import CalendarPage from './Calendar'
import GoalsPage from './Goals'
import HomePage from './Home'
import AccountsPage from './Accounts'
import BudgetPage from './Budget'
import SimulatorPage from './Simulator'
// Aba Mapas (Leaflet) só carrega quando é aberta: o login fica leve.
const MapsPage = lazy(() => import('./Maps'))

interface Props {
  user: User
  profile: ProfileData
  onProfileChange: (profile: ProfileData, aviso?: string) => void
  profileAviso?: string
}

type View = 'home' | 'profile' | 'calendar' | 'goals' | 'maps' | 'accounts' | 'budget' | 'simulator'

interface MenuItem {
  label: string
  icon: ReactNode
}

interface DrawerEntry {
  id: string
  label: string
  icon: ReactNode
  active?: boolean
  disabled?: boolean
  ring?: boolean
  onClick?: () => void
}

interface DrawerSection {
  label: string
  entries: DrawerEntry[]
}

/**
 * Opções visíveis no menu, como na referência. Por agora ainda não têm
 * aba/página: ficam presentes mas não clicáveis. «Início» navega para a
 * página em branco atual, «Calendário» e «Objetivos» abrem as suas abas e o perfil
 * no topo abre a página de perfil. Depois alteramos, passo a passo.
 */
const MENU_ITEMS: MenuItem[] = [
  { label: 'Relatórios', icon: <IconChart /> },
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
  const [menuCollapsed, setMenuCollapsed] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [openingCalendar, setOpeningCalendar] = useState(false)
  const [openingGoals, setOpeningGoals] = useState(false)
  // Pedidos da página inicial: abrir a aba já com o editor de novo
  // evento / criação de objetivo. Consumidos uma vez pela aba.
  const [pedidoNovoEvento, setPedidoNovoEvento] = useState(false)
  const [pedidoNovoObjetivo, setPedidoNovoObjetivo] = useState(false)
  const [openingMaps, setOpeningMaps] = useState(false)
  const [openingAccounts, setOpeningAccounts] = useState(false)
  const [openingBudget, setOpeningBudget] = useState(false)
  const [openingSimulator, setOpeningSimulator] = useState(false)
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

  // Computador (>=1024px): menu lateral fixo sempre visível ao lado
  // do conteúdo; telemóvel/tablet mantém o menu deslizante.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const aplicar = () => {
      if (mq.matches) {
        if (closeTimer.current) window.clearTimeout(closeTimer.current)
        setMenuMounted(true)
        setMenuOpen(true)
      } else {
        setMenuOpen(false)
        setMenuMounted(false)
      }
    }
    aplicar()
    mq.addEventListener('change', aplicar)
    return () => mq.removeEventListener('change', aplicar)
  }, [])

  function closeMenu() {
    if (window.matchMedia('(min-width: 1024px)').matches) return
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

  async function goMaps() {
    closeMenu()
    if (view === 'maps') return
    setOpeningMaps(true)
    await waitMinimum(Date.now())
    setView('maps')
    setOpeningMaps(false)
  }

  async function goAccounts() {
    closeMenu()
    if (view === 'accounts') return
    setOpeningAccounts(true)
    await waitMinimum(Date.now())
    setView('accounts')
    setOpeningAccounts(false)
  }

  async function goBudget() {
    closeMenu()
    if (view === 'budget') return
    setOpeningBudget(true)
    await waitMinimum(Date.now())
    setView('budget')
    setOpeningBudget(false)
  }

  async function goSimulator() {
    closeMenu()
    if (view === 'simulator') return
    setOpeningSimulator(true)
    await waitMinimum(Date.now())
    setView('simulator')
    setOpeningSimulator(false)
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


  // Gaveta branca larga (Modelo B): itens reais
  // do 2.0 agrupados em secções; os sem aba continuam visíveis e
  // não clicáveis.
  const drawerSections: DrawerSection[] = [
    {
      label: 'Menu',
      entries: [
        { id: 'home', label: 'Início', icon: <IconHome />, active: view === 'home', onClick: goHome },
        {
          id: 'calendar', label: 'Calendário', icon: <IconCalendar />, ring: true,
          active: view === 'calendar', disabled: openingCalendar, onClick: goCalendar,
        },
        {
          id: 'goals', label: 'Objetivos', icon: <IconTarget />,
          active: view === 'goals', disabled: openingGoals, onClick: goGoals,
        },
        {
          id: 'maps', label: 'Mapas', icon: <IconMap />, ring: true,
          active: view === 'maps', disabled: openingMaps, onClick: goMaps,
        },
      ],
    },
    {
      label: 'Finanças',
      entries: [
        { id: 'fin-Relatórios', label: 'Relatórios', icon: <IconChart />, disabled: true },
        {
          id: 'accounts', label: 'Contas', icon: <IconWallet />, ring: true,
          active: view === 'accounts', disabled: openingAccounts, onClick: goAccounts,
        },
        {
          id: 'budget', label: 'Folha de gestão', icon: <IconSheet />, ring: true,
          active: view === 'budget', disabled: openingBudget, onClick: goBudget,
        },
        {
          id: 'simulator', label: 'Horas de trabalho', icon: <IconClock />, ring: true,
          active: view === 'simulator', disabled: openingSimulator, onClick: goSimulator,
        },
        ...MENU_ITEMS.slice(1).map((item) => ({
          id: `fin-${item.label}`,
          label: item.label,
          icon: item.icon,
          disabled: true,
        })),
      ],
    },
    {
      label: 'Geral',
      entries: [
        { id: 'settings', label: 'Definições', icon: <IconSettings />, disabled: true },
        {
          id: 'signout',
          label: signingOut ? 'A sair…' : 'Sair',
          icon: signingOut ? <Spinner label="A sair…" /> : <IconLogout />,
          ring: true,
          disabled: signingOut,
          onClick: handleSignOut,
        },
      ],
    },
  ]


  // Menu superior largo em computador (Modelo B «Claro verde-azulado»,
  // escolhido por Fernandes em 2026-12-27): marca à esquerda, itens
  // em cápsula ao centro e perfil/sair à direita. Em telemóvel e
  // tablet fica escondido e manda a gaveta branca larga.
  const topNav: { id: View; label: string; onClick: () => void }[] = [
    { id: 'home', label: 'Início', onClick: goHome },
    { id: 'calendar', label: 'Calendário', onClick: () => void goCalendar() },
    { id: 'goals', label: 'Objetivos', onClick: () => void goGoals() },
    { id: 'maps', label: 'Mapas', onClick: () => void goMaps() },
    { id: 'accounts', label: 'Contas', onClick: () => void goAccounts() },
    { id: 'budget', label: 'Folha de gestão', onClick: () => void goBudget() },
    { id: 'simulator', label: 'Horas de trabalho', onClick: () => void goSimulator() },
    { id: 'profile', label: 'Perfil', onClick: goProfile },
  ]
  const topbar = (
    <header className="topbar" aria-label="Menu principal">
      <button type="button" className="topbar-brand" onClick={goHome} aria-label="Finanças Pessoais — ir ao início">
        <BrandMark size={34} />
        <Wordmark className="topbar-wordmark" />
      </button>
      <nav className="topbar-nav" aria-label="Secções do aplicativo">
        {topNav.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`topbar-item${view === item.id ? ' topbar-item-active' : ''}`}
            aria-current={view === item.id ? 'page' : undefined}
            disabled={signingOut}
            onClick={item.onClick}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <div className="topbar-actions">
        <button type="button" className="topbar-profile" onClick={goProfile} aria-label="Abrir o teu perfil" disabled={signingOut}>
          {foto ? (
            <img className="topbar-avatar" src={foto} alt="" />
          ) : (
            <span className="topbar-avatar topbar-avatar-initials" aria-hidden="true">{iniciais || '?'}</span>
          )}
          <span className="topbar-who">
            <strong>{nome}</strong>
            {email && <small>{email}</small>}
          </span>
        </button>
        <button type="button" className="topbar-signout" onClick={() => void handleSignOut()} disabled={signingOut}>
          {signingOut ? 'A sair…' : 'Sair'}
        </button>
      </div>
    </header>
  )

  if (view === 'profile') {
    return (
      <div className="blank-page">
        {topbar}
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
      </div>
    )
  }

  return (
    <div className="blank-page">
      {topbar}
      {view !== 'calendar' && view !== 'goals' && view !== 'maps' && view !== 'accounts' && view !== 'budget' && view !== 'simulator' && (
      <button
        type="button"
        className="menu-button"
        aria-label="Abrir o menu"
        aria-expanded={menuOpen}
        onClick={openMenu}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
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

      {view === 'home' && (
        <HomePage
          user={user}
          nome={nome}
          onOpenCalendar={() => void goCalendar()}
          onOpenGoals={() => void goGoals()}
          onOpenMaps={() => void goMaps()}
          onNovoEvento={() => {
            setPedidoNovoEvento(true)
            void goCalendar()
          }}
          onNovoObjetivo={() => {
            setPedidoNovoObjetivo(true)
            void goGoals()
          }}
        />
      )}

      {view === 'goals' && (
        <GoalsPage
          user={user}
          onOpenMenu={openMenu}
          abrirCriacao={pedidoNovoObjetivo}
          onPedidoConsumido={() => setPedidoNovoObjetivo(false)}
        />
      )}

      {view === 'maps' && (
        <Suspense fallback={<WaitingOverlay text="A abrir os mapas…" />}>
          <MapsPage user={user} onOpenMenu={openMenu} />
        </Suspense>
      )}

      {view === 'accounts' && (
        <AccountsPage
          user={user}
          onOpenMenu={openMenu}
          onOpenHome={goHome}
          onOpenCalendar={() => void goCalendar()}
          onOpenGoals={() => void goGoals()}
        />
      )}

      {view === 'budget' && (
        <BudgetPage user={user} onOpenMenu={openMenu} />
      )}

      {view === 'simulator' && (
        <SimulatorPage user={user} onOpenMenu={openMenu} />
      )}

      {view === 'calendar' && (
        <CalendarPage
          user={user}
          profile={profile}
          onOpenMenu={openMenu}
          onOpenProfile={() => setView('profile')}
          abrirNovoEvento={pedidoNovoEvento}
          onPedidoConsumido={() => setPedidoNovoEvento(false)}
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
          <aside
            className={`drawer${menuCollapsed ? ' drawer-collapsed' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
          >
            <button
              type="button"
              className="drawer-toggle"
              aria-expanded={!menuCollapsed}
              aria-label={menuCollapsed ? 'Expandir o menu' : 'Recolher o menu'}
              disabled={signingOut}
              onClick={() => setMenuCollapsed((v) => !v)}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m14.5 5.5-6 6.5 6 6.5" />
              </svg>
              <span className="drawer-tip" aria-hidden="true">
                {menuCollapsed ? 'Expandir' : 'Recolher'}
              </span>
            </button>

            <div className="drawer-inner">
              <div className="drawer-pad">
                <div className="drawer-dots" aria-hidden="true">
                  <span className="drawer-dot-r" />
                  <span className="drawer-dot-y" />
                  <span className="drawer-dot-g" />
                </div>
                <div className="drawer-head">
                  <span className="drawer-brand-mark"><BrandMark size={30} /></span>
                  <Wordmark className="drawer-wordmark" />
                </div>
              </div>

              <div className="drawer-divider" />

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
                <span className="drawer-who">
                  <strong className="drawer-name">{nome}</strong>
                  {email && <span className="drawer-email">{email}</span>}
                </span>
                <Chevron />
              </button>


              <nav className="drawer-nav" aria-label="Menu do aplicativo">
                {drawerSections.map((section) => (
                  <div key={section.label} className="drawer-section">
                    <div className="drawer-section-label">{section.label}</div>
                    {section.entries.map((entry) =>
                      entry.onClick ? (
                        <button
                          key={entry.id}
                          type="button"
                          className={`drawer-item${entry.active ? ' drawer-item-active' : ''}`}
                          aria-current={entry.active ? 'page' : undefined}
                          aria-label={entry.label}
                          title={menuCollapsed ? entry.label : undefined}
                          disabled={signingOut || entry.disabled}
                          onClick={entry.onClick}
                        >
                          <span className={`drawer-item-icon${entry.ring ? ' drawer-item-icon-ring' : ''}`}>
                            {entry.icon}
                          </span>
                          <span className="drawer-item-label">{entry.label}</span>
                        </button>
                      ) : (
                        <div
                          key={entry.id}
                          className="drawer-item drawer-item-disabled"
                          aria-disabled="true"
                          aria-label={entry.label}
                          title={menuCollapsed ? entry.label : undefined}
                        >
                          <span className={`drawer-item-icon${entry.ring ? ' drawer-item-icon-ring' : ''}`}>
                            {entry.icon}
                          </span>
                          <span className="drawer-item-label">{entry.label}</span>
                        </div>
                      ),
                    )}
                  </div>
                ))}
              </nav>
            </div>
          </aside>
        </div>
      )}

      {openingCalendar && <WaitingOverlay text="A abrir o calendário…" />}
      {openingGoals && <WaitingOverlay text="A abrir os objetivos…" />}
      {openingMaps && <WaitingOverlay text="A abrir os mapas…" />}
      {openingAccounts && <WaitingOverlay text="A abrir as contas…" />}
      {openingBudget && <WaitingOverlay text="A abrir a folha de gestão…" />}
      {openingSimulator && <WaitingOverlay text="A abrir o simulador…" />}
      {signingOut && <WaitingOverlay text="A sair…" />}
    </div>
  )
}

function Chevron() {
  return (
    <svg className="drawer-chevron" width="17" height="17" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false">
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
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

function IconMap() {
  return (
    <Icon>
      <path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z" />
      <path d="M9 4v14M15 6v14" />
    </Icon>
  )
}

function IconSheet() {
  return (
    <Icon>
      <rect x="4" y="3" width="16" height="18" rx="2.5" />
      <path d="M4 9h16M4 15h16" />
      <path d="M12 9v12" />
    </Icon>
  )
}

function IconLogout() {
  return (
    <Icon>
      <path d="M14 4H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7" />
      <path d="m11 8.5 3.5 3.5-3.5 3.5" />
      <path d="M14.5 12H21" />
    </Icon>
  )
}

function IconClock() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </Icon>
  )
}
