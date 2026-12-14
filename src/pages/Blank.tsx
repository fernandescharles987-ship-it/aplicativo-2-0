import { useState } from 'react'
import { signOut } from '../lib/supabase'
import { Spinner, WaitingOverlay, waitMinimum } from '../components/Loading'

/**
 * Página em branco após o login.
 * Estamos a criar do zero: ainda não há programa nem secções.
 * Só um botão discreto «Sair» num canto, para testar o login outra vez.
 */
export default function BlankPage() {
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')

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
      {error && (
        <p className="blank-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="blank-signout" disabled={signingOut} onClick={handleSignOut}>
        {signingOut ? <Spinner label="A sair…" /> : null}
        {signingOut ? 'A sair…' : 'Sair'}
      </button>
      {signingOut && <WaitingOverlay text="A sair…" />}
    </div>
  )
}
