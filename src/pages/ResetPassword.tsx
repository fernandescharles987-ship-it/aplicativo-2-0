import { FormEvent, useState } from 'react'
import { authErrorMessage, signOut, supabase } from '../lib/supabase'
import { Spinner, WalletIcon } from '../components/Loading'

/** Ecrã após tocar no link «repor palavra-passe» do email. */
export default function ResetPasswordPage({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (password.length < 8) { setError('A palavra-passe precisa de pelo menos 8 caracteres.'); return }
    if (password !== confirm) { setError('As palavras-passe não coincidem.'); return }
    setBusy(true)
    const { error: err } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (err) { setError(authErrorMessage(err.message)); return }
    onDone()
  }

  return (
    <section className="auth-screen" aria-label="Definir nova palavra-passe">
      <div className="auth-body">
        <div className="auth-brand">
          <span className="auth-brand-mark"><WalletIcon size={22} /></span>
          <strong>Finanças Pessoais</strong>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <h2>Nova palavra-passe</h2>
          <label htmlFor="reset-password">Nova palavra-passe</label>
          <div className="password-wrap">
            <input id="reset-password" className="input" type={show ? 'text' : 'password'}
              value={password} required onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password" />
            <button type="button" className="show-btn" aria-pressed={show}
              onClick={() => setShow((v) => !v)}>
              {show ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
          <label htmlFor="reset-confirm">Confirmar palavra-passe</label>
          <input id="reset-confirm" className="input" type={show ? 'text' : 'password'}
            value={confirm} required onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password" />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="auth-btn auth-btn-primary" disabled={busy}>
            {busy && <Spinner label="A guardar…" />}
            {busy ? 'A guardar…' : 'Guardar nova palavra-passe'}
          </button>
          <p className="auth-alt">
            <button type="button" disabled={busy} onClick={() => void signOut()}>Cancelar e sair</button>
          </p>
        </form>
      </div>
    </section>
  )
}
