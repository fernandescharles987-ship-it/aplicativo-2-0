import { useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { fetchEvents, type CalEvent } from '../lib/calendar'
import { fetchGoogleEvents, getStoredGoogleToken, COR_GOOGLE } from '../lib/googleCalendar'
import {
  achievedCents,
  fetchGoals,
  formatEur,
  goalProgress,
  isAtRisk,
  type GoalsState,
} from '../lib/goals'
import { localDoEvento } from '../lib/maps'
import {
  eventosDoDia,
  objetivosEmDestaque,
  proximosEventos,
  rotuloPrazo,
  saudacao,
} from '../lib/home'

interface Props {
  user: User
  nome: string
  onOpenCalendar: () => void
  onOpenGoals: () => void
  onOpenMaps: () => void
}

const fmtHora = new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit' })
const fmtDataLonga = new Intl.DateTimeFormat('pt-PT', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})
const fmtDiaCurto = new Intl.DateTimeFormat('pt-PT', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

function rotuloHora(ev: CalEvent): string {
  if (ev.todo_dia || ev.tipo === 'aniversario') return 'Todo o dia'
  const ini = new Date(ev.data_inicio)
  const fim = new Date(ev.data_fim)
  const a = fmtHora.format(ini)
  const b = fmtHora.format(fim)
  return a === b ? a : `${a}–${b}`
}

function rotuloDia(data: Date, agora: Date): string {
  const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1)
  if (
    data.getFullYear() === amanha.getFullYear() &&
    data.getMonth() === amanha.getMonth() &&
    data.getDate() === amanha.getDate()
  ) {
    return 'Amanhã'
  }
  const texto = fmtDiaCurto.format(data).replace('.', '')
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/**
 * Página inicial (modelo pedido por Fernandes, 2026-12-16, para
 * julgar e ajustar depois): saudação com a data de hoje, eventos
 * de hoje, objetivos em destaque e próximos dias — dados reais
 * do Calendário (app + Google ligado) e dos Objetivos. Sem
 * saldos nem transações: essas abas ainda não existem.
 * Atualiza sozinha como o resto da app (30 s e ao voltar).
 */
export default function HomePage({ user, nome, onOpenCalendar, onOpenGoals, onOpenMaps }: Props) {
  const [eventos, setEventos] = useState<CalEvent[] | null>(null)
  const [objetivos, setObjetivos] = useState<GoalsState | null>(null)
  const [erro, setErro] = useState('')
  const [agora, setAgora] = useState(() => new Date())
  const assinaturaRef = useRef('')

  useEffect(() => {
    let active = true
    let inFlight = false

    async function carregar() {
      if (!active || inFlight) return
      if (document.visibilityState !== 'visible') return
      inFlight = true
      try {
        const hoje = new Date()
        const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
        const limite = new Date(inicioHoje.getTime() + 9 * 24 * 60 * 60 * 1000)
        const [{ events: daApp }, estadoObjetivos] = await Promise.all([
          fetchEvents(user),
          fetchGoals(user),
        ])
        let todos = daApp
        // Eventos Google só se a ligação já existir neste
        // dispositivo (nunca abrir a janela do Google a partir
        // da home); sem token, a home mostra os da app.
        const token = getStoredGoogleToken(user.id)
        if (token) {
          try {
            const doGoogle = await fetchGoogleEvents(user.id, token, inicioHoje, limite)
            const sincronizados = new Set(
              daApp.map((ev) => ev.google_event_id).filter((id): id is string => Boolean(id)),
            )
            todos = [
              ...daApp,
              ...doGoogle.filter((ev) => !sincronizados.has(ev.google_event_id ?? '')),
            ]
          } catch {
            /* Google indisponível: os eventos da app chegam */
          }
        }
        if (!active) return
        const assinatura = JSON.stringify([
          todos.map((ev) => [ev.id, ev.data_inicio, ev.data_fim, ev.titulo, ev.local ?? '']),
          estadoObjetivos.goals.map((g) => [g.id, g.updated_at]),
          estadoObjetivos.movements.length,
          estadoObjetivos.phases.map((p) => [p.id, p.estado]),
        ])
        if (assinatura !== assinaturaRef.current) {
          assinaturaRef.current = assinatura
          setEventos(todos)
          setObjetivos(estadoObjetivos)
        }
        setAgora(new Date())
        setErro('')
      } catch {
        if (active) setErro('Não foi possível atualizar agora. Tenta outra vez daqui a pouco.')
      } finally {
        inFlight = false
      }
    }

    void carregar()
    const id = window.setInterval(carregar, 30_000)
    document.addEventListener('visibilitychange', carregar)
    window.addEventListener('focus', carregar)
    window.addEventListener('pageshow', carregar)
    window.addEventListener('online', carregar)
    return () => {
      active = false
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', carregar)
      window.removeEventListener('focus', carregar)
      window.removeEventListener('pageshow', carregar)
      window.removeEventListener('online', carregar)
    }
  }, [user])

  const hoje = useMemo(
    () => (eventos ? eventosDoDia(eventos, agora) : []),
    [eventos, agora],
  )
  const proximos = useMemo(
    () => (eventos ? proximosEventos(eventos, agora) : []),
    [eventos, agora],
  )
  const destaque = useMemo(
    () => (objetivos ? objetivosEmDestaque(objetivos, agora) : []),
    [objetivos, agora],
  )
  const aCarregar = eventos === null && objetivos === null && !erro
  const dataTexto = fmtDataLonga.format(agora)
  const dataCapitalizada = dataTexto.charAt(0).toUpperCase() + dataTexto.slice(1)

  return (
    <main className="home">
      <header className="home-head">
        <p className="home-date">{dataCapitalizada}</p>
        <h1 className="home-greeting">{saudacao(agora, nome)}</h1>
      </header>

      {erro && (
        <p className="home-note" role="alert">
          {erro}
        </p>
      )}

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
          <ul className="home-list">
            {hoje.map((ev) => {
              const local = localDoEvento(ev)
              return (
                <li key={ev.id} className="home-row-wrap">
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
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="home-card" aria-label="Objetivos em destaque">
        <div className="home-card-head">
          <h2>Objetivos em destaque</h2>
          <button type="button" className="home-link" onClick={onOpenGoals}>
            Objetivos
          </button>
        </div>
        {aCarregar ? (
          <div className="home-skeletons" aria-label="A carregar os objetivos">
            <span />
            <span />
          </div>
        ) : destaque.length === 0 ? (
          <p className="home-empty">Ainda sem objetivos ativos.</p>
        ) : (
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
        )}
      </section>

      <section className="home-card" aria-label="Próximos dias">
        <div className="home-card-head">
          <h2>Próximos dias</h2>
          <button type="button" className="home-link" onClick={onOpenCalendar}>
            Calendário
          </button>
        </div>
        {aCarregar ? (
          <div className="home-skeletons" aria-label="A carregar os próximos dias">
            <span />
          </div>
        ) : proximos.length === 0 ? (
          <p className="home-empty">Sem eventos nos próximos 7 dias.</p>
        ) : (
          <ul className="home-list">
            {proximos.map(({ ev, data }) => (
              <li key={`${ev.id}-${data.getTime()}`}>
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
                      {rotuloDia(data, agora)} · {rotuloHora(ev)}
                    </span>
                  </span>
                  <Chevron />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}

function Chevron() {
  return (
    <svg
      className="home-chevron"
      width="16"
      height="16"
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
