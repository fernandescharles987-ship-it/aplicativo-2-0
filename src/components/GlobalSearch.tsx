import { useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { fetchEvents } from '../lib/calendar'
import { fetchGoals, formatEur, remainingCents } from '../lib/goals'
import { rankSearch } from '../lib/search'
import { IconCalendar, IconClose, IconSearch, IconSettings, IconTarget } from './Icons'
import { Spinner } from './Loading'

export type SearchTarget = 'home' | 'calendar' | 'goals' | 'settings' | 'help'

interface Result {
  id: string
  kind: 'Objetivo' | 'Evento' | 'Ação'
  title: string
  detail: string
  target: SearchTarget
}

const ACTIONS: Result[] = [
  { id: 'a-goals', kind: 'Ação', title: 'Criar objetivo', detail: 'Nova meta de poupança com fases e simulador', target: 'goals' },
  { id: 'a-event', kind: 'Ação', title: 'Criar evento', detail: 'Evento, tarefa ou aniversário no calendário', target: 'calendar' },
  { id: 'a-settings', kind: 'Ação', title: 'Definições e segurança', detail: 'Conta, palavra-passe, exportação de dados', target: 'settings' },
  { id: 'a-help', kind: 'Ação', title: 'Ajuda', detail: 'Perguntas frequentes e suporte', target: 'help' },
]

const fmtDia = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/**
 * Pesquisa global: objetivos, eventos e ações num só sítio.
 * Lê do servidor (fonte oficial) ao abrir; nunca inventa resultados.
 */
export default function GlobalSearch({
  user,
  onClose,
  onNavigate,
}: {
  user: User
  onClose: () => void
  onNavigate: (view: SearchTarget) => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[]>(ACTIONS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
    let alive = true
    ;(async () => {
      try {
        const [events, goals] = await Promise.all([fetchEvents(user), fetchGoals(user)])
        if (!alive) return
        const goalResults: Result[] = goals.goals.map((g) => ({
          id: `g-${g.id}`,
          kind: 'Objetivo',
          title: g.nome || 'Objetivo sem nome',
          detail: `${g.categoria} · faltam ${formatEur(remainingCents(g, goals.movements))}`,
          target: 'goals',
        }))
        const eventResults: Result[] = events.events
          .slice()
          .sort((a, b) => b.data_inicio.localeCompare(a.data_inicio))
          .slice(0, 60)
          .map((ev) => ({
            id: `e-${ev.id}`,
            kind: 'Evento',
            title: ev.titulo,
            detail: `${fmtDia.format(new Date(ev.data_inicio))}${ev.detalhes ? ` · ${ev.detalhes}` : ''}`,
            target: 'calendar',
          }))
        setResults([...goalResults, ...eventResults, ...ACTIONS])
      } catch {
        if (alive) setError('Não foi possível carregar os teus dados para pesquisar. As ações continuam disponíveis.')
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [user])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const visible = useMemo(
    () =>
      rankSearch(
        query,
        results.map((r) => ({ item: r, fields: [r.title, r.detail, r.kind] })),
        14,
      ),
    [query, results],
  )

  return (
    <div className="search-root" role="dialog" aria-modal="true" aria-label="Pesquisa global">
      <button type="button" className="search-backdrop" aria-label="Fechar a pesquisa" onClick={onClose} />
      <div className="search-panel">
        <div className="search-box">
          <IconSearch size={20} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar objetivos, eventos, ações…"
            aria-label="Pesquisar objetivos, eventos e ações"
            autoComplete="off"
            enterKeyHint="search"
          />
          <button type="button" className="search-close" aria-label="Fechar" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>
        {error && (
          <p className="notice notice-warning" role="status">
            {error}
          </p>
        )}
        {loading ? (
          <p className="search-state" role="status">
            <Spinner label="A carregar…" /> A carregar os teus dados…
          </p>
        ) : visible.length === 0 ? (
          <div className="search-state">
            <strong>Sem resultados para «{query.trim()}»</strong>
            <span>Experimenta outra palavra, ou cria um objetivo ou evento novo.</span>
          </div>
        ) : (
          <ul className="search-results">
            {visible.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className="search-result"
                  onClick={() => {
                    onClose()
                    onNavigate(r.target)
                  }}
                >
                  <span className="search-result-icon" aria-hidden="true">
                    {r.kind === 'Objetivo' ? (
                      <IconTarget size={19} />
                    ) : r.kind === 'Evento' ? (
                      <IconCalendar size={19} />
                    ) : (
                      <IconSettings size={19} />
                    )}
                  </span>
                  <span className="search-result-main">
                    <strong>{r.title}</strong>
                    <small>{r.detail}</small>
                  </span>
                  <span className="search-result-kind">{r.kind}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
