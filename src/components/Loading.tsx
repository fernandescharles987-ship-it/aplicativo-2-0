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
 * Marca «Norte»: estrela de quatro pontas — o ponto de referência
 * para onde o dinheiro aponta. Desenhada por nós; usada no login,
 * splash, menu e favicon. Ponta norte em menta luminosa, resto em
 * branco quente, centro vazado.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M12 2.2c.55 5.1 1.7 7.6 4.1 9.8-2.4 2.2-3.55 4.7-4.1 9.8-.55-5.1-1.7-7.6-4.1-9.8 2.4-2.2 3.55-4.7 4.1-9.8Z" fill="#f4f7f2" />
      <path d="M12 2.2c.55 5.1 1.7 7.6 4.1 9.8H7.9c2.4-2.2 3.55-4.7 4.1-9.8Z" fill="#2ee6a8" />
      <path d="M2.2 12c5.1-.55 7.6-1.7 9.8-4.1 2.2 2.4 4.7 3.55 9.8 4.1-5.1.55-7.6 1.7-9.8 4.1C9.8 13.7 7.3 12.55 2.2 12Z" fill="#f4f7f2" fillOpacity=".82" />
      <circle cx="12" cy="12" r="1.35" fill="#0a0f0d" />
    </svg>
  )
}

/** Nome do produto na tipografia da marca. */
export function Wordmark({ className = 'wordmark' }: { className?: string }) {
  return <strong className={className}>Finanças Pessoais<span className="wordmark-dot" aria-hidden="true">.</span></strong>
}

/** Compatibilidade com chamadas antigas; usa a marca atual. */
export function WalletIcon({ size = 22 }: { size?: number }) {
  return <BrandMark size={size} />
}
