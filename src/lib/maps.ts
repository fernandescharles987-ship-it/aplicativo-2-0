import type { CalEvent } from './calendar'

/**
 * Aba Mapas (pedido de Fernandes, 2026-12-16): eventos do Calendário
 * com local marcados no mapa, distância a partir da localização
 * atual e «Como chegar». Só lê os eventos existentes — não altera
 * dados nem regras de sincronização.
 *
 * Onde vive o local de um evento:
 * - Eventos vindos do Google Calendar trazem `local` (campo location).
 * - Eventos da app guardam o local nos detalhes, numa linha
 *   «Local: …» (o editor do Calendário tem campo próprio para isso),
 *   sem coluna nova na base de dados.
 * - Eventos antigos com detalhes curtos numa só linha são tentados
 *   como local (ex.: «EcoDrive, Casal de Cambra»); se a
 *   geocodificação não encontrar, ficam honestamente «sem local
 *   no mapa» — nunca se inventam coordenadas.
 */

export interface Coordenadas {
  lat: number
  lng: number
}

const LINHA_LOCAL = /^\s*local\s*:\s*(.+)$/im

/** Local escrito nos detalhes («Local: …»), ou '' se não houver. */
export function localDosDetalhes(detalhes: string): string {
  const m = detalhes.match(LINHA_LOCAL)
  return m ? m[1].trim() : ''
}

/** Detalhes sem a linha «Local: …» (para o editor mostrar à parte). */
export function detalhesSemLocal(detalhes: string): string {
  return detalhes.replace(LINHA_LOCAL, '').replace(/\n{3,}/g, '\n\n').trim()
}

/** Junta o local aos detalhes na linha «Local: …» (ou remove-a). */
export function detalhesComLocal(detalhes: string, local: string): string {
  const resto = detalhesSemLocal(detalhes)
  const limpo = local.trim()
  if (!limpo) return resto
  return resto ? `Local: ${limpo}\n${resto}` : `Local: ${limpo}`
}

/**
 * Local candidato de um evento para marcar no mapa, ou '' quando o
 * evento não tem local identificável.
 */
export function localDoEvento(ev: CalEvent): string {
  if (ev.local?.trim()) return ev.local.trim()
  const dosDetalhes = localDosDetalhes(ev.detalhes)
  if (dosDetalhes) return dosDetalhes
  // Eventos antigos: detalhes curtos numa só linha costumam ser o
  // sítio («EcoDrive, Casal de Cambra»). Notas longas não são local.
  const texto = ev.detalhes.trim()
  if (texto && !texto.includes('\n') && texto.length <= 90) return texto
  return ''
}

/**
 * O mesmo compromisso pode existir duas vezes: criado na app e
 * vindo do Google Calendar (ex.: as aulas verdes). Na aba Mapas
 * mostra-se uma só vez — a cópia com local, se houver — sem tocar
 * nos dados do Calendário. Só junta cópias de origens diferentes
 * no mesmo horário exato; eventos distintos ficam todos.
 */
export function semDuplicadosParaMapa(eventos: CalEvent[]): CalEvent[] {
  const grupos = new Map<string, CalEvent[]>()
  for (const ev of eventos) {
    const chave = `${ev.data_inicio}|${ev.data_fim}`
    const grupo = grupos.get(chave)
    if (grupo) grupo.push(ev)
    else grupos.set(chave, [ev])
  }
  const resultado: CalEvent[] = []
  for (const grupo of grupos.values()) {
    const origens = new Set(grupo.map((ev) => ev.origem ?? 'app'))
    if (grupo.length === 1 || origens.size === 1) {
      resultado.push(...grupo)
      continue
    }
    const melhor =
      grupo.find((ev) => localDoEvento(ev)) ??
      grupo.find((ev) => ev.origem === 'google') ??
      grupo[0]
    resultado.push(melhor)
  }
  return resultado.sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
}

/**
 * Variantes a tentar na geocodificação, da mais fiel à mais simples.
 * O Nominatim não encontra nomes de negócio que não estejam no
 * OpenStreetMap («EcoDrive, Casal de Cambra» devolve vazio), mas
 * encontra a morada: se depois do nome houver morada com número,
 * tenta-se só a morada. Nunca se troca o local por outro sítio.
 */
export function variantesGeocodificacao(local: string): string[] {
  const limpo = local.trim()
  if (!limpo) return []
  const variantes = [limpo]
  const segmentos = limpo.split(',').map((s) => s.trim()).filter(Boolean)
  if (segmentos.length > 1) {
    const resto = segmentos.slice(1).join(', ')
    if (/\d/.test(resto)) variantes.push(resto)
  }
  if (!/portugal/i.test(limpo)) variantes.push(`${limpo}, Portugal`)
  return [...new Set(variantes)]
}

/* ================= Distância (linha reta) ================= */

const RAIO_TERRA_M = 6_371_000

/** Distância em linha reta entre dois pontos, em metros (Haversine). */
export function distanciaMetros(a: Coordenadas, b: Coordenadas): number {
  const rad = (graus: number) => (graus * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * RAIO_TERRA_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** «350 m», «1,2 km», «12 km» — formato pt-PT. */
export function formatarDistancia(metros: number): string {
  if (!Number.isFinite(metros) || metros < 0) return ''
  if (metros < 1000) return `${Math.round(metros / 10) * 10} m`
  const km = metros / 1000
  const texto = km < 10 ? km.toFixed(1).replace('.', ',') : String(Math.round(km))
  return `${texto} km`
}

/** Perto/longe em palavras simples, para ele perceber de relance. */
export function rotuloProximidade(metros: number): string {
  if (metros < 500) return 'muito perto'
  if (metros < 2000) return 'perto'
  if (metros < 10000) return 'a alguma distância'
  return 'longe'
}

/* ================= «Como chegar» (navegação real) ================= */

/** Direções no Apple Maps (app de mapas do iPhone). */
export function urlAppleMaps(destino: Coordenadas, nome: string): string {
  const params = new URLSearchParams({
    daddr: `${destino.lat},${destino.lng}`,
    q: nome,
  })
  return `https://maps.apple.com/?${params.toString()}`
}

/** Direções no Google Maps. */
export function urlGoogleMaps(destino: Coordenadas): string {
  const params = new URLSearchParams({
    api: '1',
    destination: `${destino.lat},${destino.lng}`,
  })
  return `https://www.google.com/maps/dir/?${params.toString()}`
}

/* ================= Rota pelas ruas (OSRM/OpenStreetMap) =================
 * Pedido de Fernandes, 2026-12-17: «O maps não mostra rotas».
 * A rota é calculada pelo serviço público OSRM sobre dados
 * OpenStreetMap (servidor FOSSGIS, gratuito, sem chave nem cartão):
 * routed-foot para ir a pé e routed-car para ir de carro. Se o
 * serviço falhar, devolve-se null e a página avisa com clareza,
 * mantendo «Como chegar» — nunca se inventa uma rota. */

export type ModoRota = 'pe' | 'carro'

export interface Rota {
  /** Pontos da rota pelas ruas, da origem ao destino. */
  pontos: Coordenadas[]
  /** Distância da rota em metros (pelas ruas, não em linha reta). */
  distanciaM: number
  /** Duração estimada em segundos. */
  duracaoS: number
}

const SERVIDOR_ROTA: Record<ModoRota, string> = {
  pe: 'https://routing.openstreetmap.de/routed-foot',
  carro: 'https://routing.openstreetmap.de/routed-car',
}

/** URL do pedido de rota OSRM (coordenadas em lng,lat, como o OSRM pede). */
export function urlRotaOsrm(origem: Coordenadas, destino: Coordenadas, modo: ModoRota): string {
  const pontos = `${origem.lng},${origem.lat};${destino.lng},${destino.lat}`
  return `${SERVIDOR_ROTA[modo]}/route/v1/driving/${pontos}?overview=full&geometries=geojson`
}

/**
 * Interpreta a resposta do OSRM. Devolve null se não houver rota
 * válida (sem rota, geometria vazia ou números inválidos).
 */
export function interpretarRespostaRota(dados: unknown): Rota | null {
  if (!dados || typeof dados !== 'object') return null
  const resposta = dados as {
    code?: string
    routes?: {
      distance?: number
      duration?: number
      geometry?: { coordinates?: [number, number][] }
    }[]
  }
  if (resposta.code !== 'Ok') return null
  const rota = resposta.routes?.[0]
  const coordenadas = rota?.geometry?.coordinates
  if (!rota || !Array.isArray(coordenadas) || coordenadas.length < 2) return null
  const pontos: Coordenadas[] = []
  for (const par of coordenadas) {
    const lng = Number(par?.[0])
    const lat = Number(par?.[1])
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    pontos.push({ lat, lng })
  }
  const distanciaM = Number(rota.distance)
  const duracaoS = Number(rota.duration)
  if (!Number.isFinite(distanciaM) || distanciaM < 0) return null
  if (!Number.isFinite(duracaoS) || duracaoS < 0) return null
  return { pontos, distanciaM, duracaoS }
}

/** Rota pelas ruas da origem ao destino; null se o serviço falhar. */
export async function obterRota(
  origem: Coordenadas,
  destino: Coordenadas,
  modo: ModoRota,
): Promise<Rota | null> {
  const controlo = new AbortController()
  const limite = window.setTimeout(() => controlo.abort(), 15000)
  try {
    const resposta = await fetch(urlRotaOsrm(origem, destino, modo), {
      headers: { Accept: 'application/json' },
      signal: controlo.signal,
    })
    if (!resposta.ok) return null
    return interpretarRespostaRota(await resposta.json().catch(() => null))
  } catch {
    return null
  } finally {
    window.clearTimeout(limite)
  }
}

/** «12 min», «1 h 05 min» — duração estimada da rota, pt-PT. */
export function formatarDuracao(segundos: number): string {
  if (!Number.isFinite(segundos) || segundos < 0) return ''
  const minutos = Math.max(1, Math.round(segundos / 60))
  if (minutos < 60) return `${minutos} min`
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  return resto === 0 ? `${horas} h` : `${horas} h ${String(resto).padStart(2, '0')} min`
}

/* ================= Geocodificação (Nominatim/OSM, com cache) ================= */

const CACHE_KEY = 'aplicativo-2-0:mapas-geocodificacao-v2'
const CACHE_KEY_ANTIGA = 'aplicativo-2-0:mapas-geocodificacao'
/** Nominatim pede no máximo 1 pedido/segundo: espaçamos os pedidos. */
const INTERVALO_MS = 1100
/**
 * Limite por pedido ao Nominatim. Sem isto, um pedido pendurado na
 * rede móvel deixava a aba presa em «A procurar os locais no mapa…»
 * para sempre (visto por Fernandes em 2026-12-17). Com limite, cada
 * variante resolve ou falha em segundos e a página chega sempre a
 * um estado final: pino, «não encontrado» ou aviso de falha.
 */
const LIMITE_PEDIDO_MS = 8000

type CacheGeocodificacao = Record<string, Coordenadas | null>

/**
 * Da cache antiga só se aproveitam coordenadas encontradas. Os
 * «não encontrado» antigos podem ter sido falhas de rede guardadas
 * por engano, que condenavam o local para sempre; esses tentam-se
 * outra vez.
 */
export function limparCacheAntiga(cache: CacheGeocodificacao): CacheGeocodificacao {
  const limpa: CacheGeocodificacao = {}
  for (const [chave, coords] of Object.entries(cache)) {
    if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
      limpa[chave] = coords
    }
  }
  return limpa
}

function lerCache(): CacheGeocodificacao {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as CacheGeocodificacao
      return parsed && typeof parsed === 'object' ? parsed : {}
    }
    const antiga = window.localStorage.getItem(CACHE_KEY_ANTIGA)
    if (antiga) {
      const parsed = JSON.parse(antiga) as CacheGeocodificacao
      const migrada = limparCacheAntiga(
        parsed && typeof parsed === 'object' ? parsed : {},
      )
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(migrada))
      window.localStorage.removeItem(CACHE_KEY_ANTIGA)
      return migrada
    }
    return {}
  } catch {
    return {}
  }
}

function gravarCache(cache: CacheGeocodificacao): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    /* sem espaço/permissão: geocodifica outra vez na próxima abertura */
  }
}

function chaveCache(local: string): string {
  return local.trim().toLowerCase().replace(/\s+/g, ' ')
}

let ultimoPedido = 0
let fila: Promise<unknown> = Promise.resolve()
/** Pedidos em curso por local: chamadas repetidas partilham o mesmo. */
const emCurso = new Map<string, Promise<ResultadoGeocodificacao>>()

/**
 * Resultado de geocodificar um local. «erro» é falha passageira
 * (rede, limite de tempo, serviço ocupado): não fica em cache e a
 * página avisa que pode tentar outra vez. «nao-encontrado» é
 * definitivo: o Nominatim respondeu e não conhece o local.
 */
export type ResultadoGeocodificacao =
  | { tipo: 'encontrado'; coords: Coordenadas }
  | { tipo: 'nao-encontrado' }
  | { tipo: 'erro' }

/** Interpreta a resposta do Nominatim sem inventar coordenadas. */
export function interpretarRespostaNominatim(
  httpOk: boolean,
  dados: unknown,
): ResultadoGeocodificacao {
  if (!httpOk) return { tipo: 'erro' }
  if (!Array.isArray(dados)) return { tipo: 'erro' }
  const primeiro = dados[0] as { lat?: string; lon?: string } | undefined
  if (!primeiro) return { tipo: 'nao-encontrado' }
  const lat = Number(primeiro.lat)
  const lng = Number(primeiro.lon)
  return Number.isFinite(lat) && Number.isFinite(lng)
    ? { tipo: 'encontrado', coords: { lat, lng } }
    : { tipo: 'erro' }
}

/**
 * Coordenadas de um local via Nominatim (OpenStreetMap), com cache
 * local para não repetir pedidos e limite de tempo por pedido —
 * resolve sempre, nunca fica pendurado. Só «encontrado» e
 * «nao-encontrado» definitivo ficam em cache; falhas passageiras
 * tentam-se outra vez na próxima abertura/atualização.
 */
export function geocodificar(local: string): Promise<ResultadoGeocodificacao> {
  const chave = chaveCache(local)
  if (!chave) return Promise.resolve({ tipo: 'nao-encontrado' })
  const cache = lerCache()
  if (chave in cache) {
    const coords = cache[chave]
    return Promise.resolve(
      coords ? { tipo: 'encontrado', coords } : { tipo: 'nao-encontrado' },
    )
  }
  const existente = emCurso.get(chave)
  if (existente) return existente

  const pedir = async (consulta: string): Promise<ResultadoGeocodificacao> => {
    const espera = ultimoPedido + INTERVALO_MS - Date.now()
    if (espera > 0) await new Promise((r) => setTimeout(r, espera))
    ultimoPedido = Date.now()
    const params = new URLSearchParams({
      q: consulta,
      format: 'jsonv2',
      limit: '1',
      'accept-language': 'pt',
    })
    const controlo = new AbortController()
    const limite = window.setTimeout(() => controlo.abort(), LIMITE_PEDIDO_MS)
    try {
      const resposta = await fetch(
        `https://nominatim.openstreetmap.org/search?${params.toString()}`,
        { headers: { Accept: 'application/json' }, signal: controlo.signal },
      )
      if (!resposta.ok) return { tipo: 'erro' }
      return interpretarRespostaNominatim(
        true,
        await resposta.json().catch(() => null),
      )
    } catch {
      // Rede em baixo ou limite de tempo: falha passageira.
      return { tipo: 'erro' }
    } finally {
      window.clearTimeout(limite)
    }
  }

  const tarefa = async (): Promise<ResultadoGeocodificacao> => {
    let houveErro = false
    for (const variante of variantesGeocodificacao(local)) {
      const resultado = await pedir(variante)
      if (resultado.tipo === 'encontrado') {
        const atual = lerCache()
        atual[chave] = resultado.coords
        gravarCache(atual)
        return resultado
      }
      if (resultado.tipo === 'erro') houveErro = true
    }
    if (houveErro) return { tipo: 'erro' }
    const atual = lerCache()
    atual[chave] = null
    gravarCache(atual)
    return { tipo: 'nao-encontrado' }
  }

  // Pedidos em fila, um de cada vez, respeitando o intervalo.
  const resultado = fila.then(tarefa, tarefa)
  fila = resultado.catch(() => null)
  emCurso.set(chave, resultado)
  void resultado.finally(() => emCurso.delete(chave))
  return resultado
}
