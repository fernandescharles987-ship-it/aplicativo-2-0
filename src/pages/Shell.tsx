import { useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { signOut } from '../lib/supabase'
import { Spinner, WalletIcon } from '../components/Loading'

type Tab = 'resumo' | 'contas' | 'transacoes' | 'cartoes' | 'mais'

const TABS: { id: Tab; label: string; path: React.ReactNode }[] = [
  {
    id: 'resumo',
    label: 'Resumo',
    path: (
      <>
        <path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        <path d="M9 22V12h6v10" />
      </>
    ),
  },
  {
    id: 'contas',
    label: 'Contas',
    path: (
      <>
        <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
        <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
        <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
      </>
    ),
  },
  {
    id: 'transacoes',
    label: 'Transações',
    path: (
      <>
        <path d="M8 3 4 7l4 4" />
        <path d="M4 7h16" />
        <path d="m16 21 4-4-4-4" />
        <path d="M20 17H4" />
      </>
    ),
  },
  {
    id: 'cartoes',
    label: 'Cartões',
    path: (
      <>
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M2 10h20" />
      </>
    ),
  },
  {
    id: 'mais',
    label: 'Mais',
    path: (
      <>
        <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
        <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
      </>
    ),
  },
]

const EMPTY: Record<Exclude<Tab, 'resumo'>, { title: string; text: string }> = {
  contas: { title: 'Ainda sem contas', text: 'As tuas contas vão aparecer aqui quando esta secção for construída.' },
  transacoes: { title: 'Ainda sem transações', text: 'Os teus movimentos vão aparecer aqui quando esta secção for construída.' },
  cartoes: { title: 'Ainda sem cartões', text: 'Os teus cartões vão aparecer aqui quando esta secção for construída.' },
  mais: { title: 'Mais opções a caminho', text: 'Definições, perfil e restantes secções vêm a seguir.' },
}

function displayName(user: User): string {
  const meta = user.user_metadata ?? {}
  return (
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    user.email?.split('@')[0] ||
    'Utilizador'
  )
}

export default function Shell({ user }: { user: User }) {
  const [tab, setTab] = useState<Tab>('resumo')
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')
  const name = displayName(user)
  const initial = name.charAt(0).toUpperCase()

  async function handleSignOut() {
    setError('')
    setSigningOut(true)
    try {
      await signOut()
      // O App deteta a sessão terminada e volta ao login.
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível sair. Tenta outra vez.')
      setSigningOut(false)
    }
  }

  const accountCard = (
    <section className="card account-card" aria-label="A tua conta">
      <span className="avatar" aria-hidden="true">{initial}</span>
      <div className="account-meta">
        <strong>{name}</strong>
        <span>{user.email}</span>
        <span className="session-ok">
          <span className="session-dot" aria-hidden="true" /> Sessão iniciada
        </span>
      </div>
      <button type="button" className="btn-signout" disabled={signingOut} onClick={handleSignOut}>
        {signingOut ? <Spinner label="A sair…" /> : null}
        {signingOut ? 'A sair…' : 'Sair'}
      </button>
    </section>
  )

  return (
    <div className="shell">
      <header className="shell-header">
        <span className="shell-brand-mark"><WalletIcon size={20} /></span>
        <div>
          <strong>Finanças Pessoais</strong>
          <span>2.0 · teste</span>
        </div>
      </header>

      <main className="shell-main">
        {error && <p className="error shell-error" role="alert">{error}</p>}

        {tab === 'resumo' && (
          <>
            <h1 className="shell-title">Olá, {name}</h1>
            <p className="shell-sub">Entraste no Aplicativo 2.0. As secções estão a ser construídas uma a uma.</p>
            {accountCard}
            <section className="card balance-card" aria-label="Saldo">
              <span className="balance-label">Saldo atual</span>
              <strong className="balance-value">0,00 €</strong>
              <span className="balance-note">Ainda sem contas nem movimentos — é o ponto de partida.</span>
            </section>
            <div className="quick-grid">
              <section className="card quick-card">
                <span className="quick-icon quick-icon-mint" aria-hidden="true">↓</span>
                <span>Receitas do mês</span>
                <strong>0,00 €</strong>
              </section>
              <section className="card quick-card">
                <span className="quick-icon quick-icon-rose" aria-hidden="true">↑</span>
                <span>Despesas do mês</span>
                <strong>0,00 €</strong>
              </section>
            </div>
          </>
        )}

        {tab !== 'resumo' && tab !== 'mais' && (
          <>
            <h1 className="shell-title">{TABS.find((t) => t.id === tab)?.label}</h1>
            <section className="card empty-card">
              <span className="empty-icon" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  {TABS.find((t) => t.id === tab)?.path}
                </svg>
              </span>
              <strong>{EMPTY[tab].title}</strong>
              <p>{EMPTY[tab].text}</p>
            </section>
          </>
        )}

        {tab === 'mais' && (
          <>
            <h1 className="shell-title">Mais</h1>
            {accountCard}
            <section className="card empty-card">
              <strong>{EMPTY.mais.title}</strong>
              <p>{EMPTY.mais.text}</p>
            </section>
          </>
        )}
      </main>

      <nav className="tabbar" aria-label="Secções principais">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? 'tab tab-active' : 'tab'}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {t.path}
            </svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
