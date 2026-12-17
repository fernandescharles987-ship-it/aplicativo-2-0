/**
 * Atualização da própria app: deteta versão nova publicada e
 * recarrega, sem a pessoa ter de fechar/abrir nem limpar cache.
 * O telemóvel (Safari) pode guardar o index.html antigo durante
 * minutos e continuar a correr código velho; comparar a versão
 * embutida neste bundle com o version.json publicado (buscado sem
 * cache) resolve isso.
 *
 * O recarregamento vai com um parâmetro anti-cache no URL: um
 * reload normal pode ser servido do cache HTTP (o GitHub Pages
 * manda guardar o index.html por minutos) e trazer outra vez o
 * código velho. Foi o que aconteceu em 2026-12-17: a correção dos
 * Mapas estava publicada, mas o telemóvel continuava no bundle
 * anterior — e a proteção anti-ciclo antiga, que só tentava uma
 * vez por sessão, impedia nova tentativa.
 *
 * Proteção contra ciclo: para a mesma versão, só se volta a
 * recarregar passados alguns minutos; se a publicação ainda não
 * propagou, tenta-se outra vez mais tarde em vez de desistir.
 */

const TENTATIVA_KEY = 'aplicativo-2-0:versao-tentada'
const INTERVALO_MS = 60_000
const ESPERA_ENTRE_TENTATIVAS_MS = 3 * 60_000

let aVerificar = false

interface Tentativa {
  versao: string
  quando: number
}

function lerTentativa(): Tentativa | null {
  try {
    const raw = window.sessionStorage.getItem(TENTATIVA_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Tentativa
    return typeof parsed?.versao === 'string' &&
      typeof parsed?.quando === 'number'
      ? parsed
      : null
  } catch {
    return null
  }
}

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
    const tentativa = lerTentativa()
    if (
      tentativa?.versao === publicada &&
      Date.now() - tentativa.quando < ESPERA_ENTRE_TENTATIVAS_MS
    ) {
      return
    }
    try {
      window.sessionStorage.setItem(
        TENTATIVA_KEY,
        JSON.stringify({ versao: publicada, quando: Date.now() }),
      )
    } catch {
      /* sem sessionStorage: recarrega na mesma */
    }
    // URL com parâmetro novo = pedido novo, fora do cache HTTP.
    // Mantém o hash (ex.: regresso de login/recuperação).
    const destino = `${window.location.pathname}?v=${encodeURIComponent(publicada)}&t=${Date.now()}${window.location.hash}`
    window.location.replace(destino)
  } catch {
    /* sem internet ou version.json ausente: tenta outra vez depois */
  } finally {
    aVerificar = false
  }
}

/** Arranca a verificação: ao abrir, ao voltar à página e de minuto a minuto. */
export function startVersionCheck(): void {
  if (import.meta.env.DEV) return
  void verificarVersao()
  window.setInterval(() => void verificarVersao(), INTERVALO_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void verificarVersao()
  })
  window.addEventListener('pageshow', () => void verificarVersao())
  window.addEventListener('online', () => void verificarVersao())
  window.addEventListener('focus', () => void verificarVersao())
}
