import { useEffect, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { signOut } from '../lib/supabase'
import type { ProfileData } from '../lib/profile'
import { Spinner, WaitingOverlay, waitMinimum } from '../components/Loading'

interface Props {
  user: User
  profile: ProfileData
}

/**
 * Página em branco após o login, com botão de menu.
 * Estamos a criar do zero: ainda não há secções. O menu lateral mostra
 * a foto, o nome e o email da conta e só os itens que já fazem sentido:
 * «Início» (esta página, ativo), «Definições» (ainda sem página) e «Sair».
 */
export default function BlankPage({ user, profile }: Props) {
  const [menuMounted, setMenuMounted] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [settingsNote, setSettingsNote] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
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
    setSettingsNote(false)
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setMenuMounted(false), 300)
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

  return (
    <div className="blank-page">
      <button
        type="button"
        className="menu-button"
        aria-label="Abrir o menu"
        aria-expanded={menuOpen}
        onClick={openMenu}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      {error && (
        <p className="blank-error" role="alert">
          {error}
        </p>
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
                strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" focusable="false">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>

            <div className="drawer-profile">
              {foto ? (
                <img className="drawer-avatar" src={foto} alt="A tua foto de perfil" />
              ) : (
                <span className="drawer-avatar drawer-avatar-initials" aria-hidden="true">
                  {iniciais || '?'}
                </span>
              )}
              <strong className="drawer-name">{nome}</strong>
              {email && <span className="drawer-email">{email}</span>}
            </div>

            <nav className="drawer-nav" aria-label="Navegação principal">
              <button
                type="button"
                className="drawer-item drawer-item-active"
                aria-current="page"
                disabled={signingOut}
                onClick={closeMenu}
              >
                <span className="drawer-item-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 10.5 12 3l9 7.5" />
                    <path d="M5 9.5V21h14V9.5" />
                    <path d="M9.5 21v-6h5v6" />
                  </svg>
                </span>
                <span className="drawer-item-label">Início</span>
                <Chevron />
              </button>

              <div className="drawer-spacer" />

              <button
                type="button"
                className="drawer-item"
                disabled={signingOut}
                aria-expanded={settingsNote}
                onClick={() => setSettingsNote((v) => !v)}
              >
                <span className="drawer-item-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="3.2" />
                    <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09c.24.72.8 1.28 1.52 1.51.62.2 1.3.07 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.23.72.79 1.28 1.51 1.52H21a2 2 0 1 1 0 4h-.09c-.72.24-1.28.8-1.51 1.52Z" />
                  </svg>
                </span>
                <span className="drawer-item-label">Definições</span>
                <Chevron />
              </button>
              {settingsNote && (
                <p className="drawer-note" role="status">
                  Em breve — ainda estamos a construir, passo a passo.
                </p>
              )}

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
                      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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

      {signingOut && <WaitingOverlay text="A sair…" />}
    </div>
  )
}

function Chevron() {
  return (
    <svg className="drawer-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false">
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}
