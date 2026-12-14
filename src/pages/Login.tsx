import { FormEvent, useState } from 'react'
import { resetPassword, signIn, signInWithGoogle, signUp } from '../lib/supabase'
import { BrandMark, Spinner, Wordmark } from '../components/Loading'

/**
 * Ilustração própria da marca: terraços em contorno e a escadaria dos
 * degraus a subir até à moeda dourada — a mesma assinatura do logótipo.
 */
function AuthIllustration() {
  return (
    <svg className="auth-art" viewBox="0 0 390 240" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="authSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b1a7d" />
          <stop offset="55%" stopColor="#1e1745" />
          <stop offset="100%" stopColor="#120e24" />
        </linearGradient>
        <radialGradient id="authGlow" cx="78%" cy="16%" r="55%">
          <stop offset="0%" stopColor="#a855f7" stopOpacity=".55" />
          <stop offset="100%" stopColor="#a855f7" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="390" height="240" fill="url(#authSky)" />
      <rect width="390" height="240" fill="url(#authGlow)" />
      {/* Contornos de terraço */}
      <g fill="none" stroke="#a78bfa" strokeWidth="1.4">
        <path d="M-30 196 Q110 128 250 158 T430 138" opacity=".5" />
        <path d="M-30 172 Q110 104 250 134 T430 114" opacity=".38" />
        <path d="M-30 148 Q110 82 250 110 T430 92" opacity=".28" />
        <path d="M-30 124 Q110 60 250 88 T430 70" opacity=".2" />
        <path d="M-30 100 Q110 40 250 66 T430 50" opacity=".13" />
      </g>
      {/* Pontos-estrela discretos */}
      <g fill="#e9d5ff">
        <circle cx="52" cy="44" r="1.8" opacity=".8" />
        <circle cx="128" cy="28" r="1.3" opacity=".55" />
        <circle cx="206" cy="52" r="1.6" opacity=".7" />
        <circle cx="330" cy="96" r="1.3" opacity=".5" />
        <circle cx="92" cy="78" r="1.2" opacity=".45" />
      </g>
      {/* A escadaria da marca */}
      <path d="M58 208h62v-34h62v-34h62v-34h62" fill="none" stroke="#f5f3ff"
        strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M58 208h62v-34h62v-34h62v-34h62" fill="none" stroke="#8b5cf6"
        strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" opacity=".35"
        transform="translate(0 7)" />
      {/* Moeda dourada no topo */}
      <circle cx="306" cy="72" r="21" fill="#f2c14e" />
      <circle cx="306" cy="72" r="21" fill="none" stroke="#ffd97a" strokeWidth="2" opacity=".7" />
      <text x="306" y="80" textAnchor="middle" fontSize="22" fontWeight="700" fill="#6b4400">€</text>
      <rect y="216" width="390" height="24" fill="#120e24" opacity=".6" />
    </svg>
  )
}

/** «G» multicolor em SVG para o botão Google. */
function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  )
}

type Mode = 'in' | 'up' | 'reset'

export default function LoginPage() {
  const [view, setView] = useState<'choices' | 'form'>('choices')
  const [mode, setMode] = useState<Mode>('in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(''); setInfo('')
    if (mode === 'up' && !name.trim()) { setError('Escreve o teu nome.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Email inválido.'); return }
    if (mode !== 'reset' && password.length < 8) { setError('A palavra-passe precisa de pelo menos 8 caracteres.'); return }
    if (mode === 'up' && !acceptTerms) { setError('Aceita os Termos de Utilização e a Privacidade para criar a conta.'); return }
    setBusy(true)
    try {
      if (mode === 'in') { await signIn(email, password); setInfo('Sessão iniciada.') }
      else if (mode === 'up') {
        const needsConfirmation = await signUp(email, password, name)
        setInfo(needsConfirmation
          ? 'Conta criada. Enviámos um email de confirmação — abre-o, toca no link e depois entra aqui.'
          : 'Conta criada. Sessão iniciada.')
      }
      else { await resetPassword(email); setInfo('Se o email existir, enviámos instruções para repor a palavra-passe.') }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo correu mal. Tenta outra vez.')
    } finally { setBusy(false) }
  }

  async function google() {
    setError(''); setGoogleBusy(true)
    try { await signInWithGoogle() }
    catch (err) {
      setError(err instanceof Error ? err.message : 'Algo correu mal. Tenta outra vez.')
      setGoogleBusy(false)
    }
  }

  const busyLabel = mode === 'up' ? 'A criar conta…' : mode === 'reset' ? 'A enviar…' : 'A entrar…'

  return (
    <section className="auth-screen" aria-label={mode === 'up' ? 'Criar conta' : 'Iniciar sessão'}>
      <AuthIllustration />
      <div className="auth-body">
        {view === 'form' && (
          <button type="button" className="auth-back" aria-label="Voltar"
            onClick={() => { setView('choices'); setError(''); setInfo('') }}>
            <span aria-hidden="true">‹</span>
          </button>
        )}
        <div className="auth-brand">
          <span className="auth-brand-mark"><BrandMark size={24} /></span>
          <Wordmark />
        </div>
        <p className="auth-tagline">Degrau a degrau</p>

        {view === 'choices' ? (
          <div className="auth-choices">
            {error && <p className="error" role="alert">{error}</p>}
            {info && <p className="ok">{info}</p>}
            <button type="button" className="auth-btn auth-btn-light" disabled={googleBusy} onClick={google}>
              {googleBusy ? <Spinner label="A abrir o Google…" /> : <GoogleG />}
              {googleBusy ? 'A abrir o Google…' : 'Continuar com o Google'}
            </button>
            <button type="button" className="auth-btn auth-btn-ghost" disabled={googleBusy}
              onClick={() => { setMode('in'); setView('form') }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" />
              </svg>
              Continuar com e-mail
            </button>
            <p className="auth-alt">
              Ainda não tens conta?{' '}
              <button type="button" onClick={() => { setMode('up'); setView('form') }}>Criar conta</button>
            </p>
          </div>
        ) : (
          <form className="auth-form" onSubmit={submit}>
            <h2>{mode === 'up' ? 'Criar conta' : mode === 'reset' ? 'Recuperar palavra-passe' : 'Entrar com e-mail'}</h2>
            {mode === 'up' && <>
              <label htmlFor="auth-name">Nome</label>
              <input id="auth-name" className="input" value={name} onChange={(e) => setName(e.target.value)}
                autoComplete="name" placeholder="O teu nome" />
            </>}
            <label htmlFor="auth-email">Email</label>
            <input id="auth-email" className="input" type="email" value={email} required
              onChange={(e) => setEmail(e.target.value)} autoComplete="email"
              placeholder="o-teu-email@exemplo.pt" />
            {mode !== 'reset' && <>
              <label htmlFor="auth-password">Palavra-passe</label>
              <div className="password-wrap">
                <input id="auth-password" className="input" type={showPassword ? 'text' : 'password'}
                  value={password} required onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'up' ? 'new-password' : 'current-password'} />
                <button type="button" className="show-btn" aria-pressed={showPassword}
                  onClick={() => setShowPassword(v => !v)}>
                  {showPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
            </>}
            {mode === 'up' && (
              <label className="check">
                <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} />
                <span>Aceito os Termos de Utilização e a Privacidade.</span>
              </label>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            {info && <p className="ok">{info}</p>}
            <button className="auth-btn auth-btn-primary" disabled={busy}>
              {busy && <Spinner label={busyLabel} />}
              {busy ? busyLabel
                : mode === 'up' ? 'Criar conta' : mode === 'reset' ? 'Enviar email de recuperação' : 'Entrar'}
            </button>
            <p className="auth-alt">
              {mode === 'in' && <>
                <button type="button" onClick={() => setMode('up')}>Criar conta</button>
                <span aria-hidden="true"> · </span>
                <button type="button" onClick={() => setMode('reset')}>Esqueci-me da palavra-passe</button>
              </>}
              {mode !== 'in' && (
                <button type="button" onClick={() => setMode('in')}>Voltar a entrar</button>
              )}
            </p>
          </form>
        )}
      </div>
    </section>
  )
}
