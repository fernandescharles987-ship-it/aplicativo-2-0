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
 * Logotipo novo (pedido de Fernandes, 2026-12-21; substitui o
 * monograma FP, guardado em docs/logotipo-fp-antigo.svg e na
 * branch logotipo-fp-2026-12-21): três barras a subir — guardar
 * e crescer — em lilás, branco e violeta sobre beringela, com o
 * ponto coral do objetivo marcado por cima da barra mais alta.
 * Desenho próprio, poucos elementos e traços grossos para se
 * reconhecer no telemóvel; usado no login, splash, menu, home,
 * perfil e favicon.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  const lado = Math.round(size * 0.94)
  return (
    <svg width={lado} height={lado} viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="16" fill="#2a1445" />
      <rect x="0.75" y="0.75" width="62.5" height="62.5" rx="15.25" stroke="rgba(244,238,225,.22)" strokeWidth="1.5" />
      <rect x="13" y="36" width="9" height="15" rx="4.5" fill="#cdbcf7" />
      <rect x="27.5" y="27" width="9" height="24" rx="4.5" fill="#ffffff" />
      <rect x="42" y="18" width="9" height="33" rx="4.5" fill="#8b5cf6" />
      <circle cx="46.5" cy="10.5" r="4.4" fill="#e5486c" />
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

/** Compatibilidade: a marca antiga foi substituída pelo logótipo atual. */
export function WalletIcon({ size = 22 }: { size?: number }) {
  return <BrandMark size={size} />
}
