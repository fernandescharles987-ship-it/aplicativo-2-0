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
      <span className="splash-mark"><BrandMark size={44} /></span>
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
 * Logotipo: monograma FP desenhado por nós — a haste e a curva
 * superior formam o P de «Pessoais» e, com o traço lacre coral,
 * o F de «Finanças». O ponto lacre, como um selo/objetivo marcado,
 * liga a marca à faixa ativa do menu. Traços grossos e poucos
 * elementos para continuar reconhecível em tamanho pequeno;
 * usado no login, splash, menu, home e favicon.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="16" fill="#2a1445" />
      <rect x="0.75" y="0.75" width="62.5" height="62.5" rx="15.25" stroke="rgba(244,238,225,.22)" strokeWidth="1.5" />
      <path
        d="M20 50V14h17a9.5 9.5 0 0 1 0 19H20"
        stroke="#ffffff"
        strokeWidth="7.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M20 40h17" stroke="#cdbcf7" strokeWidth="6.8" strokeLinecap="round" />
      <circle cx="48" cy="48" r="4.6" fill="#e5486c" />
    </svg>
  )
}

/** Nome do produto na tipografia da marca. */
export function Wordmark({ className = 'wordmark' }: { className?: string }) {
  return (
    <strong className={className}>
      Finanças <span className="wordmark-light">Pessoais</span><span className="wordmark-dot">.</span>
    </strong>
  )
}

/** Compatibilidade: a marca antiga foi substituída pelo monograma FP. */
export function WalletIcon({ size = 22 }: { size?: number }) {
  return <BrandMark size={size} />
}
