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
      <strong className="splash-name">Finanças Pessoais<span className="brand-dot">.</span></strong>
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
 * Marca própria: três degraus a subir e uma moeda dourada no topo —
 * poupar e avançar degrau a degrau. Desenhada por nós, usada no
 * login, splash, menu e favicon.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M3.5 20.5h5v-5h5v-5h5V5.5" stroke="#fff" strokeWidth="2.6"
        strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="18.5" cy="3.4" r="1.9" fill="#f2c14e" />
    </svg>
  )
}

/** Nome do produto com o ponto dourado da marca. */
export function Wordmark() {
  return (
    <strong className="wordmark">
      Finanças Pessoais<span className="brand-dot">.</span>
    </strong>
  )
}

/** Compatibilidade: a marca antiga (carteira) foi substituída pelos degraus. */
export function WalletIcon({ size = 22 }: { size?: number }) {
  return <BrandMark size={size} />
}
