import { useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import type { ProfileData } from '../lib/profile'
import {
  COR_FERIADO,
  COR_PADRAO,
  CORES,
  chaveDia,
  confirmadoEm,
  deleteEvent,
  detalhesComConfirmacao,
  detalhesSemConfirmacao,
  fetchEvents,
  feriadosEntre,
  novoId,
  saveEvent,
  type CalEvent,
  type CalTipo,
} from '../lib/calendar'
import { Spinner, WaitingOverlay, waitMinimum } from '../components/Loading'
import { detalhesComLocal, detalhesSemLocal, localDosDetalhes } from '../lib/maps'
import {
  COR_GOOGLE,
  GoogleApiError,
  connectGoogleCalendar,
  createGoogleEvent,
  deleteGoogleEvent,
  disconnectGoogleCalendar,
  fetchGoogleEvents,
  getGoogleConnectionState,
  getStoredGoogleToken,
  getStoredGoogleTokenExpiry,
  googleConfigured,
  isGoogleDeletedError,
  updateGoogleEvent,
} from '../lib/googleCalendar'

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]
const MESES_CURTO = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.']
const DIAS_SEMANA_SEG = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'] // segunda → domingo, como na referência de Fernandes
const DIAS_CURTO = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.']
const DIAS_LONGO = [
  'domingo', 'segunda-feira', 'terça-feira', 'quarta-feira',
  'quinta-feira', 'sexta-feira', 'sábado',
]

type View = 'agenda' | 'dia' | '3dias' | 'semana' | 'mes'

interface Filtros {
  meu: boolean
  tarefas: boolean
  aniversarios: boolean
  feriados: boolean
  google: boolean
}

type Item =
  | { kind: 'evento'; ev: CalEvent }
  | { kind: 'feriado'; nome: string; data: string }

interface Props {
  user: User
  profile: ProfileData
  onOpenMenu: () => void
  onOpenProfile: () => void
  /** Pedido da página inicial: abrir já o editor de novo evento. */
  abrirNovoEvento?: boolean
  onPedidoConsumido?: () => void
}

function mesmoDia(a: Date, b: Date): boolean {
  return chaveDia(a) === chaveDia(b)
}
function somarDias(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}
function inicioDia(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}
function horaFmt(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
function dataLonga(d: Date): string {
  return `${DIAS_LONGO[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`
}

/** O evento cai neste dia? Aniversários repetem todos os anos. */
function eventoNoDia(ev: CalEvent, dia: Date): boolean {
  const ini = new Date(ev.data_inicio)
  if (ev.tipo === 'aniversario') {
    return (
      dia.getFullYear() >= ini.getFullYear() &&
      dia.getMonth() === ini.getMonth() &&
      dia.getDate() === ini.getDate()
    )
  }
  const fim = new Date(ev.data_fim)
  const d0 = inicioDia(dia).getTime()
  const d1 = d0 + 24 * 60 * 60 * 1000 - 1
  return ini.getTime() <= d1 && fim.getTime() >= d0
}

const FILTROS_KEY = 'aplicativo-2-0:calendario-filtros'

/**
 * Sincronização automática com o Google Calendar: sem botão nenhum,
 * a app nota as alterações feitas no Google (ex.: na app do telefone)
 * e atualiza as faixas sozinha.
 * - a cada 30s com o Calendário aberto e visível;
 * - ao voltar à página/aba (visibilitychange/focus/pageshow/online);
 * - ao mudar de vista/mês (com um intervalo mínimo, para não gastar
 *   quotas a navegar depressa).
 * Escondida, a página não pede nada; ao voltar, retoma logo.
 */
const GOOGLE_AUTO_SYNC_MS = 30_000
const GOOGLE_SYNC_MIN_GAP_MS = 5_000
const GOOGLE_SYNC_MAX_BACKOFF_MS = 5 * 60_000

type GoogleSyncResult = 'ok' | 'expirado' | 'erro' | 'ignorado'

/** Assinatura dos eventos Google: se não mudou, não se mexe na vista. */
function assinaturaGoogle(evs: CalEvent[]): string {
  return JSON.stringify(
    evs.map((ev) => [
      ev.google_event_id,
      ev.titulo,
      ev.detalhes,
      ev.data_inicio,
      ev.data_fim,
      ev.todo_dia,
      ev.html_link ?? '',
    ]),
  )
}

function lerFiltros(): Filtros {
  try {
    const raw = window.localStorage.getItem(FILTROS_KEY)
    if (raw) return { meu: true, tarefas: true, aniversarios: true, feriados: true, google: true, ...JSON.parse(raw) }
  } catch {
    /* ignora */
  }
  return { meu: true, tarefas: true, aniversarios: true, feriados: true, google: true }
}

/**
 * Aba Calendário estilo a referência do utilizador (versão própria):
 * mês escuro com chips e faixas coloridas, agenda, dia/3 dias/semana,
 * botão + com Evento/Tarefa/Aniversário, feriados de Portugal e
 * persistência real (Supabase, com fallback local honesto).
 */
export default function CalendarPage({
  user,
  profile,
  onOpenMenu,
  onOpenProfile,
  abrirNovoEvento,
  onPedidoConsumido,
}: Props) {
  const hoje = useMemo(() => inicioDia(new Date()), [])
  const [view, setView] = useState<View>('mes')
  const [cursor, setCursor] = useState<Date>(hoje)
  const [events, setEvents] = useState<CalEvent[]>([])
  const [localOnly, setLocalOnly] = useState(false)
  const [syncNotice, setSyncNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [filtros, setFiltros] = useState<Filtros>(lerFiltros)
  const [calMenuOpen, setCalMenuOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [editor, setEditor] = useState<{ ev: CalEvent; isNew: boolean } | null>(null)
  const [busyText, setBusyText] = useState('')
  // Google Calendar do próprio utilizador (multiutilizador: token e
  // eventos são só dele; ver src/lib/googleCalendar.ts).
  const [googleEvents, setGoogleEvents] = useState<CalEvent[]>([])
  const [googleLigado, setGoogleLigado] = useState(false)
  // Ligado mas à espera de um toque em «Religar» (a religação
  // silenciosa não chegou). Nunca volta a «desligado» por expiração:
  // só o Desligar manual desliga.
  const [googleReligar, setGoogleReligar] = useState(false)
  const [googleBusy, setGoogleBusy] = useState('')
  const [googleErro, setGoogleErro] = useState('')
  // Estado discreto da sincronização automática (sem banner de erro
  // repetido): ex. «Atualiza sozinho · atualizado às 14:56».
  const [googleSyncNote, setGoogleSyncNote] = useState('')
  const [googleDetail, setGoogleDetail] = useState<CalEvent | null>(null)
  const googleRangeRef = useRef<{ min: number; max: number } | null>(null)
  const googleLigadoRef = useRef(false)
  const cursorRef = useRef(cursor)
  cursorRef.current = cursor
  // Geração da ligação: desligar/trocar invalida pedidos em curso,
  // para uma resposta atrasada não repovoar eventos já desligados.
  const googleGenRef = useRef(0)
  const googleRenovacaoRef = useRef(0)
  // Última falha de religação silenciosa: sem travão, o ciclo
  // automático tentaria abrir a janela do Google vezes sem conta.
  const googleSilenciosoRef = useRef(0)
  const googleSyncRef = useRef<{
    inFlight: Promise<GoogleSyncResult> | null
    lastAttempt: number
    failures: number
    nextAllowed: number
  }>({ inFlight: null, lastAttempt: 0, failures: 0, nextAllowed: 0 })
  const mesesScrollRef = useRef<HTMLDivElement>(null)
  const chipsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    fetchEvents(user).then(({ events: evs, localOnly: local, conflito }) => {
      if (!active) return
      setEvents(evs)
      setLocalOnly(local)
      if (conflito) setSyncNotice(conflito)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [user])

  // Sincronização multi-dispositivo dos eventos da app, sem botão:
  // de 30 em 30 segundos e ao voltar à página/recuperar internet,
  // reflete criações/edições/eliminações feitas noutro dispositivo
  // com a mesma conta. Não mexe com o editor aberto nem a guardar,
  // e só troca o estado se algo mudou mesmo.
  const editorRef = useRef(editor)
  editorRef.current = editor
  const busyRef = useRef(busyText)
  busyRef.current = busyText
  const eventsRef = useRef(events)
  eventsRef.current = events
  useEffect(() => {
    let active = true
    let inFlight = false
    const assinatura = (evs: CalEvent[]) =>
      evs.map((e) => `${e.id}:${e.updated_at ?? ''}:${e.titulo}:${e.data_inicio}:${e.concluida}`).join(',')
    const sincronizar = () => {
      if (!active || inFlight || editorRef.current || busyRef.current) return
      if (document.visibilityState !== 'visible') return
      inFlight = true
      fetchEvents(user)
        .then(({ events: evs, localOnly: local, conflito }) => {
          if (!active || editorRef.current || busyRef.current) return
          if (assinatura(eventsRef.current) !== assinatura(evs)) setEvents(evs)
          setLocalOnly(local)
          if (conflito) setSyncNotice(conflito)
        })
        .catch(() => { /* mantém o que está; tenta no próximo ciclo */ })
        .finally(() => { inFlight = false })
    }
    const id = window.setInterval(sincronizar, 30_000)
    document.addEventListener('visibilitychange', sincronizar)
    window.addEventListener('focus', sincronizar)
    window.addEventListener('pageshow', sincronizar)
    window.addEventListener('online', sincronizar)
    return () => {
      active = false
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', sincronizar)
      window.removeEventListener('focus', sincronizar)
      window.removeEventListener('pageshow', sincronizar)
      window.removeEventListener('online', sincronizar)
    }
  }, [user])

  useEffect(() => {
    try {
      window.localStorage.setItem(FILTROS_KEY, JSON.stringify(filtros))
    } catch {
      /* ignora */
    }
  }, [filtros])

  function marcarGoogleLigado(ligado: boolean) {
    googleLigadoRef.current = ligado
    setGoogleLigado(ligado)
  }

  function notaAtualizado() {
    const agora = new Date()
    const hh = String(agora.getHours()).padStart(2, '0')
    const mm = String(agora.getMinutes()).padStart(2, '0')
    setGoogleSyncNote(`Atualiza sozinho · atualizado às ${hh}:${mm}`)
  }

  /**
   * Busca os eventos Google à volta do mês visível. Se nada mudou no
   * Google, mantém o array anterior: a vista não pisca nem reconstrói.
   */
  async function carregarGoogle(token: string, centro: Date, gen: number) {
    const min = somarDias(inicioDia(centro), -90)
    const max = somarDias(inicioDia(centro), 370)
    const evs = await fetchGoogleEvents(user.id, token, min, max)
    if (gen !== googleGenRef.current) return
    googleRangeRef.current = { min: min.getTime(), max: max.getTime() }
    setGoogleEvents((prev) =>
      assinaturaGoogle(prev) === assinaturaGoogle(evs) ? prev : evs,
    )
    googleSyncRef.current.lastAttempt = Date.now()
    googleSyncRef.current.failures = 0
    googleSyncRef.current.nextAllowed = 0
    setGoogleReligar(false)
    notaAtualizado()
  }

  /**
   * Token válido: guardado, ou renovado em silêncio. Se o silencioso
   * já falhou há pouco, não insiste (a janela do Google não pode
   * andar a abrir sozinha) — volta a tentar ao regressar à página,
   * num toque, ou passados 10 minutos.
   */
  async function obterTokenGoogle(forcarSilencioso = false): Promise<string | null> {
    const guardado = getStoredGoogleToken(user.id)
    if (guardado) return guardado
    if (!forcarSilencioso && Date.now() - googleSilenciosoRef.current < 10 * 60_000) {
      return null
    }
    try {
      return await connectGoogleCalendar(user.id, false)
    } catch {
      googleSilenciosoRef.current = Date.now()
      return null
    }
  }

  /**
   * Executa uma escrita no Google (criar/editar/apagar a partir da app)
   * com renovação silenciosa do token se ele tiver expirado — é o
   * sentido site → Google: o que se cria/edita/apaga aqui aparece
   * (ou desaparece) no Google Calendar da pessoa.
   */
  async function executarGoogle<T>(fn: (token: string) => Promise<T>): Promise<T> {
    let token = await obterTokenGoogle(true)
    if (!token) {
      throw new Error(
        'A sessão do Google expirou. Toca em «Religar» para voltares a ligar.',
      )
    }
    try {
      return await fn(token)
    } catch (err) {
      if (!(err instanceof GoogleApiError) || err.status !== 401) throw err
      // 401 = nada foi escrito; renovar em silêncio e tentar uma vez.
      token = await obterTokenGoogle(true)
      if (!token) throw err
      return fn(token)
    }
  }

  /**
   * Atualização automática (e manual) dos eventos Google, em silêncio:
   * sem spinner a substituir a barra, sem banner de erro repetido.
   * Falhas esperam cada vez mais (backoff até 5 min) e a próxima
   * tentativa é automática; sessão expirada fica como nota discreta.
   */
  function sincronizarGoogle(
    motivo: 'auto' | 'manual' | 'vista' | 'foco',
    force = false,
    furarBackoff = false,
  ): Promise<GoogleSyncResult> {
    const sync = googleSyncRef.current
    if (!googleConfigured || !googleLigadoRef.current) return Promise.resolve('ignorado')
    if (sync.inFlight) return sync.inFlight
    const agora = Date.now()
    // Backoff só é furado pelo toque manual em Atualizar.
    if (motivo !== 'manual' && !furarBackoff && agora < sync.nextAllowed) return Promise.resolve('ignorado')
    if (!force && motivo !== 'auto' && agora - sync.lastAttempt < GOOGLE_SYNC_MIN_GAP_MS) {
      return Promise.resolve('ignorado')
    }
    if (motivo === 'auto' && document.visibilityState !== 'visible') {
      return Promise.resolve('ignorado')
    }
    const gen = googleGenRef.current
    sync.lastAttempt = agora
    if (motivo === 'manual') setGoogleSyncNote('A atualizar…')
    let tarefa!: Promise<GoogleSyncResult>
    tarefa = (async (): Promise<GoogleSyncResult> => {
      try {
        let token = await obterTokenGoogle(motivo === 'foco' || motivo === 'manual')
        if (!token) {
          registarFalhaGoogle()
          if (gen === googleGenRef.current) {
            setGoogleReligar(true)
            setGoogleSyncNote('Toca em Religar para voltares a ligar ao Google')
          }
          return 'expirado'
        }
        try {
          await carregarGoogle(token, cursorRef.current, gen)
        } catch (err) {
          if (!(err instanceof GoogleApiError) || err.status !== 401) throw err
          token = await obterTokenGoogle(motivo === 'foco' || motivo === 'manual')
          if (!token) {
            registarFalhaGoogle()
            if (gen === googleGenRef.current) {
              setGoogleReligar(true)
              setGoogleSyncNote('Toca em Religar para voltares a ligar ao Google')
            }
            return 'expirado'
          }
          await carregarGoogle(token, cursorRef.current, gen)
        }
        return 'ok'
      } catch (err) {
        registarFalhaGoogle()
        if (gen === googleGenRef.current) {
          if (motivo === 'manual') {
            setGoogleErro(
              err instanceof Error
                ? err.message
                : 'Não foi possível carregar os eventos do Google.',
            )
            setGoogleSyncNote('Não consegui atualizar agora')
          } else {
            // Automática: nota discreta, sem chatear; tenta outra vez sozinha.
            setGoogleSyncNote('Sem ligação agora — tento outra vez sozinho')
          }
        }
        return 'erro'
      } finally {
        if (sync.inFlight === tarefa) sync.inFlight = null
      }
    })()
    sync.inFlight = tarefa
    return tarefa
  }

  function registarFalhaGoogle() {
    const sync = googleSyncRef.current
    sync.failures += 1
    const espera = Math.min(
      GOOGLE_AUTO_SYNC_MS * 2 ** (sync.failures - 1),
      GOOGLE_SYNC_MAX_BACKOFF_MS,
    )
    sync.nextAllowed = Date.now() + espera
  }

  /**
   * Liga/religa o Google Calendar deste utilizador.
   * - Já ligado antes (estado guardado): a barra mostra logo ligado
   *   com «A religar ao Google…» e restaura em silêncio — token
   *   guardado ainda válido, ou pedido silencioso (prompt '').
   * - Se o silencioso não chegar (ex.: navegador bloqueou a janela
   *   sem toque), NÃO cai para desligado: fica ligado com botão
   *   «Religar» e a sincronização automática continua a tentar.
   * - interativo=true é o primeiro ligar / toque em Religar.
   */
  async function ligarGoogle(interativo: boolean, forcarRenovacao = false) {
    if (!googleConfigured) return
    const jaLigado = getGoogleConnectionState(user.id) !== null
    if (jaLigado) marcarGoogleLigado(true)
    if (interativo) {
      setGoogleBusy('A ligar ao Google Calendar…')
      setGoogleErro('')
    } else if (!getStoredGoogleToken(user.id)) {
      setGoogleSyncNote('A religar ao Google…')
    }
    const startedAt = Date.now()
    const gen = ++googleGenRef.current
    let tokenObtido = false
    try {
      let token =
        (!forcarRenovacao && getStoredGoogleToken(user.id)) ||
        (await connectGoogleCalendar(user.id, interativo))
      tokenObtido = true
      googleSilenciosoRef.current = 0
      marcarGoogleLigado(true)
      setGoogleReligar(false)
      try {
        await carregarGoogle(token, cursorRef.current, gen)
      } catch (err) {
        if (!(err instanceof GoogleApiError) || err.status !== 401) throw err
        // Token recusado: renovar em silêncio uma vez e buscar outra vez.
        token = await connectGoogleCalendar(user.id, false)
        await carregarGoogle(token, cursorRef.current, gen)
      }
    } catch (err) {
      if (gen !== googleGenRef.current) return
      if (jaLigado) {
        // Continua ligado: só falta um toque se o silencioso falhou.
        marcarGoogleLigado(true)
        if (!tokenObtido) {
          if (!interativo) googleSilenciosoRef.current = Date.now()
          setGoogleReligar(true)
          setGoogleSyncNote('Toca em Religar para voltares a ligar ao Google')
        } else {
          setGoogleSyncNote('Sem ligação agora — tento outra vez sozinho')
        }
      } else {
        marcarGoogleLigado(false)
        setGoogleReligar(false)
        setGoogleEvents([])
        setGoogleSyncNote('')
      }
      if (interativo) {
        setGoogleErro(err instanceof Error ? err.message : 'Não foi possível ligar ao Google.')
      }
    } finally {
      if (interativo) {
        await waitMinimum(startedAt, 450)
        setGoogleBusy('')
      }
    }
  }

  /**
   * Renova o token antes de ele expirar (janela de 5 min), no máximo
   * uma tentativa de 2 em 2 min. Devolve true se arrancou renovação.
   */
  function talvezRenovarGoogle(): boolean {
    if (!googleLigadoRef.current) return false
    const expira = getStoredGoogleTokenExpiry(user.id)
    const restante = expira ? expira - Date.now() : 0
    if (!expira || restante <= 0 || restante > 5 * 60_000) return false
    if (Date.now() - googleRenovacaoRef.current < 2 * 60_000) return false
    googleRenovacaoRef.current = Date.now()
    void ligarGoogle(false, true)
    return true
  }

  /** Botão Atualizar/Religar (extra; o normal é atualizar sozinho). */
  async function atualizarGoogleManual() {
    setGoogleErro('')
    // À espera de toque: o gesto abre o consentimento outra vez.
    if (googleReligar) {
      await ligarGoogle(true)
      return
    }
    const resultado = await sincronizarGoogle('manual', true)
    // Sessão expirada sem renovação silenciosa: o toque da pessoa é o
    // gesto que permite abrir o consentimento do Google outra vez.
    if (resultado === 'expirado') await ligarGoogle(true)
  }

  async function desligarGoogle() {
    setGoogleBusy('A desligar o Google Calendar…')
    const startedAt = Date.now()
    googleGenRef.current += 1
    marcarGoogleLigado(false)
    setGoogleReligar(false)
    await disconnectGoogleCalendar(user.id)
    setGoogleEvents([])
    setGoogleErro('')
    setGoogleSyncNote('')
    setGoogleDetail(null)
    googleRangeRef.current = null
    googleSyncRef.current = { inFlight: null, lastAttempt: 0, failures: 0, nextAllowed: 0 }
    await waitMinimum(startedAt, 450)
    setGoogleBusy('')
  }

  // Ao abrir (ou trocar de utilizador da app): se este utilizador já
  // ligou o Google neste dispositivo, a ligação restaura-se sozinha
  // — barra logo em «ligado / A religar ao Google…», token guardado
  // ou pedido silencioso, e busca imediata dos eventos. Cada
  // utilizador tem o seu estado: trocar de conta não mistura nada.
  useEffect(() => {
    googleGenRef.current += 1
    setGoogleEvents([])
    setGoogleErro('')
    setGoogleReligar(false)
    googleRangeRef.current = null
    googleSyncRef.current = { inFlight: null, lastAttempt: 0, failures: 0, nextAllowed: 0 }
    if (!googleConfigured) {
      marcarGoogleLigado(false)
      return
    }
    if (getGoogleConnectionState(user.id) || getStoredGoogleToken(user.id)) {
      marcarGoogleLigado(true)
      setGoogleSyncNote('A religar ao Google…')
      void ligarGoogle(false)
    } else {
      marcarGoogleLigado(false)
      setGoogleSyncNote('')
    }
    // Só na montagem/troca de utilizador.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id])

  // Renovar o token antes de expirar, com o Calendário aberto:
  // assim a sincronização automática nunca tropeça num token morto.
  useEffect(() => {
    if (!googleLigado) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') talvezRenovarGoogle()
    }, GOOGLE_AUTO_SYNC_MS)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleLigado, user.id])

  // Atualização automática periódica: com o Calendário aberto e
  // visível, nota alterações feitas no Google sem botão nenhum.
  // Escondida, a página não pede nada (poupa quotas e bateria).
  useEffect(() => {
    if (!googleLigado) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void sincronizarGoogle('auto')
    }, GOOGLE_AUTO_SYNC_MS)
    return () => window.clearInterval(id)
    // sincronizarGoogle lê estado por refs; só depende de estar ligado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleLigado, user.id])

  // Ao voltar à página/aba ou recuperar internet: atualizar logo,
  // sem esperar pelo próximo ciclo. (Ex.: editar no Google Calendar
  // do telefone e voltar a esta app.)
  useEffect(() => {
    if (!googleLigado) return
    const aoVoltar = () => {
      // Voltar à página busca logo, sem esperar pelo ciclo nem pelo
      // intervalo mínimo: é o gesto de quem editou no Google e voltou.
      // Token a expirar renova-se primeiro (e a renovação já busca).
      if (document.visibilityState !== 'visible') return
      if (!talvezRenovarGoogle()) void sincronizarGoogle('foco', true)
    }
    const aoFocar = () => void sincronizarGoogle('foco')
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoFocar)
    window.addEventListener('pageshow', aoVoltar)
    const aoVoltarOnline = () => void sincronizarGoogle('foco', true, true)
    window.addEventListener('online', aoVoltarOnline)
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoFocar)
      window.removeEventListener('pageshow', aoVoltar)
      window.removeEventListener('online', aoVoltarOnline)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleLigado, user.id])

  // Mudar de vista/mês também atualiza (com intervalo mínimo para
  // não gastar quotas a navegar depressa); navegar para longe do
  // intervalo carregado força a busca do novo intervalo.
  useEffect(() => {
    if (!googleLigado) return
    const range = googleRangeRef.current
    const c = cursor.getTime()
    const longe =
      !range || c <= range.min + 30 * 86400000 || c >= range.max - 120 * 86400000
    void sincronizarGoogle('vista', longe)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, view, googleLigado, user.id])

  // Detalhe Google aberto: se a sincronização trouxer alteração (ou
  // apagamento) desse evento, o detalhe acompanha em vez de ficar velho.
  useEffect(() => {
    setGoogleDetail((atual) => {
      if (!atual) return atual
      const novo = googleEvents.find((ev) => ev.id === atual.id)
      if (!novo) return null
      return assinaturaGoogle([novo]) === assinaturaGoogle([atual]) ? atual : novo
    })
  }, [googleEvents])

  const foto = profile.foto_base64 ?? profile.foto_url
  const nome = profile.nome.trim() || (user.email ?? '').split('@')[0] || 'A tua conta'
  const iniciais = nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')

  const visiveis = useMemo(() => {
    const daApp = events.filter((ev) =>
      ev.tipo === 'evento' ? filtros.meu : ev.tipo === 'tarefa' ? filtros.tarefas : filtros.aniversarios,
    )
    if (!filtros.google || googleEvents.length === 0) return daApp
    // Eventos da app já sincronizados não aparecem duas vezes.
    const sincronizados = new Set(
      events.map((ev) => ev.google_event_id).filter((id): id is string => Boolean(id)),
    )
    const doGoogle = googleEvents.filter((ev) => !sincronizados.has(ev.google_event_id ?? ''))
    return [...daApp, ...doGoogle].sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
  }, [events, googleEvents, filtros])

  function abrirEvento(ev: CalEvent) {
    if (ev.origem === 'google') setGoogleDetail(ev)
    else setEditor({ ev, isNew: false })
  }

  function itemsDoDia(dia: Date): Item[] {
    const items: Item[] = []
    if (filtros.feriados) {
      for (const f of feriadosEntre(dia, dia)) items.push({ kind: 'feriado', nome: f.nome, data: f.data })
    }
    for (const ev of visiveis) if (eventoNoDia(ev, dia)) items.push({ kind: 'evento', ev })
    return items.sort((a, b) => {
      const ka = a.kind === 'feriado' ? '' : a.ev.todo_dia ? '' : a.ev.data_inicio
      const kb = b.kind === 'feriado' ? '' : b.ev.todo_dia ? '' : b.ev.data_inicio
      return ka.localeCompare(kb)
    })
  }

  function irParaMes(ano: number, mes: number) {
    setCursor(new Date(ano, mes, 1))
    requestAnimationFrame(() => {
      mesesScrollRef.current
        ?.querySelector(`[data-mes="${ano}-${mes}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  function irParaHoje() {
    if (view === 'mes') irParaMes(hoje.getFullYear(), hoje.getMonth())
    else setCursor(hoje)
  }

  function abrirDia(dia: Date) {
    setCursor(inicioDia(dia))
    setView('dia')
  }

  function novoEvento(tipo: CalTipo, base?: Date) {
    const d = base ?? cursor
    const inicio = new Date(d.getFullYear(), d.getMonth(), d.getDate(), tipo === 'aniversario' ? 0 : 9, 0)
    if (!base && mesmoDia(d, hoje) && tipo !== 'aniversario') {
      const agora = new Date()
      inicio.setHours(Math.min(agora.getHours() + 1, 23), 0)
    }
    const fim = new Date(inicio.getTime() + 60 * 60 * 1000)
    setCreateOpen(false)
    setEditor({
      isNew: true,
      ev: {
        id: novoId(),
        tipo,
        titulo: '',
        detalhes: '',
        data_inicio: inicio.toISOString(),
        data_fim: fim.toISOString(),
        todo_dia: tipo === 'aniversario',
        cor: COR_PADRAO[tipo],
        notificacao_minutos: tipo === 'aniversario' ? 0 : 30,
        concluida: false,
        google_event_id: null,
        origem: 'app',
      },
    })
  }

  async function guardar(ev: CalEvent, guardarNoGoogle: boolean) {
    setBusyText('A guardar…')
    setGoogleErro('')
    const startedAt = Date.now()
    let finalEv = ev
    const podeGoogle = guardarNoGoogle && ev.tipo !== 'tarefa'
    // Sentido site → Google: criar/editar aqui cria/edita no Google
    // Calendar da pessoa (com renovação silenciosa do token expirado).
    if (podeGoogle && googleLigadoRef.current) {
      try {
        if (ev.google_event_id) {
          const googleId = ev.google_event_id
          await executarGoogle((token) => updateGoogleEvent(user.id, token, googleId, ev))
        } else {
          const googleId = await executarGoogle((token) =>
            createGoogleEvent(user.id, token, ev),
          )
          finalEv = { ...ev, google_event_id: googleId }
        }
      } catch (err) {
        if (isGoogleDeletedError(err)) {
          // Já tinha sido apagado no Google (ex.: app do telefone):
          // remove a ligação e avisa em simples, sem faixa de erro técnico.
          finalEv = { ...ev, google_event_id: null }
          setGoogleErro(
            'Esse evento já tinha sido apagado no Google Calendar. Ficou guardado só na app.',
          )
        } else {
          setGoogleErro(
            `Guardado na app, mas não no Google Calendar: ${err instanceof Error ? err.message : 'erro desconhecido.'}`,
          )
        }
      }
    } else if (podeGoogle) {
      setGoogleErro('Guardado na app. Para guardar também no Google, liga o Google Calendar outra vez.')
    } else if (!guardarNoGoogle && ev.google_event_id && googleLigadoRef.current) {
      // Desligar a sincronização apaga a cópia no Google (avisado no editor).
      try {
        const googleId = ev.google_event_id
        await executarGoogle((token) => deleteGoogleEvent(user.id, token, googleId))
        finalEv = { ...ev, google_event_id: null }
      } catch (err) {
        setGoogleErro(
          `Guardado na app, mas a cópia no Google não foi apagada: ${err instanceof Error ? err.message : 'erro desconhecido.'}`,
        )
      }
    }
    const res = await saveEvent(user, finalEv, events)
    if (res.conflito) setSyncNotice(res.conflito)
    else if (res.localOnly)
      setSyncNotice('Guardado neste dispositivo, a aguardar confirmação do servidor. Sincroniza sozinho quando a ligação voltar.')
    // Refrescar os eventos Google (dedup e alterações acabadas de fazer).
    if (googleLigadoRef.current) void sincronizarGoogle('foco', true)
    await waitMinimum(startedAt, 450)
    setEvents(res.events)
    setLocalOnly(res.localOnly)
    setBusyText('')
    setEditor(null)
  }

  async function apagar(id: string) {
    setBusyText('A apagar…')
    setGoogleErro('')
    const startedAt = Date.now()
    const alvo = events.find((ev) => ev.id === id)
    if (alvo?.google_event_id) {
      if (googleLigadoRef.current) {
        try {
          const googleId = alvo.google_event_id
          await executarGoogle((token) => deleteGoogleEvent(user.id, token, googleId))
        } catch (err) {
          setGoogleErro(
            `Apagado na app, mas não no Google Calendar: ${err instanceof Error ? err.message : 'erro desconhecido.'}`,
          )
        }
      } else {
        setGoogleErro('Apagado na app. A cópia no Google Calendar continua lá (o Google não está ligado).')
      }
    }
    const res = await deleteEvent(user, id, events)
    if (googleLigadoRef.current) void sincronizarGoogle('foco', true)
    await waitMinimum(startedAt, 450)
    setEvents(res.events)
    setLocalOnly(res.localOnly)
    setBusyText('')
    setEditor(null)
  }

  async function alternarConcluida(ev: CalEvent) {
    const confirmar = !ev.concluida
    const res = await saveEvent(
      user,
      {
        ...ev,
        concluida: confirmar,
        detalhes: detalhesComConfirmacao(ev.detalhes, confirmar ? new Date().toISOString() : null),
      },
      events,
    )
    if (res.conflito) setSyncNotice(res.conflito)
    setEvents(res.events)
    setLocalOnly(res.localOnly)
  }

  // «Novo evento» da página inicial: abre o editor uma vez e
  // consome o pedido (voltar ao Calendário pelo menu não reabre).
  useEffect(() => {
    if (!abrirNovoEvento) return
    novoEvento('evento')
    onPedidoConsumido?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirNovoEvento])

  const tituloCabecalho =
    view === 'mes' || view === 'agenda'
      ? MESES[cursor.getMonth()]
      : view === 'dia'
        ? `${cursor.getDate()} de ${MESES[cursor.getMonth()]}`
        : MESES[cursor.getMonth()]

  // Chips de meses: do mês passado a +14 meses, com chip do ano antes de janeiro.
  const chips = useMemo(() => {
    const out: { key: string; label: string; ano?: number; mes?: number }[] = []
    for (let i = -1; i <= 14; i++) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() + i, 1)
      if (d.getMonth() === 0) out.push({ key: `ano-${d.getFullYear()}`, label: String(d.getFullYear()) })
      out.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: MESES_CURTO[d.getMonth()], ano: d.getFullYear(), mes: d.getMonth() })
    }
    return out
  }, [hoje])

  useEffect(() => {
    chipsRef.current
      ?.querySelector('.gcal-chip-active')
      ?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }, [cursor, view])

  const resultadosPesquisa = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const out: Item[] = []
    for (const ev of visiveis) {
      if (ev.titulo.toLowerCase().includes(q) || ev.detalhes.toLowerCase().includes(q)) {
        out.push({ kind: 'evento', ev })
      }
    }
    if (filtros.feriados) {
      const fim = new Date(hoje.getFullYear() + 2, 11, 31)
      for (const f of feriadosEntre(hoje, fim)) {
        if (f.nome.toLowerCase().includes(q)) out.push({ kind: 'feriado', nome: f.nome, data: f.data })
      }
    }
    return out.sort((a, b) => {
      const ka = a.kind === 'feriado' ? a.data : a.ev.data_inicio
      const kb = b.kind === 'feriado' ? b.data : b.ev.data_inicio
      return ka.localeCompare(kb)
    })
  }, [query, visiveis, filtros.feriados, hoje])

  return (
    <main className="gcal">
      <header className="gcal-header">
        <button type="button" className="gcal-icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <button
          type="button"
          className="gcal-title"
          aria-label="Mudar a vista do calendário"
          onClick={() => setCalMenuOpen(true)}
        >
          <span>{tituloCabecalho}</span>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <span className="gcal-header-spacer" />
        <button
          type="button"
          className="gcal-icon-btn"
          aria-label="Pesquisar no calendário"
          aria-expanded={searchOpen}
          onClick={() => {
            setSearchOpen((v) => !v)
            setQuery('')
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg>
        </button>
        <button type="button" className="gcal-today-btn" aria-label="Ir para hoje" onClick={irParaHoje}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
          <span>{hoje.getDate()}</span>
        </button>
        <button type="button" className="gcal-avatar-btn" aria-label="Abrir o teu perfil" onClick={onOpenProfile}>
          {foto ? <img src={foto} alt="" /> : <span aria-hidden="true">{iniciais || '?'}</span>}
        </button>
      </header>

      {searchOpen && (
        <div className="gcal-search">
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar eventos, tarefas, feriados…"
            aria-label="Pesquisar no calendário"
          />
          {query && (
            <button type="button" aria-label="Limpar a pesquisa" onClick={() => setQuery('')}>✕</button>
          )}
        </div>
      )}

      {localOnly && !loading && (
        <p className="gcal-local-note">
          Guardado neste dispositivo, a aguardar confirmação do servidor — sincroniza sozinho quando a ligação voltar.
        </p>
      )}
      {syncNotice && !loading && (
        <p className="gcal-local-note" role="status">
          {syncNotice}
        </p>
      )}

      <div className="gcal-google-bar">
        {!googleConfigured ? (
          <>
            <span className="gcal-google-mark" aria-hidden="true">G</span>
            <span className="gcal-google-text">Ligação Google por configurar</span>
          </>
        ) : googleBusy ? (
          <>
            <Spinner label={googleBusy} />
            <span className="gcal-google-text" role="status">{googleBusy}</span>
          </>
        ) : googleLigado ? (
          <>
            <span className="gcal-google-mark" aria-hidden="true">G</span>
            <span className="gcal-google-text">
              O teu Google Calendar está ligado
              <small>{googleSyncNote || 'Atualiza sozinho'}</small>
            </span>
            <button
              type="button"
              className={googleReligar ? 'gcal-google-btn gcal-google-btn-main' : 'gcal-google-btn'}
              onClick={() => void atualizarGoogleManual()}
            >
              {googleReligar ? 'Religar' : 'Atualizar'}
            </button>
            <button type="button" className="gcal-google-btn" onClick={() => void desligarGoogle()}>
              Desligar
            </button>
          </>
        ) : (
          <>
            <span className="gcal-google-mark" aria-hidden="true">G</span>
            <span className="gcal-google-text">Vê os teus eventos do Google aqui</span>
            <button
              type="button"
              className="gcal-google-btn gcal-google-btn-main"
              onClick={() => void ligarGoogle(true)}
            >
              Ligar Google Calendar
            </button>
          </>
        )}
      </div>
      {googleErro && (
        <p className="gcal-google-error" role="alert">
          {googleErro}
        </p>
      )}

      {loading ? (
        <div className="gcal-loading" role="status">
          <Spinner label="A carregar o calendário…" />
          <span>A carregar o calendário…</span>
        </div>
      ) : query.trim() ? (
        <section className="gcal-search-results" aria-label="Resultados da pesquisa">
          {resultadosPesquisa.length === 0 ? (
            <p className="gcal-empty">Sem resultados para «{query.trim()}».</p>
          ) : (
            resultadosPesquisa.map((item, i) => (
              <ItemCard
                key={item.kind === 'evento' ? item.ev.id : `f-${item.data}-${i}`}
                item={item}
                mostrarData
                onOpen={abrirEvento}
                onToggle={alternarConcluida}
              />
            ))
          )}
        </section>
      ) : view === 'mes' ? (
        <>
          <div className="gcal-chips" ref={chipsRef} role="tablist" aria-label="Meses">
            {chips.map((chip) =>
              chip.mes === undefined ? (
                <span key={chip.key} className="gcal-chip gcal-chip-year">{chip.label}</span>
              ) : (
                <button
                  key={chip.key}
                  type="button"
                  role="tab"
                  aria-selected={cursor.getFullYear() === chip.ano && cursor.getMonth() === chip.mes}
                  className={`gcal-chip${cursor.getFullYear() === chip.ano && cursor.getMonth() === chip.mes ? ' gcal-chip-active' : ''}`}
                  onClick={() => irParaMes(chip.ano!, chip.mes!)}
                >
                  {chip.label}
                </button>
              ),
            )}
          </div>
          <MonthsScroll
            hoje={hoje}
            cursor={cursor}
            scrollRef={mesesScrollRef}
            itemsDoDia={itemsDoDia}
            onDay={abrirDia}
            onEvent={abrirEvento}
          />
        </>
      ) : view === 'agenda' ? (
        <AgendaView
          cursor={cursor}
          hoje={hoje}
          itemsDoDia={itemsDoDia}
          onOpen={abrirEvento}
          onToggle={alternarConcluida}
        />
      ) : (
        <DaysView
          dias={view === 'dia' ? 1 : view === '3dias' ? 3 : 7}
          cursor={cursor}
          hoje={hoje}
          itemsDoDia={itemsDoDia}
          onOpen={abrirEvento}
          onToggle={alternarConcluida}
          onSlot={(dia) => novoEvento('evento', dia)}
          onMudar={(delta) => setCursor((c) => somarDias(c, delta))}
        />
      )}

      {createOpen && (
        <div className="gcal-create-menu" role="menu" aria-label="Criar">
          <button type="button" onClick={() => novoEvento('aniversario')}>
            <span aria-hidden="true">🎂</span> Aniversário
          </button>
          <button type="button" onClick={() => novoEvento('tarefa')}>
            <span aria-hidden="true">✓</span> Tarefa
          </button>
          <button type="button" onClick={() => novoEvento('evento')}>
            <span aria-hidden="true">▦</span> Evento
          </button>
        </div>
      )}
      <button
        type="button"
        className={`gcal-fab${createOpen ? ' gcal-fab-open' : ''}`}
        aria-label={createOpen ? 'Fechar as opções de criação' : 'Criar evento, tarefa ou aniversário'}
        aria-expanded={createOpen}
        onClick={() => setCreateOpen((v) => !v)}
      >
        {createOpen ? '✕' : '+'}
      </button>

      {calMenuOpen && (
        <CalendarMenu
          view={view}
          filtros={filtros}
          email={user.email ?? ''}
          foto={foto}
          iniciais={iniciais}
          onClose={() => setCalMenuOpen(false)}
          onView={(v) => {
            setView(v)
            setCalMenuOpen(false)
          }}
          onFiltros={setFiltros}
        />
      )}

      {editor && (
        <EventEditor
          initial={editor.ev}
          isNew={editor.isNew}
          googleConfigurado={googleConfigured}
          googleLigado={googleLigado}
          onClose={() => setEditor(null)}
          onSave={guardar}
          onDelete={editor.isNew ? undefined : () => apagar(editor.ev.id)}
        />
      )}

      {googleDetail && (
        <GoogleEventSheet ev={googleDetail} onClose={() => setGoogleDetail(null)} />
      )}

      {busyText && <WaitingOverlay text={busyText} />}
    </main>
  )
}

/* ================= Vista Mês: meses seguidos =================
   Formato pedido por Fernandes (2026-12-21) a partir das screenshots
   do portal de férias que ele enviou: meses empilhados para baixo,
   cabeçalho escuro com mês/ano, seg–dom, cada dia num cartão grande
   arredondado com número grande e linha pequena por baixo. Recriação
   própria na identidade roxa da app, sem marca nem código de terceiros. */

function resumoDia(items: Item[]): string {
  if (items.length === 0) return 'livre'
  const feriado = items.find((i) => i.kind === 'feriado')
  const eventos = items.filter((i) => i.kind === 'evento').length
  if (feriado && eventos === 0) return 'Fer'
  if (feriado) return `Fer · ${eventos}`
  return eventos === 1 ? '1 afazer' : `${eventos} afazeres`
}

function MonthsScroll({
  hoje, cursor, scrollRef, itemsDoDia, onDay, onEvent,
}: {
  hoje: Date
  cursor: Date
  scrollRef: React.RefObject<HTMLDivElement>
  itemsDoDia: (d: Date) => Item[]
  onDay: (d: Date) => void
  onEvent: (ev: CalEvent) => void
}) {
  // Do mês passado a +14 meses, como os chips: dá para descer
  // janeiro → fevereiro → março… sem trocar de página.
  const meses = Array.from({ length: 16 }, (_, i) =>
    new Date(hoje.getFullYear(), hoje.getMonth() - 1 + i, 1),
  )
  const cursorKey = `${cursor.getFullYear()}-${cursor.getMonth()}`

  // Ao entrar na vista, começa no mês do cursor (hoje, por defeito).
  useEffect(() => {
    scrollRef.current
      ?.querySelector(`[data-mes="${cursorKey}"]`)
      ?.scrollIntoView({ block: 'start' })
    // Só na montagem: navegar depois é por scroll/chips.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="gcal-months" ref={scrollRef}>
      {meses.map((mes) => {
        const ano = mes.getFullYear()
        const m = mes.getMonth()
        const ultimoDia = new Date(ano, m + 1, 0).getDate()
        const brancos = (mes.getDay() + 6) % 7 // segunda-feira primeiro
        return (
          <section
            key={`${ano}-${m}`}
            data-mes={`${ano}-${m}`}
            className="gcal-month-card"
            aria-label={`Calendário de ${MESES[m]} de ${ano}`}
          >
            <h2 className="gcal-month-head">
              {MESES[m].charAt(0).toUpperCase() + MESES[m].slice(1)} {ano}
            </h2>
            <div className="gcal-weekdays" aria-hidden="true">
              {DIAS_SEMANA_SEG.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="gcal-grid">
              {Array.from({ length: brancos }, (_, i) => (
                <span key={`b-${i}`} className="gcal-cell-blank" aria-hidden="true" />
              ))}
              {Array.from({ length: ultimoDia }, (_, i) => {
                const dia = new Date(ano, m, i + 1)
                const items = itemsDoDia(dia)
                const ehHoje = mesmoDia(dia, hoje)
                const temFeriado = items.some((it) => it.kind === 'feriado')
                const temGoogle = items.some(
                  (it) => it.kind === 'evento' && it.ev.origem === 'google',
                )
                const destaque = !temFeriado && items.length > 0
                return (
                  <div
                    key={chaveDia(dia)}
                    className={`gcal-cell${temFeriado ? ' gcal-cell-feriado' : destaque ? ' gcal-cell-destaque' : ''}${ehHoje ? ' gcal-cell-hoje' : ''}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${dataLonga(dia)}${ehHoje ? ' (hoje)' : ''}${items.length ? `, ${items.length} item(ns)` : ', livre'}`}
                    onClick={() => onDay(dia)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onDay(dia)
                      }
                    }}
                  >
                    <span className="gcal-day-num">{dia.getDate()}</span>
                    <span className="gcal-day-sub">{ehHoje ? 'hoje' : resumoDia(items)}</span>
                    {items.length > 0 && (
                      <span className="gcal-day-dots" aria-hidden="true">
                        {items.slice(0, 4).map((item, j) => (
                          <i
                            key={j}
                            style={{
                              background:
                                item.kind === 'feriado'
                                  ? COR_FERIADO
                                  : item.ev.origem === 'google'
                                    ? COR_GOOGLE
                                    : item.ev.cor,
                            }}
                          />
                        ))}
                      </span>
                    )}
                    {temGoogle && <span className="gcal-day-google" aria-hidden="true">G</span>}
                    <span className="gcal-bands">
                      {items.slice(0, 2).map((item, j) =>
                        item.kind === 'feriado' ? (
                          <span key={`f-${j}`} className="gcal-band" style={{ background: COR_FERIADO }}>
                            {item.nome}
                          </span>
                        ) : (
                          <button
                            key={item.ev.id}
                            type="button"
                            className={`gcal-band${item.ev.concluida ? ' gcal-band-done' : ''}`}
                            style={{
                              background: item.ev.origem === 'google' ? COR_GOOGLE : item.ev.cor,
                            }}
                            onClick={(e) => {
                              e.stopPropagation()
                              onEvent(item.ev)
                            }}
                          >
                            {item.ev.origem === 'google'
                              ? 'G · '
                              : item.ev.tipo === 'tarefa'
                                ? '✓ '
                                : item.ev.tipo === 'aniversario'
                                  ? '🎂 '
                                  : ''}
                            {item.ev.titulo}
                          </button>
                        ),
                      )}
                      {items.length > 2 && (
                        <span className="gcal-band-more">+{items.length - 2}</span>
                      )}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/* ================= Vista Agenda ================= */

function AgendaView({
  cursor, hoje, itemsDoDia, onOpen, onToggle,
}: {
  cursor: Date
  hoje: Date
  itemsDoDia: (d: Date) => Item[]
  onOpen: (ev: CalEvent) => void
  onToggle: (ev: CalEvent) => void
}) {
  const inicio = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const dias = Array.from({ length: 62 }, (_, i) => somarDias(inicio, i))
  let semanaAtual = ''

  return (
    <section className="gcal-agenda" aria-label="Agenda">
      <h2 className="gcal-agenda-month">{MESES[cursor.getMonth()]}</h2>
      {dias.map((dia) => {
        const items = itemsDoDia(dia)
        if (items.length === 0) return null
        const domingo = somarDias(dia, -dia.getDay())
        const sabado = somarDias(domingo, 6)
        const rotuloSemana = `${MESES[domingo.getMonth()].toUpperCase()} ${domingo.getDate()} – ${sabado.getDate()}`
        const mostrarSemana = rotuloSemana !== semanaAtual
        semanaAtual = rotuloSemana
        const ehHoje = mesmoDia(dia, hoje)
        return (
          <div key={chaveDia(dia)}>
            {mostrarSemana && <p className="gcal-agenda-week">{rotuloSemana}</p>}
            <div className="gcal-agenda-day">
              <div className="gcal-agenda-date">
                <span>{DIAS_CURTO[dia.getDay()].replace('.', '').toUpperCase()}</span>
                <strong className={ehHoje ? 'gcal-day-today' : ''}>{dia.getDate()}</strong>
              </div>
              <div className="gcal-agenda-items">
                {items.map((item, i) => (
                  <ItemCard
                    key={item.kind === 'evento' ? item.ev.id : `f-${item.data}-${i}`}
                    item={item}
                    onOpen={onOpen}
                    onToggle={onToggle}
                  />
                ))}
              </div>
            </div>
          </div>
        )
      })}
      <p className="gcal-empty">Fim da agenda deste período — usa o + para criar eventos, tarefas e aniversários.</p>
    </section>
  )
}

function ItemCard({
  item, mostrarData, onOpen, onToggle,
}: {
  item: Item
  mostrarData?: boolean
  onOpen: (ev: CalEvent) => void
  onToggle: (ev: CalEvent) => void
}) {
  if (item.kind === 'feriado') {
    const d = new Date(`${item.data}T12:00:00`)
    return (
      <div className="gcal-card" style={{ background: COR_FERIADO }}>
        <strong>{item.nome}</strong>
        <span>{mostrarData ? `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()} · ` : ''}Feriado</span>
      </div>
    )
  }
  const ev = item.ev
  const ini = new Date(ev.data_inicio)
  const quando = ev.tipo === 'aniversario'
    ? `Aniversário · ${ini.getDate()} de ${MESES[ini.getMonth()]}`
    : ev.todo_dia
      ? 'Todo o dia'
      : `${horaFmt(ev.data_inicio)}–${horaFmt(ev.data_fim)}`
  return (
    <div
      className={`gcal-card${ev.concluida ? ' gcal-card-done' : ''}`}
      style={{ background: ev.cor }}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(ev)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen(ev)
      }}
    >
      {ev.tipo === 'tarefa' && (
        <button
          type="button"
          className="gcal-task-check"
          aria-label={ev.concluida ? 'Marcar tarefa por fazer' : 'Marcar tarefa concluída'}
          aria-pressed={ev.concluida}
          onClick={(e) => {
            e.stopPropagation()
            onToggle(ev)
          }}
        >
          {ev.concluida ? '✓' : ''}
        </button>
      )}
      <span className="gcal-card-text">
        <strong>
          {ev.tipo === 'aniversario' ? '🎂 ' : ''}
          {ev.titulo}
        </strong>
        <span>
          {mostrarData ? `${ini.getDate()} de ${MESES[ini.getMonth()]} · ` : ''}
          {quando}
          {ev.origem === 'google' ? ' · Google' : ev.google_event_id ? ' · Google ✓' : ''}
          {detalhesSemConfirmacao(ev.detalhes) ? ` · ${detalhesSemConfirmacao(ev.detalhes)}` : ''}
        </span>
      </span>
    </div>
  )
}

/* ================= Vistas Dia / 3 dias / Semana ================= */

const HORA_PX = 44

function DaysView({
  dias: nDias, cursor, hoje, itemsDoDia, onOpen, onToggle, onSlot, onMudar,
}: {
  dias: number
  cursor: Date
  hoje: Date
  itemsDoDia: (d: Date) => Item[]
  onOpen: (ev: CalEvent) => void
  onToggle: (ev: CalEvent) => void
  onSlot: (dia: Date) => void
  onMudar: (delta: number) => void
}) {
  const inicio = nDias === 7 ? somarDias(cursor, -cursor.getDay()) : cursor
  const dias = Array.from({ length: nDias }, (_, i) => somarDias(inicio, i))
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Começar perto da hora atual (ou das 7h) em vez da meia-noite.
    const el = scrollRef.current
    if (el) el.scrollTop = Math.max(0, (Math.min(new Date().getHours(), 12) - 1) * HORA_PX)
  }, [nDias, cursor])

  return (
    <section className="gcal-days" aria-label={nDias === 1 ? 'Vista do dia' : nDias === 3 ? 'Vista de 3 dias' : 'Vista da semana'}>
      <div className="gcal-days-nav">
        <button type="button" aria-label="Anterior" onClick={() => onMudar(-nDias)}>‹</button>
        <span>
          {nDias === 1
            ? dataLonga(cursor)
            : `${dias[0].getDate()} – ${dias[dias.length - 1].getDate()} de ${MESES[dias[dias.length - 1].getMonth()]}`}
        </span>
        <button type="button" aria-label="Seguinte" onClick={() => onMudar(nDias)}>›</button>
      </div>
      <div className="gcal-days-head" style={{ gridTemplateColumns: `40px repeat(${nDias}, minmax(0,1fr))` }}>
        <span />
        {dias.map((dia) => (
          <span key={chaveDia(dia)} className="gcal-days-head-day">
            <small>{DIAS_CURTO[dia.getDay()].replace('.', '').toUpperCase()}</small>
            <strong className={mesmoDia(dia, hoje) ? 'gcal-day-today' : ''}>{dia.getDate()}</strong>
          </span>
        ))}
      </div>
      <div className="gcal-allday" style={{ gridTemplateColumns: `40px repeat(${nDias}, minmax(0,1fr))` }}>
        <span className="gcal-allday-label">Todo o dia</span>
        {dias.map((dia) => (
          <span key={chaveDia(dia)} className="gcal-allday-col">
            {itemsDoDia(dia)
              .filter((it) => it.kind === 'feriado' || it.ev.todo_dia || it.ev.tipo === 'aniversario')
              .map((item, i) =>
                item.kind === 'feriado' ? (
                  <span key={`f-${i}`} className="gcal-band" style={{ background: COR_FERIADO }}>{item.nome}</span>
                ) : (
                  <button
                    key={item.ev.id}
                    type="button"
                    className="gcal-band"
                    style={{ background: item.ev.cor }}
                    onClick={() => onOpen(item.ev)}
                  >
                    {item.ev.origem === 'google' ? 'G · ' : item.ev.tipo === 'aniversario' ? '🎂 ' : ''}{item.ev.titulo}
                  </button>
                ),
              )}
          </span>
        ))}
      </div>
      <div className="gcal-hours-scroll" ref={scrollRef}>
        <div className="gcal-hours" style={{ gridTemplateColumns: `40px repeat(${nDias}, minmax(0,1fr))`, height: 24 * HORA_PX }}>
          <div className="gcal-hour-labels">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} style={{ top: h * HORA_PX }}>{h === 0 ? '' : `${h}:00`}</span>
            ))}
          </div>
          {dias.map((dia) => {
            const timed = itemsDoDia(dia).filter(
              (it): it is { kind: 'evento'; ev: CalEvent } =>
                it.kind === 'evento' && !it.ev.todo_dia && it.ev.tipo !== 'aniversario',
            )
            const agora = new Date()
            return (
              <div
                key={chaveDia(dia)}
                className="gcal-day-col"
                role="button"
                tabIndex={0}
                aria-label={`Criar evento em ${dataLonga(dia)}`}
                onClick={(e) => {
                  const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect()
                  const hora = Math.min(23, Math.max(0, Math.floor((e.clientY - rect.top) / HORA_PX)))
                  const base = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), hora, 0)
                  onSlot(base)
                }}
              >
                {mesmoDia(dia, hoje) && (
                  <span
                    className="gcal-now-line"
                    style={{ top: ((agora.getHours() * 60 + agora.getMinutes()) / 60) * HORA_PX }}
                    aria-hidden="true"
                  />
                )}
                {timed.map(({ ev }, idx) => {
                  const ini = new Date(ev.data_inicio)
                  const fim = new Date(ev.data_fim)
                  const startMin = mesmoDia(ini, dia) ? ini.getHours() * 60 + ini.getMinutes() : 0
                  const endMin = mesmoDia(fim, dia) ? fim.getHours() * 60 + fim.getMinutes() : 24 * 60
                  const top = (startMin / 60) * HORA_PX
                  const height = Math.max(22, ((Math.max(endMin, startMin + 30) - startMin) / 60) * HORA_PX)
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      className={`gcal-event-block${ev.concluida ? ' gcal-band-done' : ''}`}
                      style={{
                        background: ev.cor,
                        top,
                        height,
                        left: 2 + (idx % 3) * 6,
                        right: 2,
                        zIndex: 2 + idx,
                      }}
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpen(ev)
                      }}
                    >
                      <strong>{ev.origem === 'google' ? 'G · ' : ev.tipo === 'tarefa' ? '✓ ' : ''}{ev.titulo}</strong>
                      <span>
                        {horaFmt(ev.data_inicio)}–{horaFmt(ev.data_fim)}
                        {ev.origem === 'google' ? ' · Google' : ''}
                      </span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
      <p className="gcal-days-hint">Toca numa hora vazia para criar um evento. Tarefas concluem-se na Agenda.</p>
    </section>
  )
}

/* ================= Menu do calendário (vistas + calendários) ================= */

function CalendarMenu({
  view, filtros, email, foto, iniciais, onClose, onView, onFiltros,
}: {
  view: View
  filtros: Filtros
  email: string
  foto: string | null
  iniciais: string
  onClose: () => void
  onView: (v: View) => void
  onFiltros: (f: Filtros) => void
}) {
  const vistas: { id: View; label: string; icon: string }[] = [
    { id: 'agenda', label: 'Agenda', icon: '☰' },
    { id: 'dia', label: 'Dia', icon: '▤' },
    { id: '3dias', label: '3 dias', icon: '▥' },
    { id: 'semana', label: 'Semana', icon: '▦' },
    { id: 'mes', label: 'Mês', icon: '▩' },
  ]
  const calendarios: { key: keyof Filtros; label: string; cor: string }[] = [
    { key: 'meu', label: 'O meu calendário', cor: '#a8c3e8' },
    { key: 'tarefas', label: 'Tarefas', cor: '#8fd0c2' },
    { key: 'aniversarios', label: 'Aniversários', cor: '#ecd9ae' },
    { key: 'feriados', label: 'Feriados', cor: COR_FERIADO },
    { key: 'google', label: 'Google Calendar', cor: COR_GOOGLE },
  ]
  return (
    <div className="gcal-drawer-root">
      <button type="button" className="gcal-drawer-backdrop" aria-label="Fechar o menu do calendário" onClick={onClose} />
      <aside className="gcal-drawer" role="dialog" aria-modal="true" aria-label="Menu do calendário">
        <h2 className="gcal-drawer-title">Calendário</h2>
        <nav aria-label="Vistas">
          {vistas.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`gcal-drawer-item${view === v.id ? ' gcal-drawer-item-active' : ''}`}
              aria-current={view === v.id ? 'page' : undefined}
              onClick={() => onView(v.id)}
            >
              <span aria-hidden="true">{v.icon}</span> {v.label}
            </button>
          ))}
        </nav>
        <div className="gcal-drawer-sep" />
        <div className="gcal-drawer-account">
          {foto ? <img src={foto} alt="" /> : <span aria-hidden="true">{iniciais || '?'}</span>}
          <span>{email}</span>
        </div>
        <div aria-label="Calendários visíveis">
          {calendarios.map((c) => (
            <label key={c.key} className="gcal-drawer-check">
              <input
                type="checkbox"
                checked={filtros[c.key]}
                onChange={(e) => onFiltros({ ...filtros, [c.key]: e.target.checked })}
                style={{ accentColor: c.cor }}
              />
              <span>{c.label}</span>
            </label>
          ))}
        </div>
      </aside>
    </div>
  )
}

/* ================= Editor (criar/editar) ================= */

function paraInputData(iso: string): string {
  return chaveDia(new Date(iso))
}
function paraInputHora(iso: string): string {
  return horaFmt(iso)
}
function deInputs(data: string, hora: string): Date {
  return new Date(`${data}T${hora || '00:00'}:00`)
}

function EventEditor({
  initial, isNew, googleConfigurado, googleLigado, onClose, onSave, onDelete,
}: {
  initial: CalEvent
  isNew: boolean
  googleConfigurado: boolean
  googleLigado: boolean
  onClose: () => void
  onSave: (ev: CalEvent, sincronizarGoogle: boolean) => void
  onDelete?: () => void
}) {
  const [tipo, setTipo] = useState<CalTipo>(initial.tipo)
  const [titulo, setTitulo] = useState(initial.titulo)
  const [detalhes, setDetalhes] = useState(() =>
    detalhesSemConfirmacao(detalhesSemLocal(initial.detalhes)),
  )
  const [local, setLocal] = useState(() => initial.local ?? localDosDetalhes(initial.detalhes))
  const [todoDia, setTodoDia] = useState(initial.todo_dia)
  const [dataIni, setDataIni] = useState(paraInputData(initial.data_inicio))
  const [horaIni, setHoraIni] = useState(paraInputHora(initial.data_inicio))
  const [dataFim, setDataFim] = useState(paraInputData(initial.data_fim))
  const [horaFim, setHoraFim] = useState(paraInputHora(initial.data_fim))
  const [cor, setCor] = useState(initial.cor)
  const [notif, setNotif] = useState<string>(
    initial.notificacao_minutos === null ? '' : String(initial.notificacao_minutos),
  )
  const [concluida, setConcluida] = useState(initial.concluida)
  const [erro, setErro] = useState('')
  const [confirmarApagar, setConfirmarApagar] = useState(false)
  // Novo evento com Google ligado: guardar também lá, por omissão.
  // Evento já sincronizado: manter a sincronização, por omissão.
  const [sincronizarGoogle, setSincronizarGoogle] = useState(
    isNew ? googleLigado : Boolean(initial.google_event_id),
  )

  function mudarTipo(novo: CalTipo) {
    setTipo(novo)
    if (novo === 'aniversario') {
      setTodoDia(true)
      if (notif === '30') setNotif('0')
    }
    if (isNew) setCor(COR_PADRAO[novo])
  }

  function guardar() {
    if (!titulo.trim()) {
      setErro(tipo === 'aniversario' ? 'Escreve o nome da pessoa.' : 'Escreve um título.')
      return
    }
    let inicio: Date
    let fim: Date
    if (tipo === 'aniversario') {
      inicio = deInputs(dataIni, '00:00')
      fim = new Date(inicio.getTime() + 24 * 60 * 60 * 1000)
    } else if (tipo === 'tarefa') {
      inicio = deInputs(dataIni, todoDia ? '00:00' : horaIni)
      fim = new Date(inicio.getTime() + 60 * 60 * 1000)
    } else if (todoDia) {
      inicio = deInputs(dataIni, '00:00')
      fim = deInputs(dataFim, '00:00')
      if (fim <= inicio) fim = new Date(inicio.getTime() + 24 * 60 * 60 * 1000)
    } else {
      inicio = deInputs(dataIni, horaIni)
      fim = deInputs(dataFim, horaFim)
      if (fim <= inicio) {
        setErro('A hora de fim tem de ser depois da hora de início.')
        return
      }
    }
    onSave(
      {
        ...initial,
      tipo,
      titulo: titulo.trim(),
      // A marca de confirmação (home) não se edita aqui: volta a
      // entrar se o evento/tarefa continuar confirmado.
      detalhes: detalhesComConfirmacao(
        detalhesComLocal(detalhes, local),
        (tipo === 'tarefa' ? concluida : tipo === 'evento' && initial.concluida)
          ? confirmadoEm(initial)
          : null,
      ),
      data_inicio: inicio.toISOString(),
      data_fim: fim.toISOString(),
      todo_dia: tipo === 'aniversario' ? true : todoDia,
      cor,
      notificacao_minutos: notif === '' ? null : Number(notif),
        // Evento confirmado na home continua confirmado ao editar;
        // aniversário nunca se confirma (repete todos os anos).
        concluida:
          tipo === 'tarefa' ? concluida : tipo === 'evento' ? initial.concluida : false,
      },
      sincronizarGoogle && tipo !== 'tarefa',
    )
  }

  const tabs: { id: CalTipo; label: string }[] = [
    { id: 'evento', label: 'Evento' },
    { id: 'tarefa', label: 'Tarefa' },
    { id: 'aniversario', label: 'Aniversário' },
  ]

  return (
    <div className="gcal-sheet-root" role="dialog" aria-modal="true" aria-label={isNew ? 'Criar' : 'Editar'}>
      <div className="gcal-sheet">
        <div className="gcal-sheet-head">
          <button type="button" className="gcal-sheet-close" aria-label="Cancelar" onClick={onClose}>✕</button>
          <span className="gcal-sheet-grip" aria-hidden="true" />
          <button type="button" className="gcal-sheet-save" onClick={guardar}>Guardar</button>
        </div>

        <input
          className="gcal-sheet-title"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder={tipo === 'aniversario' ? 'Adicione o nome' : 'Adicione título'}
          aria-label={tipo === 'aniversario' ? 'Nome' : 'Título'}
          autoFocus={isNew}
        />

        <div className="gcal-sheet-tabs" role="tablist" aria-label="Tipo">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tipo === t.id}
              className={tipo === t.id ? 'gcal-tab-active' : ''}
              onClick={() => mudarTipo(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {erro && <p className="gcal-sheet-error" role="alert">{erro}</p>}

        {tipo !== 'aniversario' && (
          <label className="gcal-sheet-row gcal-sheet-toggle">
            <span>🕐 Todo o dia</span>
            <input
              type="checkbox"
              checked={todoDia}
              onChange={(e) => setTodoDia(e.target.checked)}
              aria-label="Todo o dia"
            />
          </label>
        )}

        <div className="gcal-sheet-row">
          <span aria-hidden="true">📅</span>
          <input type="date" value={dataIni} onChange={(e) => setDataIni(e.target.value)} aria-label="Data de início" />
          {tipo !== 'aniversario' && !todoDia && (
            <input type="time" value={horaIni} onChange={(e) => setHoraIni(e.target.value)} aria-label="Hora de início" />
          )}
        </div>

        {tipo === 'evento' && (
          <div className="gcal-sheet-row">
            <span aria-hidden="true">🏁</span>
            <input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} aria-label="Data de fim" />
            {!todoDia && (
              <input type="time" value={horaFim} onChange={(e) => setHoraFim(e.target.value)} aria-label="Hora de fim" />
            )}
          </div>
        )}

        {tipo === 'aniversario' && (
          <p className="gcal-sheet-hint">Repete todos os anos nesta data. 🎂</p>
        )}

        <label className="gcal-sheet-row">
          <span aria-hidden="true">🔔</span>
          <select value={notif} onChange={(e) => setNotif(e.target.value)} aria-label="Notificação">
            <option value="">Sem notificação</option>
            {tipo === 'aniversario' ? (
              <>
                <option value="0">Dia do evento às 9:00</option>
                <option value="10080">1 semana antes às 9:00</option>
              </>
            ) : (
              <>
                <option value="0">À hora de início</option>
                <option value="10">10 minutos antes</option>
                <option value="30">30 minutos antes</option>
                <option value="60">1 hora antes</option>
                <option value="1440">1 dia antes</option>
                <option value="10080">1 semana antes</option>
              </>
            )}
          </select>
        </label>

        <div className="gcal-sheet-row">
          <span aria-hidden="true">🎨</span>
          <div className="gcal-colors" role="radiogroup" aria-label="Cor">
            {CORES.map((c) => (
              <button
                key={c.valor}
                type="button"
                role="radio"
                aria-checked={cor === c.valor}
                aria-label={`Cor ${c.nome}`}
                className={cor === c.valor ? 'gcal-color-active' : ''}
                style={{ background: c.valor }}
                onClick={() => setCor(c.valor)}
              />
            ))}
          </div>
        </div>

        <label className="gcal-sheet-row gcal-sheet-details">
          <span aria-hidden="true">📍</span>
          <input
            type="text"
            value={local}
            onChange={(e) => setLocal(e.target.value)}
            placeholder="Local (aparece na aba Mapas)"
            aria-label="Local"
            autoComplete="off"
          />
        </label>

        <label className="gcal-sheet-row gcal-sheet-details">
          <span aria-hidden="true">📝</span>
          <textarea
            value={detalhes}
            onChange={(e) => setDetalhes(e.target.value)}
            placeholder="Detalhes (notas…)"
            aria-label="Detalhes"
            rows={2}
          />
        </label>

        {tipo === 'tarefa' && !isNew && (
          <label className="gcal-sheet-row gcal-sheet-toggle">
            <span>✓ Concluída</span>
            <input
              type="checkbox"
              checked={concluida}
              onChange={(e) => setConcluida(e.target.checked)}
              aria-label="Tarefa concluída"
            />
          </label>
        )}

        {tipo !== 'tarefa' && (
          <>
            <label className="gcal-sheet-row gcal-sheet-toggle">
              <span>
                <span className="gcal-google-mark" aria-hidden="true">G</span> Guardar também no
                Google Calendar
              </span>
              <input
                type="checkbox"
                checked={sincronizarGoogle && googleLigado}
                disabled={!googleLigado}
                onChange={(e) => setSincronizarGoogle(e.target.checked)}
                aria-label="Guardar também no Google Calendar"
              />
            </label>
            {!googleConfigurado ? (
              <p className="gcal-sheet-hint">Ligação Google por configurar.</p>
            ) : !googleLigado ? (
              <p className="gcal-sheet-hint">
                Liga o teu Google Calendar no topo do calendário para guardares também lá.
              </p>
            ) : initial.google_event_id && !sincronizarGoogle ? (
              <p className="gcal-sheet-hint">
                Ao guardar, a cópia deste evento no Google Calendar é apagada.
              </p>
            ) : null}
          </>
        )}
        {tipo === 'tarefa' && googleLigado && (
          <p className="gcal-sheet-hint">
            As tarefas ficam só na app — o Google Calendar não tem tarefas (isso é o Google Tasks).
          </p>
        )}

        {onDelete && (
          confirmarApagar ? (
            <div className="gcal-sheet-delete-confirm">
              <span>Apagar mesmo?</span>
              <button type="button" onClick={() => setConfirmarApagar(false)}>Cancelar</button>
              <button type="button" className="gcal-sheet-delete-yes" onClick={onDelete}>Apagar</button>
            </div>
          ) : (
            <button type="button" className="gcal-sheet-delete" onClick={() => setConfirmarApagar(true)}>
              🗑 Apagar {tipo === 'aniversario' ? 'aniversário' : tipo}
            </button>
          )
        )}
      </div>
    </div>
  )
}


/* ================= Evento do Google (só leitura) ================= */

function GoogleEventSheet({ ev, onClose }: { ev: CalEvent; onClose: () => void }) {
  const ini = new Date(ev.data_inicio)
  const quando = ev.todo_dia
    ? `${dataLonga(ini)} · Todo o dia`
    : `${dataLonga(ini)} · ${horaFmt(ev.data_inicio)}–${horaFmt(ev.data_fim)}`
  return (
    <div className="gcal-sheet-root" role="dialog" aria-modal="true" aria-label="Evento do Google Calendar">
      <div className="gcal-sheet">
        <div className="gcal-sheet-head">
          <button type="button" className="gcal-sheet-close" aria-label="Fechar" onClick={onClose}>✕</button>
          <span className="gcal-sheet-grip" aria-hidden="true" />
          <span className="gcal-google-chip">
            <span className="gcal-google-mark" aria-hidden="true">G</span> Google
          </span>
        </div>
        <h2 className="gcal-google-title">{ev.titulo}</h2>
        <p className="gcal-sheet-hint">🕐 {quando}</p>
        {detalhesSemConfirmacao(ev.detalhes) && (
          <p className="gcal-sheet-hint">📝 {detalhesSemConfirmacao(ev.detalhes)}</p>
        )}
        <p className="gcal-sheet-hint">
          Evento do teu Google Calendar — aqui é só leitura por agora. Para editar ou apagar,
          usa o Google Calendar.
        </p>
        {ev.html_link && (
          <a
            className="gcal-google-open"
            href={ev.html_link}
            target="_blank"
            rel="noreferrer"
          >
            Abrir no Google Calendar
          </a>
        )}
      </div>
    </div>
  )
}
