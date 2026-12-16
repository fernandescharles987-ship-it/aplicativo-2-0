import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { fetchEvents, saveEvent, type CalEvent } from '../lib/calendar'
import {
  COR_GOOGLE,
  connectGoogleCalendar,
  disconnectGoogleCalendar,
  fetchGoogleEvents,
  getGoogleConnectionState,
  getStoredGoogleToken,
  googleConfigured,
} from '../lib/googleCalendar'
import {
  achievedCents,
  fetchGoals,
  formatEur,
  goalProgress,
  isAtRisk,
  remainingCents,
  type GoalsState,
} from '../lib/goals'
import { localDoEvento } from '../lib/maps'
import { BrandMark } from '../components/Loading'
import {
  eventosSemTarefasDoDia,
  miniCalendario,
  objetivosEmDestaque,
  proximoEvento,
  resumoHome,
  resumoObjetivosHome,
  rotuloContagem,
  rotuloPrazo,
  saudacao,
  tarefasDoDia,
} from '../lib/home'

interface Props {
  user: User
  nome: string
  onOpenCalendar: () => void
  onOpenGoals: () => void
  onOpenMaps: () => void
  /** Abre o Calendário já com o editor de novo evento. */
  onNovoEvento: () => void
  /** Abre os Objetivos já com a criação de objetivo. */
  onNovoObjetivo: () => void
}

const fmtHora = new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit' })
const fmtDataLonga = new Intl.DateTimeFormat('pt-PT', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})
const fmtMes = new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' })
const fmtDiaCurto = new Intl.DateTimeFormat('pt-PT', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const LETRAS_SEMANA = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] // segunda → domingo

function rotuloHora(ev: CalEvent): string {
  if (ev.todo_dia || ev.tipo === 'aniversario') return 'Todo o dia'
  const ini = new Date(ev.data_inicio)
  const fim = new Date(ev.data_fim)
  const a = fmtHora.format(ini)
  const b = fmtHora.format(fim)
  return a === b ? a : `${a}–${b}`
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

function rotuloDiaSelecionado(data: Date, agora: Date): string {
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())
  const amanha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1)
  if (data.getTime() === hoje.getTime()) return 'Hoje'
  if (data.getTime() === amanha.getTime()) return 'Amanhã'
  return capitalizar(fmtDiaCurto.format(data).replace('.', ''))
}

/**
 * Página inicial (estilo preto e branco aprovado por Fernandes
 * em 2026-12-16, a partir do reel fintech que ele mandou; versão
 * própria, sem marca de terceiros): zona superior preta com
 * saudação, data e o total guardado nos objetivos (rotulado
 * como tal — contas ainda não existem, nada de saldo inventado),
 * cartão bege do objetivo mais urgente a atravessar a fronteira
 * preto/branco e folha branca de cantos muito arredondados com
 * as ferramentas: próximo compromisso com contagem, ações
 * rápidas, resumo em números, eventos de hoje, tarefas de hoje
 * com caixa para concluir, objetivos com totais e poupança
 * necessária e mini-calendário do mês. Navegação inferior em
 * pílula preta flutuante só nesta página (Início, Calendário,
 * Objetivos, Mapas); o menu lateral continua a ser a navegação
 * completa. Só dados reais; atualiza sozinha como o resto.
 */
export default function HomePage({
  user,
  nome,
  onOpenCalendar,
  onOpenGoals,
  onOpenMaps,
  onNovoEvento,
  onNovoObjetivo,
}: Props) {
  // Eventos da app separados dos do Google: concluir uma tarefa
  // grava com saveEvent sobre a lista da app (nunca mistura os do
  // Google, que são de só leitura, na cache local).
  const [eventosApp, setEventosApp] = useState<CalEvent[] | null>(null)
  const [eventosGoogle, setEventosGoogle] = useState<CalEvent[]>([])
  const [objetivos, setObjetivos] = useState<GoalsState | null>(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [agora, setAgora] = useState(() => new Date())
  const [diaSel, setDiaSel] = useState<Date | null>(null)
  const [aGravarTarefa, setAGravarTarefa] = useState('')
  const [googleLigado, setGoogleLigado] = useState(
    () => getGoogleConnectionState(user.id) !== null || getStoredGoogleToken(user.id) !== null,
  )
  const [googleBusy, setGoogleBusy] = useState('')
  const assinaturaRef = useRef('')
  const carregarRef = useRef<() => Promise<void>>(async () => {})

  const carregar = useCallback(async () => {
    const hoje = new Date()
    const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
    // Janela Google: mês inteiro (mini-calendário) e próximos dias.
    const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
    const fimMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1)
    const limite = new Date(
      Math.max(fimMes.getTime(), inicioHoje.getTime() + 9 * 24 * 60 * 60 * 1000),
    )
    const [{ events: daApp }, estadoObjetivos] = await Promise.all([
      fetchEvents(user),
      fetchGoals(user),
    ])
    let doGoogle: CalEvent[] = []
    // Eventos Google só se a ligação já existir neste dispositivo
    // (nunca abrir a janela do Google sozinha a partir da home).
    const token = getStoredGoogleToken(user.id)
    if (token) {
      try {
        const buscados = await fetchGoogleEvents(user.id, token, inicioMes, limite)
        const sincronizados = new Set(
          daApp.map((ev) => ev.google_event_id).filter((id): id is string => Boolean(id)),
        )
        doGoogle = buscados.filter((ev) => !sincronizados.has(ev.google_event_id ?? ''))
      } catch {
        /* Google indisponível: os eventos da app chegam */
      }
    }
    const assinatura = JSON.stringify([
      daApp.map((ev) => [ev.id, ev.data_inicio, ev.data_fim, ev.titulo, ev.tipo, ev.concluida, ev.local ?? '']),
      doGoogle.map((ev) => [ev.id, ev.data_inicio, ev.titulo]),
      estadoObjetivos.goals.map((g) => [g.id, g.updated_at]),
      estadoObjetivos.movements.length,
      estadoObjetivos.phases.map((p) => [p.id, p.estado]),
    ])
    if (assinatura !== assinaturaRef.current) {
      assinaturaRef.current = assinatura
      setEventosApp(daApp)
      setEventosGoogle(doGoogle)
      setObjetivos(estadoObjetivos)
    }
    setGoogleLigado(
      getGoogleConnectionState(user.id) !== null || getStoredGoogleToken(user.id) !== null,
    )
    setAgora(new Date())
    setErro('')
  }, [user])
  carregarRef.current = carregar

  useEffect(() => {
    let active = true
    let inFlight = false
    async function ciclo() {
      if (!active || inFlight) return
      if (document.visibilityState !== 'visible') return
      inFlight = true
      try {
        await carregarRef.current()
      } catch {
        if (active) setErro('Não foi possível atualizar agora. Tenta outra vez daqui a pouco.')
      } finally {
        inFlight = false
      }
    }
    void ciclo()
    const id = window.setInterval(ciclo, 30_000)
    document.addEventListener('visibilitychange', ciclo)
    window.addEventListener('focus', ciclo)
    window.addEventListener('pageshow', ciclo)
    window.addEventListener('online', ciclo)
    return () => {
      active = false
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', ciclo)
      window.removeEventListener('focus', ciclo)
      window.removeEventListener('pageshow', ciclo)
      window.removeEventListener('online', ciclo)
    }
  }, [user])

  const eventos = useMemo(
    () => (eventosApp ? [...eventosApp, ...eventosGoogle] : null),
    [eventosApp, eventosGoogle],
  )
  const hoje = useMemo(
    () => (eventos ? eventosSemTarefasDoDia(eventos, agora) : []),
    [eventos, agora],
  )
  const tarefas = useMemo(
    () => (eventos ? tarefasDoDia(eventos, agora) : []),
    [eventos, agora],
  )
  const resumo = useMemo(
    () => (eventos ? resumoHome(eventos, agora) : null),
    [eventos, agora],
  )
  const proximo = useMemo(
    () => (eventos ? proximoEvento(eventos, agora) : null),
    [eventos, agora],
  )
  const destaque = useMemo(
    () => (objetivos ? objetivosEmDestaque(objetivos, agora) : []),
    [objetivos, agora],
  )
  const resumoObjetivos = useMemo(
    () => (objetivos ? resumoObjetivosHome(objetivos, agora) : null),
    [objetivos, agora],
  )
  const mini = useMemo(
    () => (eventos ? miniCalendario(eventos, agora) : []),
    [eventos, agora],
  )
  const diaEscolhido = diaSel ?? new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())
  const eventosDiaEscolhido = useMemo(
    () =>
      eventos
        ? [...eventosSemTarefasDoDia(eventos, diaEscolhido), ...tarefasDoDia(eventos, diaEscolhido)].sort(
            (a, b) => {
              const aDia = a.todo_dia || a.tipo === 'aniversario' ? 0 : 1
              const bDia = b.todo_dia || b.tipo === 'aniversario' ? 0 : 1
              if (aDia !== bDia) return aDia - bDia
              return a.data_inicio.localeCompare(b.data_inicio)
            },
          )
        : [],
    // diaEscolhido muda com agora; a chave é o dia, não o objeto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventos, diaEscolhido.getTime()],
  )
  const aCarregar = eventos === null && objetivos === null && !erro

  /** Concluir/desfazer tarefa aqui mesmo, com a mesma escrita confirmada do Calendário. */
  async function alternarTarefa(ev: CalEvent) {
    if (!eventosApp || aGravarTarefa) return
    setAGravarTarefa(ev.id)
    setAviso('')
    try {
      const res = await saveEvent(user, { ...ev, concluida: !ev.concluida }, eventosApp)
      assinaturaRef.current = ''
      setEventosApp(res.events)
      if (res.conflito) setAviso(res.conflito)
      else if (res.localOnly)
        setAviso(
          'Guardado neste dispositivo, a aguardar confirmação do servidor. Sincroniza sozinho quando a ligação voltar.',
        )
    } catch {
      setAviso('Não foi possível guardar a tarefa agora. Tenta outra vez.')
    } finally {
      setAGravarTarefa('')
    }
  }

  /** Ligar/desligar o Google Calendar a partir da home (mesma ligação do Calendário). */
  async function alternarGoogle() {
    if (googleBusy) return
    setAviso('')
    try {
      if (googleLigado) {
        setGoogleBusy('A desligar…')
        await disconnectGoogleCalendar(user.id)
        setGoogleLigado(false)
        assinaturaRef.current = ''
        setEventosGoogle([])
        setAviso('Google Calendar desligado neste dispositivo.')
      } else {
        setGoogleBusy('A ligar…')
        await connectGoogleCalendar(user.id, true)
        setGoogleLigado(true)
        assinaturaRef.current = ''
        await carregar()
        setAviso('Google Calendar ligado. Os teus eventos do Google aparecem aqui e no Calendário.')
      }
    } catch (err) {
      setAviso(
        err instanceof Error ? err.message : 'Não foi possível ligar ao Google. Tenta outra vez.',
      )
    } finally {
      setGoogleBusy('')
    }
  }

  const proximoLocal = proximo ? localDoEvento(proximo.ev) : ''

  return (
    <main className="home">
      {/* Zona preta: saudação, data e guardado nos objetivos */}
      <header className="home-hero">
        <div className="home-hero-top">
          <div className="home-hero-id">
            <h1 className="home-greeting">{saudacao(agora, nome)}</h1>
            <p className="home-date">{capitalizar(fmtDataLonga.format(agora))}</p>
          </div>
          <button
            type="button"
            className="home-hero-plus"
            aria-label="Novo evento"
            onClick={onNovoEvento}
          >
            <IconPlus />
          </button>
        </div>
        <p className="home-balance-label">Guardado nos objetivos</p>
        <p className="home-balance">
          {aCarregar
            ? '—'
            : resumoObjetivos
              ? formatEur(resumoObjetivos.totalGuardadoCents)
              : '—'}
        </p>
        <p className="home-balance-sub">
          {aCarregar
            ? 'A ver os teus objetivos…'
            : !resumoObjetivos || resumoObjetivos.ativos === 0
              ? 'Ainda sem objetivos ativos'
              : `${resumoObjetivos.ativos} ${resumoObjetivos.ativos === 1 ? 'objetivo ativo' : 'objetivos ativos'} · faltam ${formatEur(resumoObjetivos.totalFaltaCents)}`}
        </p>
      </header>

      {/* Cartão bege do objetivo mais urgente, a atravessar a
          fronteira preto/branco (logotipo FP próprio) */}
      <button
        type="button"
        className="home-bankcard"
        onClick={resumoObjetivos?.urgente ? onOpenGoals : onNovoObjetivo}
      >
        <span className="home-bankcard-top">
          <span className="home-bankcard-brand">
            <span className="home-bankcard-mark" aria-hidden="true"><BrandMark size={24} /></span>
            Finanças Pessoais
          </span>
          <svg
            className="home-bankcard-waves"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M6 8.5a5 5 0 0 1 0 7" />
            <path d="M9.5 6a8.5 8.5 0 0 1 0 12" />
            <path d="M13 3.5a12 12 0 0 1 0 17" />
          </svg>
        </span>
        {aCarregar ? (
          <span className="home-bankcard-name">A carregar os objetivos…</span>
        ) : resumoObjetivos?.urgente ? (
          <>
            <span className="home-bankcard-label">Objetivo mais urgente</span>
            <span className="home-bankcard-name">{resumoObjetivos.urgente.nome}</span>
            <span className="home-bankcard-progress" aria-hidden="true">
              <span
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(
                      0,
                      objetivos
                        ? goalProgress(
                            resumoObjetivos.urgente,
                            objetivos.movements,
                            objetivos.phases,
                          )
                        : 0,
                    ),
                  )}%`,
                }}
              />
            </span>
            <span className="home-bankcard-bottom">
              <span>
                {objetivos
                  ? `${formatEur(achievedCents(resumoObjetivos.urgente.id, objetivos.movements))} de ${formatEur(resumoObjetivos.urgente.valor_alvo_cents)}`
                  : ''}
                {rotuloPrazo(resumoObjetivos.urgente, agora)
                  ? ` · ${rotuloPrazo(resumoObjetivos.urgente, agora)}`
                  : ''}
              </span>
              <span className="home-bankcard-pct">
                {objetivos
                  ? `${Math.round(goalProgress(resumoObjetivos.urgente, objetivos.movements, objetivos.phases))}%`
                  : ''}
              </span>
            </span>
          </>
        ) : (
          <>
            <span className="home-bankcard-label">Objetivos</span>
            <span className="home-bankcard-name">Cria o teu primeiro objetivo</span>
            <span className="home-bankcard-bottom">
              <span>Toca para começar a guardar</span>
            </span>
          </>
        )}
      </button>

      {/* Folha branca com as ferramentas */}
      <div className="home-sheet">
      {/* Próximo compromisso com contagem */}
      <section className="home-next" aria-label="Próximo compromisso">
        {aCarregar ? (
          <p className="home-hero-next">A ver o teu dia…</p>
        ) : proximo ? (
          <div className="home-hero-next">
            <span className="home-hero-label">
              {proximo.aDecorrer ? 'A decorrer agora' : 'A seguir'}
              {!proximo.aDecorrer && (
                <strong className="home-hero-count">{rotuloContagem(proximo.inicio, agora)}</strong>
              )}
            </span>
            <button type="button" className="home-hero-event" onClick={onOpenCalendar}>
              <span
                className="home-row-bar"
                style={{
                  background: proximo.ev.origem === 'google' ? COR_GOOGLE : proximo.ev.cor,
                }}
                aria-hidden="true"
              />
              <span className="home-row-main">
                <span className="home-row-title">
                  {proximo.ev.origem === 'google' ? 'G · ' : ''}
                  {proximo.ev.titulo}
                </span>
                <span className="home-row-sub">
                  {rotuloDiaSelecionado(
                    new Date(
                      proximo.inicio.getFullYear(),
                      proximo.inicio.getMonth(),
                      proximo.inicio.getDate(),
                    ),
                    agora,
                  )}{' '}
                  · {rotuloHora(proximo.ev)}
                  {proximoLocal ? ` · ${proximoLocal}` : ''}
                </span>
              </span>
              <Chevron />
            </button>
            {proximoLocal && (
              <button type="button" className="home-map-btn" onClick={onOpenMaps}>
                Ver no mapa
              </button>
            )}
          </div>
        ) : (
          <p className="home-hero-next">Sem compromissos com hora a caminho.</p>
        )}
      </section>

      {erro && (
        <p className="home-note" role="alert">
          {erro}
        </p>
      )}
      {aviso && (
        <p className="home-note home-note-info" role="status">
          {aviso}
        </p>
      )}

      {/* Ações rápidas */}
      <nav className="home-actions" aria-label="Ações rápidas">
        <button type="button" className="home-action home-action-main" onClick={onNovoEvento}>
          <span className="home-action-icon"><IconPlus /></span>
          Novo evento
        </button>
        <button type="button" className="home-action" onClick={onNovoObjetivo}>
          <span className="home-action-icon"><IconTarget /></span>
          Novo objetivo
        </button>
        <button type="button" className="home-action" onClick={onOpenMaps}>
          <span className="home-action-icon"><IconMap /></span>
          Mapas
        </button>
        {googleConfigured && (
          <button
            type="button"
            className={`home-action${googleLigado ? ' home-action-on' : ''}`}
            onClick={() => void alternarGoogle()}
            disabled={Boolean(googleBusy)}
            aria-pressed={googleLigado}
          >
            <span className="home-action-icon home-action-g" aria-hidden="true">G</span>
            {googleBusy || (googleLigado ? 'Google ligado' : 'Ligar Google')}
          </button>
        )}
      </nav>

      {/* Resumo em números */}
      <section className="home-stats" aria-label="Resumo">
        <div className="home-stat">
          <strong>{resumo ? resumo.eventosHoje : '—'}</strong>
          <span>eventos hoje</span>
        </div>
        <div className="home-stat">
          <strong>{resumo ? resumo.tarefasPorFazer : '—'}</strong>
          <span>tarefas por fazer</span>
        </div>
        <div className="home-stat">
          <strong>{resumo ? resumo.proximos7Dias : '—'}</strong>
          <span>próximos 7 dias</span>
        </div>
      </section>

      {/* Hoje (eventos; tarefas têm bloco próprio) */}
      <section className="home-card" aria-label="Hoje">
        <div className="home-card-head">
          <h2>Hoje</h2>
          <button type="button" className="home-link" onClick={onOpenCalendar}>
            Calendário
          </button>
        </div>
        {aCarregar ? (
          <div className="home-skeletons" aria-label="A carregar os eventos de hoje">
            <span />
            <span />
          </div>
        ) : hoje.length === 0 ? (
          <p className="home-empty">Sem eventos hoje.</p>
        ) : (
          <ul className="home-timeline">
            {hoje.map((ev) => {
              const local = localDoEvento(ev)
              const passado =
                !ev.todo_dia &&
                ev.tipo !== 'aniversario' &&
                new Date(ev.data_fim).getTime() <= agora.getTime()
              return (
                <li key={ev.id} className={passado ? 'home-past' : undefined}>
                  <span className="home-time">
                    {ev.todo_dia || ev.tipo === 'aniversario'
                      ? 'Dia todo'
                      : fmtHora.format(new Date(ev.data_inicio))}
                  </span>
                  <span className="home-timeline-body">
                    <button type="button" className="home-row" onClick={onOpenCalendar}>
                      <span
                        className="home-row-bar"
                        style={{ background: ev.origem === 'google' ? COR_GOOGLE : ev.cor }}
                        aria-hidden="true"
                      />
                      <span className="home-row-main">
                        <span className="home-row-title">
                          {ev.origem === 'google' ? 'G · ' : ''}
                          {ev.titulo}
                        </span>
                        <span className="home-row-sub">
                          {rotuloHora(ev)}
                          {local ? ` · ${local}` : ''}
                        </span>
                      </span>
                      <Chevron />
                    </button>
                    {local && (
                      <button type="button" className="home-map-btn" onClick={onOpenMaps}>
                        Ver no mapa
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Tarefas de hoje, concluir aqui mesmo */}
      {!aCarregar && tarefas.length > 0 && (
        <section className="home-card" aria-label="Tarefas de hoje">
          <div className="home-card-head">
            <h2>Tarefas de hoje</h2>
            <span className="home-card-count">
              {tarefas.filter((t) => t.concluida).length}/{tarefas.length} feitas
            </span>
          </div>
          <ul className="home-list">
            {tarefas.map((ev) => (
              <li key={ev.id} className="home-task">
                <button
                  type="button"
                  className={`home-check${ev.concluida ? ' home-check-done' : ''}`}
                  aria-pressed={ev.concluida}
                  aria-label={
                    ev.concluida
                      ? `Marcar «${ev.titulo}» por fazer`
                      : `Marcar «${ev.titulo}» concluída`
                  }
                  disabled={aGravarTarefa === ev.id}
                  onClick={() => void alternarTarefa(ev)}
                >
                  {ev.concluida ? '✓' : ''}
                </button>
                <span className="home-row-main">
                  <span
                    className={`home-row-title${ev.concluida ? ' home-task-done' : ''}`}
                  >
                    {ev.titulo}
                  </span>
                  <span className="home-row-sub">{rotuloHora(ev)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Objetivos: totais, urgente e destaque */}
      <section className="home-card" aria-label="Objetivos">
        <div className="home-card-head">
          <h2>Objetivos</h2>
          <button type="button" className="home-link" onClick={onOpenGoals}>
            Ver todos
          </button>
        </div>
        {aCarregar ? (
          <div className="home-skeletons" aria-label="A carregar os objetivos">
            <span />
            <span />
          </div>
        ) : !resumoObjetivos || resumoObjetivos.ativos === 0 ? (
          <>
            <p className="home-empty">Ainda sem objetivos ativos.</p>
            <button type="button" className="home-map-btn home-map-btn-plain" onClick={onNovoObjetivo}>
              Criar o primeiro objetivo
            </button>
          </>
        ) : (
          <>
            <div className="home-goals-totals">
              <div>
                <span>Guardado</span>
                <strong>{formatEur(resumoObjetivos.totalGuardadoCents)}</strong>
              </div>
              <div>
                <span>Em falta</span>
                <strong>{formatEur(resumoObjetivos.totalFaltaCents)}</strong>
              </div>
              <div>
                <span>Ativos</span>
                <strong>{resumoObjetivos.ativos}</strong>
              </div>
            </div>
            {resumoObjetivos.urgente && (
              <button type="button" className="home-urgent" onClick={onOpenGoals}>
                <span className="home-row-main">
                  <span className="home-row-title">
                    Mais urgente: {resumoObjetivos.urgente.nome}
                  </span>
                  <span className="home-row-sub">
                    Faltam {formatEur(remainingCents(resumoObjetivos.urgente, objetivos!.movements))}
                    {rotuloPrazo(resumoObjetivos.urgente, agora)
                      ? ` · ${rotuloPrazo(resumoObjetivos.urgente, agora)}`
                      : ''}
                    {resumoObjetivos.necessario
                      ? ` · precisas de ${formatEur(resumoObjetivos.necessario.mensalCents)}/mês (${formatEur(resumoObjetivos.necessario.semanalCents)}/semana)`
                      : ' · sem data-limite'}
                  </span>
                </span>
                <Chevron />
              </button>
            )}
            <ul className="home-list">
              {destaque.map((goal) => {
                const progresso = objetivos
                  ? goalProgress(goal, objetivos.movements, objetivos.phases)
                  : 0
                const risco = objetivos
                  ? isAtRisk(goal, objetivos.movements, objetivos.phases)
                  : false
                const prazo = rotuloPrazo(goal, agora)
                return (
                  <li key={goal.id}>
                    <button type="button" className="home-goal" onClick={onOpenGoals}>
                      <span className="home-goal-top">
                        <span className="home-row-title">{goal.nome}</span>
                        <span className="home-goal-pct">{Math.round(progresso)}%</span>
                      </span>
                      <span className="home-progress" aria-hidden="true">
                        <span
                          style={{
                            width: `${Math.min(100, Math.max(0, progresso))}%`,
                            background: goal.cor || 'var(--accent)',
                          }}
                        />
                      </span>
                      <span className="home-row-sub">
                        {goal.valor_alvo_cents > 0 && objetivos
                          ? `${formatEur(achievedCents(goal.id, objetivos.movements))} de ${formatEur(goal.valor_alvo_cents)}`
                          : 'Sem meta financeira'}
                        {prazo ? ` · ${prazo}` : ''}
                        {risco ? <span className="home-risk"> · em risco</span> : null}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </section>

      {/* Mini-calendário do mês */}
      <section className="home-card" aria-label="Calendário do mês">
        <div className="home-card-head">
          <h2>{capitalizar(fmtMes.format(agora))}</h2>
          <button type="button" className="home-link" onClick={onOpenCalendar}>
            Calendário
          </button>
        </div>
        <div className="home-mini-head" aria-hidden="true">
          {LETRAS_SEMANA.map((letra, i) => (
            <span key={i}>{letra}</span>
          ))}
        </div>
        <div className="home-mini">
          {mini.map((celula) => {
            const selecionado = celula.data.getTime() === diaEscolhido.getTime()
            return (
              <button
                key={celula.data.getTime()}
                type="button"
                disabled={!celula.noMes}
                className={[
                  'home-mini-day',
                  celula.noMes ? '' : 'home-mini-out',
                  celula.hoje ? 'home-mini-today' : '',
                  selecionado ? 'home-mini-sel' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-pressed={selecionado}
                aria-label={`${celula.data.getDate()} de ${fmtMes.format(celula.data)}${
                  celula.nEventos > 0
                    ? `, ${celula.nEventos} ${celula.nEventos === 1 ? 'evento' : 'eventos'}`
                    : ', sem eventos'
                }`}
                onClick={() => setDiaSel(celula.data)}
              >
                {celula.data.getDate()}
                {celula.nEventos > 0 && <span className="home-mini-dot" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
        <p className="home-mini-label">{rotuloDiaSelecionado(diaEscolhido, agora)}</p>
        {aCarregar ? (
          <div className="home-skeletons" aria-label="A carregar o dia">
            <span />
          </div>
        ) : eventosDiaEscolhido.length === 0 ? (
          <p className="home-empty">Sem eventos neste dia.</p>
        ) : (
          <ul className="home-list">
            {eventosDiaEscolhido.map((ev) => (
              <li key={ev.id}>
                <button type="button" className="home-row" onClick={onOpenCalendar}>
                  <span
                    className="home-row-bar"
                    style={{ background: ev.origem === 'google' ? COR_GOOGLE : ev.cor }}
                    aria-hidden="true"
                  />
                  <span className="home-row-main">
                    <span className="home-row-title">
                      {ev.origem === 'google' ? 'G · ' : ''}
                      {ev.titulo}
                      {ev.tipo === 'tarefa' && ev.concluida ? ' ✓' : ''}
                    </span>
                    <span className="home-row-sub">{rotuloHora(ev)}</span>
                  </span>
                  <Chevron />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      </div>

      {/* Navegação inferior em pílula preta flutuante (só na
          home; o menu lateral continua a navegação completa) */}
      <nav className="home-pillnav" aria-label="Navegação principal">
        <button
          type="button"
          className="home-pillnav-item home-pillnav-active"
          aria-label="Início"
          aria-current="page"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <IconHome />
        </button>
        <button
          type="button"
          className="home-pillnav-item"
          aria-label="Calendário"
          onClick={onOpenCalendar}
        >
          <IconCalendar />
        </button>
        <button
          type="button"
          className="home-pillnav-item"
          aria-label="Objetivos"
          onClick={onOpenGoals}
        >
          <IconTarget />
        </button>
        <button
          type="button"
          className="home-pillnav-item"
          aria-label="Mapas"
          onClick={onOpenMaps}
        >
          <IconMap />
        </button>
      </nav>
    </main>
  )
}

function Chevron() {
  return (
    <svg
      className="home-chevron"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

function IconHome() {
  return (
    <Icon>
      <path d="m4 11 8-7 8 7" />
      <path d="M6 9.5V20h12V9.5" />
    </Icon>
  )
}

function IconPlus() {
  return (
    <Icon>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  )
}

function IconTarget() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </Icon>
  )
}

function IconMap() {
  return (
    <Icon>
      <path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z" />
      <path d="M9 4v14M15 6v14" />
    </Icon>
  )
}

function IconCalendar() {
  return (
    <Icon>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18" />
      <path d="M8 3v4M16 3v4" />
    </Icon>
  )
}
