import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import type { ProfileData } from '../lib/profile'
import { fetchEvents, feriadosEntre, type CalEvent } from '../lib/calendar'
import {
  fetchGoals,
  formatEur,
  goalProgress,
  isAtRisk,
  isConcluido,
  remainingCents,
  savedCents,
  spentCents,
  type GoalsState,
} from '../lib/goals'
import { getStoredGoogleToken, fetchGoogleEvents, wasGoogleConnected } from '../lib/googleCalendar'
import { IconCalendar, IconChevron, IconMenu, IconSync, IconTarget } from '../components/Icons'
import { Spinner } from '../components/Loading'

interface Props {
  user: User
  profile: ProfileData
  onOpenMenu: () => void
  onNavigate: (view: 'calendar' | 'goals' | 'settings') => void
  profileAviso?: string
}

interface HomeData {
  events: CalEvent[]
  goals: GoalsState
  localOnly: boolean
  updatedAt: Date
}

function saudacao(agora: Date): string {
  const h = agora.getHours()
  if (h < 6) return 'Boa noite'
  if (h < 12) return 'Bom dia'
  if (h < 20) return 'Boa tarde'
  return 'Boa noite'
}

const fmtDia = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })
const fmtHora = new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit' })
const fmtDiaCurto = new Intl.DateTimeFormat('pt-PT', { weekday: 'short', day: 'numeric', month: 'short' })

function quando(ev: CalEvent, agora: Date): string {
  const inicio = new Date(ev.data_inicio)
  const mesmoDia = inicio.toDateString() === agora.toDateString()
  const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1)
  const dia = mesmoDia ? 'Hoje' : inicio.toDateString() === amanha.toDateString() ? 'Amanhã' : fmtDiaCurto.format(inicio)
  if (ev.todo_dia || ev.tipo === 'aniversario') return `${dia} · Todo o dia`
  return `${dia} · ${fmtHora.format(inicio)}–${fmtHora.format(new Date(ev.data_fim))}`
}

export default function HomePage({ user, profile, onOpenMenu, onNavigate, profileAviso }: Props) {
  const [data, setData] = useState<HomeData | null>(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const inFlight = useRef(false)

  const load = useCallback(async (manual = false) => {
    if (inFlight.current) return
    inFlight.current = true
    if (manual) setRefreshing(true)
    try {
      const agora = new Date()
      const [eventsLookup, goals] = await Promise.all([fetchEvents(user), fetchGoals(user)])
      let events = eventsLookup.events
      // Eventos do Google (só leitura) quando a ligação já existe neste
      // dispositivo — sem pedir consentimento a partir do Início.
      const token = getStoredGoogleToken(user.id)
      if (token && wasGoogleConnected(user.id)) {
        try {
          const fim = new Date(agora.getTime() + 14 * 24 * 60 * 60 * 1000)
          const google = await fetchGoogleEvents(user.id, token, agora, fim)
          const idsApp = new Set(events.map((e) => e.google_event_id).filter(Boolean))
          events = [...events, ...google.filter((g) => !idsApp.has(g.google_event_id))]
        } catch {
          /* Google indisponível agora: o resumo continua com os dados da app. */
        }
      }
      setData({
        events,
        goals,
        localOnly: eventsLookup.localOnly || goals.localOnly,
        updatedAt: new Date(),
      })
      setError('')
    } catch {
      setError('Não foi possível carregar o resumo. Verifica a ligação e tenta outra vez.')
    } finally {
      inFlight.current = false
      setRefreshing(false)
    }
  }, [user])

  useEffect(() => {
    void load()
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [load])

  const agora = new Date()
  const primeiroNome = (profile.nome.trim().split(/\s+/)[0] || '').trim()

  const proximos = useMemo(() => {
    if (!data) return []
    const limite = agora.getTime() + 14 * 24 * 60 * 60 * 1000
    return data.events
      .filter((ev) => !ev.concluida && new Date(ev.data_fim).getTime() >= agora.getTime() - 60_000)
      .filter((ev) => new Date(ev.data_inicio).getTime() <= limite)
      .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
      .slice(0, 5)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const feriados = useMemo(
    () => feriadosEntre(agora, new Date(agora.getTime() + 14 * 24 * 60 * 60 * 1000)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const objetivos = useMemo(() => {
    if (!data) return { ativos: [], totalGuardado: 0, totalFalta: 0, emRisco: 0 }
    const ativos = data.goals.goals
      .filter((g) => g.estado === 'ativo' && !isConcluido(g, data.goals.movements, data.goals.phases))
      .sort((a, b) => (a.data_alvo ?? '9999').localeCompare(b.data_alvo ?? '9999'))
    return {
      ativos,
      totalGuardado: ativos.reduce(
        (soma, g) => soma + savedCents(g.id, data.goals.movements) + spentCents(g.id, data.goals.movements),
        0,
      ),
      totalFalta: ativos.reduce((soma, g) => soma + remainingCents(g, data.goals.movements), 0),
      emRisco: ativos.filter((g) => isAtRisk(g, data.goals.movements, data.goals.phases)).length,
    }
  }, [data])

  return (
    <main className="home">
      <header className="home-header">
        <button type="button" className="icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
          <IconMenu />
        </button>
        <div className="home-heading">
          <p className="home-date">{fmtDia.format(agora)}</p>
          <h1>
            {saudacao(agora)}
            {primeiroNome ? `, ${primeiroNome}` : ''}
          </h1>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Atualizar o resumo"
          disabled={refreshing}
          onClick={() => void load(true)}
        >
          {refreshing ? <Spinner label="A atualizar…" /> : <IconSync />}
        </button>
      </header>

      {profileAviso && (
        <p className="notice notice-warning" role="status">
          {profileAviso}
        </p>
      )}
      {data?.localOnly && (
        <p className="notice notice-warning" role="status">
          Alguns dados estão guardados neste dispositivo, a aguardar confirmação do servidor.
          Sincronizam sozinhos quando a ligação voltar.
        </p>
      )}
      {error && (
        <div className="notice notice-error" role="alert">
          <span>{error}</span>
          <button type="button" className="notice-action" onClick={() => void load(true)}>
            Tentar outra vez
          </button>
        </div>
      )}

      {!data && !error && (
        <div className="home-skeleton" aria-label="A carregar o resumo" role="status">
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card skeleton-short" />
        </div>
      )}

      {data && (
        <>
          <section className="home-card" aria-labelledby="home-proximos">
            <div className="home-card-head">
              <h2 id="home-proximos">
                <IconCalendar size={18} /> Próximos eventos
              </h2>
              <button type="button" className="text-btn" onClick={() => onNavigate('calendar')}>
                Ver calendário <IconChevron size={16} />
              </button>
            </div>
            {proximos.length === 0 ? (
              <p className="home-empty">
                Sem eventos nos próximos 14 dias. Toca em «Ver calendário» para criares o primeiro.
              </p>
            ) : (
              <ul className="home-list">
                {proximos.map((ev) => (
                  <li key={`${ev.origem ?? 'app'}-${ev.id}`}>
                    <button type="button" className="home-row" onClick={() => onNavigate('calendar')}>
                      <span className="home-dot" style={{ background: ev.cor }} aria-hidden="true" />
                      <span className="home-row-main">
                        <strong>{ev.titulo}</strong>
                        <small>
                          {quando(ev, agora)}
                          {ev.origem === 'google' ? ' · Google Calendar' : ''}
                          {ev.tipo === 'tarefa' ? ' · Tarefa' : ev.tipo === 'aniversario' ? ' · Aniversário' : ''}
                        </small>
                      </span>
                      <IconChevron size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {feriados.length > 0 && (
              <p className="home-hint">
                Feriado próximo: {feriados[0].nome} (
                {fmtDiaCurto.format(new Date(`${feriados[0].data}T12:00:00`))}).
              </p>
            )}
          </section>

          <section className="home-card" aria-labelledby="home-objetivos">
            <div className="home-card-head">
              <h2 id="home-objetivos">
                <IconTarget size={18} /> Objetivos
              </h2>
              <button type="button" className="text-btn" onClick={() => onNavigate('goals')}>
                Ver objetivos <IconChevron size={16} />
              </button>
            </div>
            {objetivos.ativos.length === 0 ? (
              <p className="home-empty">
                Ainda não tens objetivos ativos. Cria o primeiro e acompanha o progresso aqui.
              </p>
            ) : (
              <>
                <div className="home-kpis">
                  <div>
                    <span>Guardado</span>
                    <strong>{formatEur(objetivos.totalGuardado)}</strong>
                  </div>
                  <div>
                    <span>Em falta</span>
                    <strong>{formatEur(objetivos.totalFalta)}</strong>
                  </div>
                  <div>
                    <span>Ativos</span>
                    <strong>{objetivos.ativos.length}</strong>
                  </div>
                </div>
                {objetivos.emRisco > 0 && (
                  <p className="notice notice-warning" role="status">
                    {objetivos.emRisco === 1
                      ? '1 objetivo está em risco de não cumprir o prazo ao ritmo atual.'
                      : `${objetivos.emRisco} objetivos estão em risco de não cumprir o prazo ao ritmo atual.`}
                  </p>
                )}
                <ul className="home-list">
                  {objetivos.ativos.slice(0, 3).map((goal) => {
                    const progresso = Math.round(
                      goalProgress(goal, data.goals.movements, data.goals.phases),
                    )
                    return (
                      <li key={goal.id}>
                        <button type="button" className="home-row" onClick={() => onNavigate('goals')}>
                          <span className="home-row-main">
                            <strong>{goal.nome}</strong>
                            <small>
                              {progresso}% · faltam {formatEur(remainingCents(goal, data.goals.movements))}
                              {goal.data_alvo
                                ? ` · até ${fmtDiaCurto.format(new Date(`${goal.data_alvo}T12:00:00`))}`
                                : ''}
                            </small>
                            <span
                              className="progress"
                              role="progressbar"
                              aria-valuenow={progresso}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`Progresso de ${goal.nome}`}
                            >
                              <span style={{ width: `${Math.min(100, progresso)}%` }} />
                            </span>
                          </span>
                          <IconChevron size={16} />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </section>

          <p className="home-updated">
            Resumo atualizado às {fmtHora.format(data.updatedAt)} · sincroniza automaticamente
            entre os teus dispositivos.
          </p>
        </>
      )}
    </main>
  )
}
