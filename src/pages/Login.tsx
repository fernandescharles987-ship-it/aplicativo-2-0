import { FormEvent, useState } from 'react'
import { resetPassword, signIn, signInWithGoogle, signUp } from '../lib/supabase'
import { BrandMark, Spinner, Wordmark } from '../components/Loading'

/**
 * Ilustração própria da marca «azulejo»: painel de mosaico em azul
 * cobalto e branco, losangos, onda e moeda mostarda — o dinheiro
 * montado peça a peça. A mesma assinatura do logótipo.
 */
function AuthIllustration() {
  const tiles = []
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 7; c++) {
      const x = 28 + c * 48
      const y = 18 + r * 48
      const alt = (r + c) % 2 === 0
      tiles.push(
        <g key={`${r}-${c}`}>
          <rect x={x} y={y} width="42" height="42" rx="7"
            fill={alt ? '#ffffff' : '#dbe7f5'} stroke="#1c4fb4" strokeOpacity=".35" />
          <path d={`M${x + 21} ${y + 9} L${x + 33} ${y + 21} L${x + 21} ${y + 33} L${x + 9} ${y + 21} Z`}
            fill="none" stroke="#1c4fb4" strokeOpacity={alt ? '.55' : '.3'} strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx={x + 21} cy={y + 21} r="2.6" fill={alt ? '#f2b33d' : '#1c4fb4'} fillOpacity={alt ? '1' : '.45'} />
        </g>,
      )
    }
  }
  return (
    <svg className="auth-art" viewBox="0 0 390 240" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
      <rect width="390" height="240" fill="#e9f0f8" />
      {tiles}
      {/* Painel central com onda a subir e moeda */}
      <g>
        <rect x="118" y="52" width="154" height="128" rx="16" fill="#10275e" opacity=".16" transform="translate(0 7)" />
        <rect x="118" y="52" width="154" height="128" rx="16" fill="#ffffff" stroke="#1c4fb4" strokeWidth="2.2" />
        <path d="M118 68a16 16 0 0 1 16-16h122a16 16 0 0 1 16 16v10H118Z" fill="#1c4fb4" />
        <circle cx="136" cy="65" r="3.4" fill="#f2b33d" />
        <circle cx="150" cy="65" r="3.4" fill="#ffffff" fillOpacity=".75" />
        <circle cx="164" cy="65" r="3.4" fill="#ffffff" fillOpacity=".45" />
        <path d="M134 158 C158 132, 172 148, 192 124 C208 105, 222 112, 240 96" fill="none"
          stroke="#0d7a68" strokeWidth="5" strokeLinecap="round" />
        <path d="M134 168 C160 150, 178 160, 198 140 C216 122, 230 128, 248 114" fill="none"
          stroke="#1c4fb4" strokeOpacity=".35" strokeWidth="4" strokeLinecap="round" />
        <circle cx="244" cy="94" r="17" fill="#f2b33d" stroke="#10275e" strokeWidth="2" />
        <text x="244" y="101" textAnchor="middle" fontSize="19" fontWeight="800" fill="#10275e">€</text>
      </g>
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
        <p className="auth-tagline">O teu dinheiro, peça a peça</p>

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
