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
      <span className="splash-mark"><BrandMark size={33} /></span>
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
 * Marca: um «f» desenhado por nós num quadrado azul calmo de cantos
 * arredondados. Simples e reconhecível em tamanho pequeno; usada
 * no login, splash, menu e favicon.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <rect width="24" height="24" rx="6" fill="#6ea8fe" />
      <path
        d="M15.9 5.1c-2.9 0-4.7 1.9-4.7 4.9v1.5H8.5v3.1h2.7v6.3h3.5v-6.3h2.8l.5-3.1h-3.3V10c0-1 .6-1.6 1.7-1.6h1.7V5.3c-.6-.1-1.4-.2-2.2-.2Z"
        fill="#0d1f3c"
      />
    </svg>
  )
}

/** Nome do produto na tipografia da marca. */
export function Wordmark({ className = 'wordmark' }: { className?: string }) {
  return <strong className={className}>Finanças Pessoais<span className="wordmark-dot">.</span></strong>
}

/** Compatibilidade: a marca antiga foi substituída pelo «f». */
export function WalletIcon({ size = 22 }: { size?: number }) {
  return <BrandMark size={size} />
}
