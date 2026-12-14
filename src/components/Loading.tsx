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
 * Marca própria «órbita»: um núcleo luminoso com um anel orbital
 * inclinado e um satélite — o dinheiro do utilizador no centro,
 * os objetivos a girar à volta dele. Desenhada por nós, usada no
 * login, splash, menu e favicon.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="7.6" stroke="#fff" strokeOpacity=".32" strokeWidth="1.1"
        strokeDasharray="1.6 2.6" strokeLinecap="round" />
      <ellipse cx="12" cy="12" rx="10.4" ry="4.1" transform="rotate(-24 12 12)"
        stroke="#fff" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="3.1" fill="#fff" />
      <circle cx="20.6" cy="7.4" r="1.8" fill="#c4b5fd" />
    </svg>
  )
}

/** Nome do produto na tipografia da marca. */
export function Wordmark({ className = 'wordmark' }: { className?: string }) {
  return <strong className={className}>Finanças Pessoais</strong>
}

/** Compatibilidade: a marca antiga (carteira) foi substituída pela órbita. */
export function WalletIcon({ size = 22 }: { size?: number }) {
  return <BrandMark size={size} />
}
