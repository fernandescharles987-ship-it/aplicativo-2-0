export function Spinner({ label }: { label: string }) {
  return <span className="spinner" role="status" aria-label={label} />
}

/** Splash enquanto a sessão resolve — nunca tela branca. */
export function SplashScreen() {
  return (
    <div className="splash-screen" role="status" aria-label="A carregar">
      <span className="splash-mark"><WalletIcon size={34} /></span>
      <strong className="splash-name">Finanças Pessoais</strong>
      <span className="splash-bar"><span /></span>
      <span className="splash-text">A carregar…</span>
    </div>
  )
}

export function WalletIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </svg>
  )
}
