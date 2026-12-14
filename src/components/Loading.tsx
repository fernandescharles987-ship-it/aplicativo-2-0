export function Spinner({ label }: { label: string }) {
  return <span className="spinner" role="status" aria-label={label} />
}

/** Duração mínima visível dos ecrãs/véus de espera (ms). */
export const MIN_WAIT_MS = 700

/**
 * Garante que um efeito de espera fica visível pelo menos `minimumMs`
 * desde `startedAt` (Date.now()), sem atrasar além disso: se o trabalho
 * real demorar mais, não acrescenta espera nenhuma. As animações em si
 * respeitam prefers-reduced-motion no CSS.
 */
export function waitMinimum(startedAt: number, minimumMs: number = MIN_WAIT_MS): Promise<void> {
  const remaining = minimumMs - (Date.now() - startedAt)
  if (remaining <= 0) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, remaining))
}

/**
 * Ecrã de espera com a marca — usado ao abrir a app, ao passar do login
 * para dentro e enquanto dados carregam. Nunca página branca vazia
 * enquanto processa.
 */
export function SplashScreen({ text = 'A carregar…' }: { text?: string }) {
  return (
    <div className="splash-screen" role="status" aria-label={text}>
      <span className="splash-mark"><BrandMark size={36} /></span>
      <Wordmark className="splash-name" />
      <span className="splash-bar"><span /></span>
      <span className="splash-text">{text}</span>
    </div>
  )
}

/** Véu de espera sobre o ecrã atual (guardar, sair…) com spinner e texto. */
export function WaitingOverlay({ text }: { text: string }) {
  return (
    <div className="waiting-overlay" role="status" aria-label={text}>
      <span className="waiting-card">
        <Spinner label={text} />
        <span>{text}</span>
      </span>
    </div>
  )
}

/**
 * Marca própria profissional: três colunas ascendentes — progresso
 * financeiro medido com clareza. Desenhada por nós, usada no login,
 * splash, menu e favicon.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <rect x="3.6" y="13.2" width="3.8" height="7" rx="1.1" fill="#ffffff" fillOpacity=".68" />
      <rect x="10.1" y="9.4" width="3.8" height="10.8" rx="1.1" fill="#ffffff" fillOpacity=".88" />
      <rect x="16.6" y="5.2" width="3.8" height="15" rx="1.1" fill="#32d583" />
    </svg>
  )
}

/** Nome do produto na tipografia da marca. */
export function Wordmark({ className = 'wordmark' }: { className?: string }) {
  return <strong className={className}>Finanças Pessoais</strong>
}

/** Compatibilidade com chamadas antigas; usa a marca atual. */
export function WalletIcon({ size = 22 }: { size?: number }) {
  return <BrandMark size={size} />
}
