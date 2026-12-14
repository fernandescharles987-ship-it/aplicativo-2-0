/**
 * Atualização da própria app: deteta versão nova publicada e
 * recarrega uma vez, sem a pessoa ter de fechar/abrir nem limpar
 * cache. O telemóvel (Safari) pode guardar o index.html antigo
 * durante minutos e continuar a correr código velho; comparar a
 * versão embutida neste bundle com o version.json publicado
 * (buscado sem cache) resolve isso.
 *
 * Proteção contra ciclo: se já recarregámos para aquela versão e
 * mesmo assim continua antiga (cache teimosa), não recarrega outra
 * vez nesta sessão — tenta de novo na próxima abertura.
 */

const TENTATIVA_KEY = 'aplicativo-2-0:versao-tentada'
const INTERVALO_MS = 2 * 60_000

let aVerificar = false

async function verificarVersao(): Promise<void> {
  if (aVerificar || document.visibilityState !== 'visible') return
  aVerificar = true
  try {
    const url = `${import.meta.env.BASE_URL}version.json?t=${Date.now()}`
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) return
    const body = (await res.json().catch(() => null)) as { version?: string } | null
    const publicada = body?.version
    if (!publicada || publicada === __APP_VERSION__) return
    let tentada: string | null = null
    try {
      tentada = window.sessionStorage.getItem(TENTATIVA_KEY)
      if (tentada === publicada) return
      window.sessionStorage.setItem(TENTATIVA_KEY, publicada)
    } catch {
      /* sem sessionStorage: recarrega na mesma, uma vez por verificação */
    }
    window.location.reload()
  } catch {
    /* sem internet ou version.json ausente: tenta outra vez depois */
  } finally {
    aVerificar = false
  }
}

/** Arranca a verificação: ao abrir, ao voltar à página e de 2 em 2 min. */
export function startVersionCheck(): void {
  if (import.meta.env.DEV) return
  void verificarVersao()
  window.setInterval(() => void verificarVersao(), INTERVALO_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void verificarVersao()
  })
  window.addEventListener('pageshow', () => void verificarVersao())
  window.addEventListener('online', () => void verificarVersao())
}
