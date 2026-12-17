import { useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { fetchEvents, type CalEvent } from '../lib/calendar'
import { fetchGoogleEvents, getStoredGoogleToken } from '../lib/googleCalendar'
import {
  coordenadasEmCache,
  distanciaMetros,
  formatarDistancia,
  formatarDuracao,
  geocodificar,
  localDoEvento,
  obterRota,
  rotuloProximidade,
  semDuplicadosParaMapa,
  urlAppleMaps,
  urlGoogleMaps,
  type Coordenadas,
  type ModoRota,
  type Rota,
} from '../lib/maps'
import { Spinner } from '../components/Loading'

interface Props {
  user: User
  onOpenMenu: () => void
}

interface EventoNoMapa {
  ev: CalEvent
  local: string
  coords: Coordenadas | null | 'a-procurar' | 'erro' | 'adiado'
  distancia: number | null
}

type EstadoLocalizacao = 'idle' | 'a-pedir' | 'ok' | 'recusada' | 'indisponivel'

interface EstadoRota {
  chave: string
  estado: 'a-calcular' | 'ok' | 'erro'
  rota: Rota | null
}

const CENTRO_PADRAO: Coordenadas = { lat: 38.7223, lng: -9.1393 } // Lisboa

function formatarQuando(ev: CalEvent): string {
  const inicio = new Date(ev.data_inicio)
  const data = new Intl.DateTimeFormat('pt-PT', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(inicio)
  if (ev.todo_dia) return `${data} · todo o dia`
  const hora = new Intl.DateTimeFormat('pt-PT', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(inicio)
  return `${data} · ${hora}`
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Aba Mapas (pedido de Fernandes, 2026-12-16): eventos do Calendário
 * com local marcados no mapa (Leaflet + OpenStreetMap, gratuito),
 * distância em linha reta a partir da localização atual dele (só
 * com permissão), rota real pelas ruas desenhada no mapa (OSRM
 * gratuito, a pé ou de carro; pedido de 2026-12-17: «O maps não
 * mostra rotas») e «Como chegar» para a app de mapas do telefone.
 * Só lê os eventos existentes.
 */
export default function MapsPage({ user, onOpenMenu }: Props) {
  const [events, setEvents] = useState<CalEvent[] | null>(null)
  const [erro, setErro] = useState('')
  const [coordsPorLocal, setCoordsPorLocal] = useState<
    Record<string, Coordenadas | null | 'a-procurar' | 'erro' | 'adiado'>
  >({})
  const [minhaPosicao, setMinhaPosicao] = useState<Coordenadas | null>(null)
  const [estadoLocalizacao, setEstadoLocalizacao] = useState<EstadoLocalizacao>('idle')
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null)
  const [recarregar, setRecarregar] = useState(0)
  const [modoRota, setModoRota] = useState<ModoRota>('pe')
  const [estadoRota, setEstadoRota] = useState<EstadoRota | null>(null)

  const mapaRef = useRef<HTMLDivElement | null>(null)
  const mapaObjRef = useRef<L.Map | null>(null)
  const camadaRef = useRef<L.LayerGroup | null>(null)
  const jaEnquadrouRef = useRef(false)
  const rotaEnquadradaRef = useRef('')
  const watchRef = useRef<number | null>(null)

  /* ---------- Eventos (app + Google ligado, sem duplicados) ---------- */
  useEffect(() => {
    let active = true
    setEvents(null)
    setErro('')
    const agora = new Date()
    const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())
    const limite = new Date(inicioHoje.getTime() + 180 * 24 * 60 * 60 * 1000)

    async function carregar() {
      const { events: daApp } = await fetchEvents(user)
      let todos = daApp
      const token = getStoredGoogleToken(user.id)
      if (token) {
        try {
          const doGoogle = await fetchGoogleEvents(
            user.id,
            token,
            new Date(inicioHoje.getTime() - 7 * 24 * 60 * 60 * 1000),
            limite,
          )
          const sincronizados = new Set(
            daApp.map((ev) => ev.google_event_id).filter((id): id is string => Boolean(id)),
          )
          todos = [
            ...daApp,
            ...doGoogle.filter((ev) => !sincronizados.has(ev.google_event_id ?? '')),
          ]
        } catch {
          /* Google indisponível: os eventos da app chegam para o mapa */
        }
      }
      if (!active) return
      const proximos = todos
        .filter(
          (ev) =>
            new Date(ev.data_fim) >= inicioHoje && new Date(ev.data_inicio) <= limite,
        )
        .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
      setEvents(proximos)
    }

    carregar().catch(() => {
      if (active) {
        setEvents([])
        setErro('Não foi possível ler os eventos do calendário. Tenta outra vez.')
      }
    })
    return () => {
      active = false
    }
  }, [user, recarregar])

  /* ---------- Geocodificação dos locais (com cache) ---------- */
  const eventosMapa = useMemo(
    () => (events ? semDuplicadosParaMapa(events) : []),
    [events],
  )

  const locaisUnicos = useMemo(() => {
    return [...new Set(eventosMapa.map(localDoEvento).filter(Boolean))]
  }, [eventosMapa])

  useEffect(() => {
    let active = true
    // Pinos já conhecidos (cache) entram no mesmo instante, sem
    // esperar por pedidos. Só se procuram os primeiros locais dos
    // eventos mais próximos por abertura — uma lista enorme de
    // locais não pode deixar a aba minutos «a procurar» nem abusar
    // do serviço gratuito; os restantes ficam assinalados. Dez
    // locais, com arranques espaçados de ~1 s, resolvem em segundos;
    // 25 podiam levar perto de um minuto de fila (2026-12-17).
    const MAX_LOCAIS_POR_ABERTURA = 10
    let aProcurarNovos = 0
    for (const local of locaisUnicos) {
      const emCache = coordenadasEmCache(local)
      if (emCache !== undefined) {
        setCoordsPorLocal((atual) =>
          local in atual && atual[local] !== 'a-procurar'
            ? atual
            : { ...atual, [local]: emCache },
        )
        continue
      }
      if (aProcurarNovos >= MAX_LOCAIS_POR_ABERTURA) {
        setCoordsPorLocal((atual) =>
          local in atual ? atual : { ...atual, [local]: 'adiado' },
        )
        continue
      }
      aProcurarNovos++
      setCoordsPorLocal((atual) =>
        local in atual && atual[local] !== 'adiado' && atual[local] !== 'erro'
          ? atual
          : { ...atual, [local]: 'a-procurar' },
      )
      geocodificar(local).then((resultado) => {
        if (!active) return
        setCoordsPorLocal((atual) => ({
          ...atual,
          [local]:
            resultado.tipo === 'encontrado'
              ? resultado.coords
              : resultado.tipo === 'erro'
                ? 'erro'
                : null,
        }))
      })
    }
    // Prazo final da aba: aconteça o que acontecer à rede, passados
    // 25 s nada fica em «A procurar os locais» — o que ainda não
    // resolveu passa a aviso de falha com botão de atualizar. Se a
    // procura terminar depois, o resultado entra na mesma e
    // substitui o aviso.
    const prazoFinal = window.setTimeout(() => {
      if (!active) return
      setCoordsPorLocal((atual) => {
        if (!Object.values(atual).includes('a-procurar')) return atual
        return Object.fromEntries(
          Object.entries(atual).map(([local, coords]) => [
            local,
            coords === 'a-procurar' ? 'erro' : coords,
          ]),
        )
      })
    }, 25_000)
    return () => {
      active = false
      window.clearTimeout(prazoFinal)
    }
  }, [locaisUnicos, recarregar])

  const itens: EventoNoMapa[] = useMemo(() => {
    if (!events) return []
    return eventosMapa.map((ev) => {
      const local = localDoEvento(ev)
      const coords = local ? (coordsPorLocal[local] ?? 'a-procurar') : null
      const distancia =
        minhaPosicao && coords && typeof coords === 'object'
          ? distanciaMetros(minhaPosicao, coords)
          : null
      return { ev, local, coords, distancia }
    })
  }, [events, eventosMapa, coordsPorLocal, minhaPosicao])

  const noMapa = useMemo(() => {
    const comPino = itens.filter(
      (item): item is EventoNoMapa & { coords: Coordenadas } =>
        item.coords !== null && typeof item.coords === 'object',
    )
    // Com localização, do mais perto para o mais longe.
    if (minhaPosicao) {
      return [...comPino].sort(
        (a, b) => (a.distancia ?? Infinity) - (b.distancia ?? Infinity),
      )
    }
    return comPino
  }, [itens, minhaPosicao])

  const semLocal = itens.filter(
    (item) => item.coords === null && item.local === '',
  )
  const naoEncontrados = itens.filter(
    (item) => item.coords === null && item.local !== '',
  )
  const falhados = itens.filter((item) => item.coords === 'erro')
  const adiados = itens.filter((item) => item.coords === 'adiado')
  const aProcurar = itens.some((item) => item.coords === 'a-procurar')
  const locaisPorProcurar = new Set(
    itens.filter((item) => item.coords === 'a-procurar').map((item) => item.local),
  ).size
  const selecionado = noMapa.find((item) => item.ev.id === selecionadoId) ?? null

  /* ---------- Rota pelas ruas até ao local escolhido ---------- */
  // Com localização e sem escolha, a rota vai para o local mais perto,
  // para ele a ver logo sem mais toques.
  useEffect(() => {
    if (minhaPosicao && !selecionadoId && noMapa.length > 0) {
      setSelecionadoId(noMapa[0].ev.id)
    }
  }, [minhaPosicao, selecionadoId, noMapa])

  // Origem arredondada (~10 m): a rota só se recalcula quando ele se
  // mexe de verdade, não a cada atualização do GPS.
  const chaveRota =
    selecionado && minhaPosicao
      ? [
          selecionado.ev.id,
          modoRota,
          minhaPosicao.lat.toFixed(4),
          minhaPosicao.lng.toFixed(4),
          selecionado.coords.lat.toFixed(5),
          selecionado.coords.lng.toFixed(5),
        ].join('|')
      : ''

  useEffect(() => {
    if (!chaveRota || !selecionado || !minhaPosicao) {
      setEstadoRota(null)
      return
    }
    let active = true
    setEstadoRota({ chave: chaveRota, estado: 'a-calcular', rota: null })
    obterRota(minhaPosicao, selecionado.coords, modoRota).then((rota) => {
      if (!active) return
      setEstadoRota({
        chave: chaveRota,
        estado: rota ? 'ok' : 'erro',
        rota,
      })
    })
    return () => {
      active = false
    }
    // selecionado/minhaPosicao entram pela chaveRota arredondada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveRota])

  const rotaAtual =
    estadoRota && estadoRota.chave === chaveRota ? estadoRota : null

  /* ---------- Mapa Leaflet ---------- */
  useEffect(() => {
    if (!mapaRef.current || mapaObjRef.current) return
    const mapa = L.map(mapaRef.current, { zoomControl: true }).setView(
      [CENTRO_PADRAO.lat, CENTRO_PADRAO.lng],
      11,
    )
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Rotas OSRM',
    }).addTo(mapa)
    camadaRef.current = L.layerGroup().addTo(mapa)
    mapaObjRef.current = mapa
    // O contentor pode mudar de tamanho ao abrir a aba.
    window.setTimeout(() => mapa.invalidateSize(), 60)
    return () => {
      mapa.remove()
      mapaObjRef.current = null
      camadaRef.current = null
    }
  }, [])

  useEffect(() => {
    const mapa = mapaObjRef.current
    const camada = camadaRef.current
    if (!mapa || !camada) return
    camada.clearLayers()

    const pontos: L.LatLngExpression[] = []

    if (minhaPosicao) {
      pontos.push([minhaPosicao.lat, minhaPosicao.lng])
      L.marker([minhaPosicao.lat, minhaPosicao.lng], {
        icon: L.divIcon({
          className: '',
          html: '<span class="maps-pin-eu"></span>',
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        }),
        title: 'A tua localização',
      })
        .bindPopup('<strong>Estás aqui</strong>')
        .addTo(camada)
    }

    for (const item of noMapa) {
      pontos.push([item.coords.lat, item.coords.lng])
      const ativo = item.ev.id === selecionadoId
      const distanciaTexto =
        item.distancia !== null
          ? `<br>${escaparHtml(formatarDistancia(item.distancia))} em linha reta (${escaparHtml(rotuloProximidade(item.distancia))})`
          : ''
      const marcador = L.marker([item.coords.lat, item.coords.lng], {
        icon: L.divIcon({
          className: '',
          html: `<span class="maps-pin${ativo ? ' maps-pin-ativo' : ''}"></span>`,
          iconSize: [26, 26],
          iconAnchor: [13, 24],
        }),
        title: item.ev.titulo,
      })
        .bindPopup(
          `<strong>${escaparHtml(item.ev.titulo)}</strong><br>` +
            `${escaparHtml(formatarQuando(item.ev))}<br>` +
            `${escaparHtml(item.local)}${distanciaTexto}`,
        )
        .addTo(camada)
      marcador.on('click', () => setSelecionadoId(item.ev.id))
      if (ativo) marcador.openPopup()
    }

    // Rota real pelas ruas até ao local escolhido. Enquanto calcula
    // (ou se falhar), fica a linha reta a tracejado, assinalada como tal.
    if (selecionado && minhaPosicao) {
      if (rotaAtual?.estado === 'ok' && rotaAtual.rota) {
        const linhaRota = rotaAtual.rota.pontos.map(
          (p): L.LatLngExpression => [p.lat, p.lng],
        )
        L.polyline(linhaRota, { color: '#fffdf6', weight: 9, opacity: 0.9 }).addTo(camada)
        L.polyline(linhaRota, { color: '#c94f26', weight: 5, opacity: 0.95 }).addTo(camada)
        if (rotaEnquadradaRef.current !== rotaAtual.chave) {
          rotaEnquadradaRef.current = rotaAtual.chave
          jaEnquadrouRef.current = true
          mapa.fitBounds(L.latLngBounds(linhaRota), { padding: [36, 36] })
        }
      } else {
        L.polyline(
          [
            [minhaPosicao.lat, minhaPosicao.lng],
            [selecionado.coords.lat, selecionado.coords.lng],
          ],
          { color: '#c94f26', weight: 3, dashArray: '6 8', opacity: 0.7 },
        ).addTo(camada)
      }
    }

    if (!jaEnquadrouRef.current && pontos.length > 0) {
      jaEnquadrouRef.current = true
      if (pontos.length === 1) mapa.setView(pontos[0], 14)
      else mapa.fitBounds(L.latLngBounds(pontos), { padding: [36, 36] })
    }
  }, [noMapa, minhaPosicao, selecionadoId, selecionado, rotaAtual])

  /* ---------- Localização atual (só com permissão dele) ---------- */
  function pedirLocalizacao() {
    if (!('geolocation' in navigator)) {
      setEstadoLocalizacao('indisponivel')
      return
    }
    setEstadoLocalizacao('a-pedir')
    const aoReceber = (pos: GeolocationPosition) => {
      setMinhaPosicao({ lat: pos.coords.latitude, lng: pos.coords.longitude })
      setEstadoLocalizacao('ok')
    }
    const aoFalhar = (err: GeolocationPositionError) => {
      setEstadoLocalizacao(err.code === err.PERMISSION_DENIED ? 'recusada' : 'indisponivel')
    }
    navigator.geolocation.getCurrentPosition(aoReceber, aoFalhar, {
      enableHighAccuracy: true,
      timeout: 15000,
    })
    if (watchRef.current === null) {
      watchRef.current = navigator.geolocation.watchPosition(aoReceber, aoFalhar, {
        enableHighAccuracy: true,
        maximumAge: 30000,
      })
    }
  }

  useEffect(
    () => () => {
      if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current)
    },
    [],
  )

  function verNoMapa(item: EventoNoMapa & { coords: Coordenadas }) {
    setSelecionadoId(item.ev.id)
    mapaObjRef.current?.flyTo([item.coords.lat, item.coords.lng], 15, { duration: 0.7 })
    mapaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function centrarEmMim() {
    if (!minhaPosicao) return
    mapaObjRef.current?.flyTo([minhaPosicao.lat, minhaPosicao.lng], 15, { duration: 0.7 })
  }

  return (
    <div className="maps-page">
      <header className="maps-header">
        <button type="button" className="gcal-icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <h1>Mapas</h1>
        <button
          type="button"
          className="gcal-icon-btn maps-header-refresh"
          aria-label="Atualizar eventos"
          onClick={() => {
            jaEnquadrouRef.current = false
            // Locais falhados ou por procurar tentam-se outra vez;
            // os pinos já encontrados ficam.
            setCoordsPorLocal((atual) =>
              Object.fromEntries(
                Object.entries(atual).filter(
                  ([, coords]) => coords !== null && typeof coords === 'object',
                ),
              ),
            )
            setRecarregar((v) => v + 1)
          }}
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 12a8 8 0 1 1-2.3-5.6" />
            <path d="M20 3v5h-5" />
          </svg>
        </button>
      </header>

      <div className="maps-map-wrap">
        <div ref={mapaRef} className="maps-map" aria-label="Mapa dos locais dos eventos" />
        {estadoLocalizacao === 'ok' && minhaPosicao ? (
          <button type="button" className="maps-locate-btn" onClick={centrarEmMim}>
            ◎ Estás aqui
          </button>
        ) : (
          <button
            type="button"
            className="maps-locate-btn"
            onClick={pedirLocalizacao}
            disabled={estadoLocalizacao === 'a-pedir'}
          >
            {estadoLocalizacao === 'a-pedir' ? 'A localizar…' : '◎ Usar a minha localização'}
          </button>
        )}
      </div>

      <main className="maps-main">
        {estadoLocalizacao === 'recusada' && (
          <p className="maps-note" role="status">
            Localização recusada: o mapa funciona na mesma, mas sem distâncias.
            Para autorizares, vai às definições do navegador/telefone e permite a
            localização para este site.
          </p>
        )}
        {estadoLocalizacao === 'indisponivel' && (
          <p className="maps-note" role="status">
            Não foi possível obter a tua localização agora. O mapa e os pinos
            funcionam na mesma, sem distâncias.
          </p>
        )}
        {minhaPosicao && (
          <p className="maps-note">
            A rota pelas ruas até ao local escolhido aparece desenhada no
            mapa. As distâncias nos cartões são em linha reta, do local mais
            perto para o mais longe.
          </p>
        )}
        {erro && <p className="error" role="alert">{erro}</p>}

        {events === null ? (
          <div className="gcal-loading" role="status" aria-label="A ler os eventos…">
            <Spinner label="A ler os eventos…" />
            <span>A ler os eventos do calendário…</span>
          </div>
        ) : (
          <>
            {aProcurar && (
              <p className="maps-note" role="status">
                {noMapa.length > 0
                  ? `A procurar mais locais no mapa… (faltam ${locaisPorProcurar}) Os pinos já encontrados estão no mapa.`
                  : `A procurar os locais no mapa…${locaisPorProcurar > 1 ? ` (faltam ${locaisPorProcurar})` : ''}`}
              </p>
            )}

            {noMapa.length === 0 && !aProcurar && (
              <div className="maps-empty">
                <h2>Nenhum evento com local no mapa</h2>
                <p>
                  Nos próximos eventos, preenche o campo «Local» ao criar ou
                  editar no Calendário e eles aparecem aqui com pino.
                </p>
              </div>
            )}

            {selecionado && (
              <section className="maps-rota" aria-label="Rota até ao local escolhido">
                <div className="maps-rota-topo">
                  <strong>Rota até «{selecionado.ev.titulo}»</strong>
                  <div className="maps-rota-modos" role="group" aria-label="Como vais">
                    <button
                      type="button"
                      className={modoRota === 'pe' ? 'maps-rota-modo-ativo' : ''}
                      aria-pressed={modoRota === 'pe'}
                      onClick={() => setModoRota('pe')}
                    >
                      A pé
                    </button>
                    <button
                      type="button"
                      className={modoRota === 'carro' ? 'maps-rota-modo-ativo' : ''}
                      aria-pressed={modoRota === 'carro'}
                      onClick={() => setModoRota('carro')}
                    >
                      Carro
                    </button>
                  </div>
                </div>
                {!minhaPosicao ? (
                  <p>
                    Para veres a rota desenhada no mapa, toca em «Usar a minha
                    localização» — a rota parte de onde estás. Sem isso, usa
                    «Como chegar» no cartão.
                  </p>
                ) : rotaAtual?.estado === 'a-calcular' || !rotaAtual ? (
                  <p role="status">A calcular a rota pelas ruas…</p>
                ) : rotaAtual.estado === 'ok' && rotaAtual.rota ? (
                  <p role="status">
                    <strong>
                      {formatarDistancia(rotaAtual.rota.distanciaM)} · cerca de{' '}
                      {formatarDuracao(rotaAtual.rota.duracaoS)}{' '}
                      {modoRota === 'pe' ? 'a pé' : 'de carro'}
                    </strong>{' '}
                    pelas ruas, desenhada no mapa. Rota OSRM/OpenStreetMap;
                    para navegação passo a passo, «Como chegar».
                  </p>
                ) : (
                  <p role="status">
                    Não foi possível calcular a rota agora (a linha a
                    tracejado é só a linha reta). Tenta outra vez daqui a
                    pouco ou usa «Como chegar» no cartão.
                  </p>
                )}
              </section>
            )}

            <div className="maps-list">
              {noMapa.map((item) => (
                <article
                  key={item.ev.id}
                  className={`maps-card${item.ev.id === selecionadoId ? ' maps-card-ativo' : ''}`}
                >
                  <button type="button" className="maps-card-main" onClick={() => verNoMapa(item)}>
                    <span className="maps-card-title">{item.ev.titulo}</span>
                    <span className="maps-card-sub">{formatarQuando(item.ev)}</span>
                    <span className="maps-card-local">📍 {item.local}</span>
                    {item.distancia !== null && (
                      <span className="maps-card-dist">
                        {formatarDistancia(item.distancia)} em linha reta ·{' '}
                        {rotuloProximidade(item.distancia)}
                      </span>
                    )}
                  </button>
                  <div className="maps-card-actions">
                    <a
                      className="maps-directions"
                      href={urlAppleMaps(item.coords, item.local)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Como chegar
                    </a>
                    <a
                      className="maps-directions-alt"
                      href={urlGoogleMaps(item.coords)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Google Maps
                    </a>
                  </div>
                </article>
              ))}
            </div>

            {(naoEncontrados.length > 0 || falhados.length > 0 || adiados.length > 0 || semLocal.length > 0) && (
              <section className="maps-sem-local" aria-label="Eventos sem local no mapa">
                <h2>Sem local no mapa</h2>
                {naoEncontrados.map((item) => (
                  <p key={item.ev.id}>
                    <strong>{item.ev.titulo}</strong> · {formatarQuando(item.ev)}
                    <br />
                    <span>Local não encontrado no mapa: «{item.local}».</span>
                  </p>
                ))}
                {falhados.map((item) => (
                  <p key={item.ev.id}>
                    <strong>{item.ev.titulo}</strong> · {formatarQuando(item.ev)}
                    <br />
                    <span>
                      Não foi possível procurar «{item.local}» no mapa agora
                      (rede ou serviço lento). Toca no botão de atualizar, no
                      topo, para tentar outra vez.
                    </span>
                  </p>
                ))}
                {adiados.map((item) => (
                  <p key={item.ev.id}>
                    <strong>{item.ev.titulo}</strong> · {formatarQuando(item.ev)}
                    <br />
                    <span>
                      «{item.local}» ainda não foi procurado (muitos locais
                      de uma vez). Toca no botão de atualizar, no topo, para
                      procurar os seguintes.
                    </span>
                  </p>
                ))}
                {semLocal.map((item) => (
                  <p key={item.ev.id}>
                    <strong>{item.ev.titulo}</strong> · {formatarQuando(item.ev)}
                    <br />
                    <span>Sem local. Edita o evento no Calendário e preenche «Local».</span>
                  </p>
                ))}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
