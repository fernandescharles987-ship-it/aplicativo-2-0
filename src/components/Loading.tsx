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
 * Marca própria «azulejo»: um losango de mosaico com o centro em
 * mostarda — o dinheiro montado peça a peça, como um painel de
 * azulejos. Desenhada por nós, usada no login, splash, menu e favicon.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M12 2.6 21.4 12 12 21.4 2.6 12Z" stroke="#ffffff" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 7.4 16.6 12 12 16.6 7.4 12Z" fill="#f2b33d" />
      <circle cx="12" cy="12" r="1.5" fill="#10275e" />
      <circle cx="12" cy="5.2" r="1" fill="#ffffff" />
      <circle cx="12" cy="18.8" r="1" fill="#ffffff" />
      <circle cx="5.2" cy="12" r="1" fill="#ffffff" />
      <circle cx="18.8" cy="12" r="1" fill="#ffffff" />
    </svg>
  )
}

/** Nome do produto na tipografia da marca. */
export function Wordmark({ className = 'wordmark' }: { className?: string }) {
  return <strong className={className}>Finanças Pessoais<span className="wordmark-dot">.</span></strong>
}

/** Compatibilidade: a marca antiga foi substituída pelo losango do azulejo. */
export function WalletIcon({ size = 22 }: { size?: number }) {
  return <BrandMark size={size} />
}
