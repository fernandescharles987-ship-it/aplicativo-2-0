import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { Spinner, WaitingOverlay, waitMinimum } from '../components/Loading'
import { novoId } from '../lib/calendar'
import {
  GOAL_CATEGORIAS,
  GOAL_CORES,
  GOAL_ICONS,
  GOAL_TIPOS,
  PHASE_TEMPLATES,
  achievements,
  addPhoto,
  centsToInput,
  deleteGoal,
  deleteMovement,
  deletePhase,
  deletePhoto,
  diasAte,
  fetchGoals,
  forecastDate,
  formatEur,
  goalProgress,
  goalStatus,
  isAtRisk,
  isConcluido,
  monthsToFinish,
  movementsOf,
  neededPerPeriod,
  novaFase,
  novoMovimento,
  novoObjetivo,
  paceCentsPerMonth,
  parseEur,
  phasesOf,
  remainingCents,
  saveGoal,
  saveMovement,
  savePhase,
  savedCents,
  spentCents,
  type Goal,
  type GoalMovement,
  type GoalPhase,
  type GoalPrioridade,
  type GoalRecorrencia,
  type GoalTipo,
  type GoalsState,
  type MovementTipo,
  type PhaseEstado,
} from '../lib/goals'

interface Props {
  user: User
  onOpenMenu: () => void
}

type Tab = 'geral' | 'planeamento' | 'etapas' | 'movimentos' | 'estatisticas' | 'notas'
type Filtro = 'todos' | 'ativo' | 'concluido' | 'pausado' | 'arquivado'
type Ordenar = 'prazo' | 'prioridade' | 'progresso' | 'recente'

const PRIORIDADE_NOME: Record<GoalPrioridade, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta' }
const TIPO_NOME: Record<GoalTipo, string> = { financeiro: 'Financeiro', etapas: 'Com etapas', pessoal: 'Pessoal' }
const MOVIMENTO_NOME: Record<MovementTipo, string> = {
  deposito: 'Depósito', levantamento: 'Levantamento', gasto: 'Gasto no objetivo', ajuste: 'Ajuste',
}
const FASE_NOME: Record<PhaseEstado, string> = {
  por_iniciar: 'Por iniciar', em_progresso: 'Em progresso', concluida: 'Concluída',
}

function formatData(data: string): string {
  const [ano, mes, dia] = data.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(ano, mes - 1, dia))
}
function formatDataHora(iso: string): string {
  return new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(iso))
}
function formatMes(data: Date): string {
  return new Intl.DateTimeFormat('pt-PT', { month: 'short', year: 'numeric' }).format(data)
}
function hojeIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Reduz a foto escolhida (máx. 720px, JPEG) até caber em ~200 KB em base64. */
async function fotoParaBase64(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.82, 0.68, 0.52, 0.38]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      if (dataUrl.length <= 200 * 1024) return dataUrl
    }
    return canvas.toDataURL('image/jpeg', 0.3)
  } finally {
    bitmap.close()
  }
}

function download(nome: string, conteudo: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export default function GoalsPage({ user, onOpenMenu }: Props) {
  const [state, setState] = useState<GoalsState | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('geral')
  const [editor, setEditor] = useState<{ goal: Goal | null } | null>(null)
  const [saving, setSaving] = useState('')
  const [notice, setNotice] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [pesquisa, setPesquisa] = useState('')
  const [ordenar, setOrdenar] = useState<Ordenar>('prazo')

  useEffect(() => {
    let active = true
    const startedAt = Date.now()
    fetchGoals(user)
      .then(async (loaded) => {
        await waitMinimum(startedAt)
        if (active) {
          setState(loaded)
          if (loaded.conflito) setNotice(loaded.conflito)
        }
      })
      .catch(async () => {
        await waitMinimum(startedAt)
        if (active) setState({ goals: [], movements: [], phases: [], photos: [], localOnly: true, schemaPending: false })
      })
    return () => { active = false }
  }, [user])

  // Sincronização multi-dispositivo sem botão: com a aba aberta, busca
  // do servidor de 30 em 30 segundos e ao voltar à página/recuperar
  // internet, refletindo criações/edições/eliminações feitas noutro
  // dispositivo (a mesma conta em dois telefones). Não mexe enquanto
  // se está a guardar ou com o editor aberto, e só troca o estado se
  // algo mudou mesmo (sem piscar a página).
  const savingRef = useRef('')
  savingRef.current = saving
  const editorRef = useRef(editor)
  editorRef.current = editor
  const stateRef = useRef(state)
  stateRef.current = state
  useEffect(() => {
    let active = true
    let inFlight = false
    const assinatura = (s: GoalsState) =>
      [
        s.goals.map((g) => `${g.id}:${g.updated_at}:${g.concluido}`).join(','),
        s.movements.map((m) => `${m.id}:${m.updated_at}:${m.valor_cents}`).join(','),
        s.phases.map((p) => `${p.id}:${p.updated_at}:${p.estado}`).join(','),
        s.photos.map((p) => p.id).join(','),
        String(s.localOnly),
        String(s.schemaPending),
        s.conflito ?? '',
      ].join('|')
    const sincronizar = () => {
      if (!active || inFlight || savingRef.current || editorRef.current) return
      if (document.visibilityState !== 'visible') return
      inFlight = true
      fetchGoals(user)
        .then((loaded) => {
          if (!active || savingRef.current || editorRef.current) return
          const atual = stateRef.current
          if (!atual || assinatura(atual) !== assinatura(loaded)) setState(loaded)
          if (loaded.conflito) setNotice(loaded.conflito)
        })
        .catch(() => { /* mantém o que está; tenta no próximo ciclo */ })
        .finally(() => { inFlight = false })
    }
    const id = window.setInterval(sincronizar, 30_000)
    const aoVoltar = () => sincronizar()
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    window.addEventListener('pageshow', aoVoltar)
    window.addEventListener('online', aoVoltar)
    return () => {
      active = false
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoVoltar)
      window.removeEventListener('pageshow', aoVoltar)
      window.removeEventListener('online', aoVoltar)
    }
  }, [user])

  async function persistir(
    texto: string,
    acao: (atual: GoalsState) => Promise<GoalsState>,
    depois?: (next: GoalsState) => void,
  ) {
    if (!state || saving) return
    setSaving(texto)
    setNotice('')
    const startedAt = Date.now()
    try {
      const next = await acao(state)
      await waitMinimum(startedAt)
      setState(next)
      depois?.(next)
      // Conflito/pendente manda sobre o aviso de sucesso: nunca fingir
      // que guardou quando o servidor não confirmou ou outra versão ganhou.
      if (next.conflito) setNotice(next.conflito)
      else if (next.localOnly)
        setNotice('Guardado neste dispositivo, a aguardar confirmação do servidor. Sincroniza sozinho quando a ligação voltar.')
    } finally {
      setSaving('')
    }
  }

  const selected = state && selectedId ? state.goals.find((g) => g.id === selectedId) ?? null : null

  const dashboard = useMemo(() => {
    if (!state) return null
    const { goals, movements, phases } = state
    const status = (g: Goal) => goalStatus(g, movements, phases)
    const ativos = goals.filter((g) => status(g) === 'ativo')
    const concluidos = goals.filter((g) => status(g) === 'concluido')
    const acumulado = goals
      .filter((g) => status(g) !== 'arquivado')
      .reduce((s, g) => s + Math.max(0, savedCents(g.id, movements)), 0)
    const gasto = goals.reduce((s, g) => s + spentCents(g.id, movements), 0)
    const falta = ativos.reduce((s, g) => s + remainingCents(g, movements), 0)
    const proximo = [...ativos]
      .filter((g) => g.data_alvo)
      .sort((a, b) => a.data_alvo!.localeCompare(b.data_alvo!))[0] ?? null
    const risco = ativos.filter((g) => isAtRisk(g, movements, phases))
    const previsoes = ativos
      .filter((g) => remainingCents(g, movements) > 0)
      .map((g) => ({ goal: g, data: forecastDate(g, movements) }))
      .filter((x): x is { goal: Goal; data: Date } => x.data !== null)
      .sort((a, b) => a.data.getTime() - b.data.getTime())
    const datas: { data: string; texto: string; goalId: string }[] = []
    for (const g of ativos) {
      if (g.data_alvo && diasAte(g.data_alvo) >= -7 && diasAte(g.data_alvo) <= 90) {
        datas.push({ data: g.data_alvo, texto: `Prazo de «${g.nome}»`, goalId: g.id })
      }
      for (const p of phasesOf(g.id, phases)) {
        if (p.prazo && p.estado !== 'concluida' && diasAte(p.prazo) >= -7 && diasAte(p.prazo) <= 90) {
          datas.push({ data: p.prazo, texto: `Etapa «${p.titulo}» (${g.nome})`, goalId: g.id })
        }
      }
    }
    datas.sort((a, b) => a.data.localeCompare(b.data))
    return { ativos, concluidos, acumulado, gasto, falta, proximo, risco, previsoes, datas: datas.slice(0, 6) }
  }, [state])

  const lista = useMemo(() => {
    if (!state) return []
    const termo = pesquisa.trim().toLowerCase()
    const filtrada = state.goals.filter((g) => {
      const st = goalStatus(g, state.movements, state.phases)
      if (filtro !== 'todos' && st !== filtro) return false
      if (termo && !`${g.nome} ${g.categoria} ${g.descricao}`.toLowerCase().includes(termo)) return false
      return true
    })
    const pesoPrioridade = { alta: 0, media: 1, baixa: 2 }
    return [...filtrada].sort((a, b) => {
      if (ordenar === 'prioridade') return pesoPrioridade[a.prioridade] - pesoPrioridade[b.prioridade]
      if (ordenar === 'progresso')
        return goalProgress(b, state.movements, state.phases) - goalProgress(a, state.movements, state.phases)
      if (ordenar === 'recente') return b.created_at.localeCompare(a.created_at)
      if (!a.data_alvo && !b.data_alvo) return a.created_at.localeCompare(b.created_at)
      if (!a.data_alvo) return 1
      if (!b.data_alvo) return -1
      return a.data_alvo.localeCompare(b.data_alvo)
    })
  }, [state, filtro, pesquisa, ordenar])

  function abrirObjetivo(id: string, destino: Tab = 'geral') {
    setSelectedId(id)
    setTab(destino)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="goals-page">
      <header className="goals-header">
        {selected ? (
          <button type="button" className="gcal-icon-btn" aria-label="Voltar aos objetivos"
            onClick={() => setSelectedId(null)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />
            </svg>
          </button>
        ) : (
          <button type="button" className="gcal-icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        )}
        <h1>{selected ? selected.nome : 'Objetivos'}</h1>
      </header>

      {!state ? (
        <div className="gcal-loading" role="status" aria-label="A abrir os objetivos…">
          <Spinner label="A abrir os objetivos…" />
          <span>A abrir os objetivos…</span>
        </div>
      ) : selected ? (
        <GoalDetail
          key={selected.id}
          goal={selected}
          state={state}
          tab={tab}
          setTab={setTab}
          saving={Boolean(saving)}
          autor={user.email ?? ''}
          onEdit={() => setEditor({ goal: selected })}
          onSaveGoal={(goal, texto, aviso) =>
            void persistir(texto, (atual) => saveGoal(user, goal, atual), () => aviso && setNotice(aviso))}
          onSaveMovement={(m) => {
            const antes = isConcluido(selected, state.movements, state.phases)
            void persistir('A registar o movimento…', (atual) => saveMovement(user, m, atual), (next) => {
              const g = next.goals.find((x) => x.id === selected.id)
              if (g && !antes && isConcluido(g, next.movements, next.phases)) {
                setNotice(`Objetivo «${g.nome}» concluído. Parabéns!`)
              } else setNotice('Movimento registado.')
            })
          }}
          onDeleteMovement={(id) =>
            void persistir('A apagar o movimento…', (atual) => deleteMovement(user, id, atual),
              () => setNotice('Movimento apagado.'))}
          onSavePhase={(p) =>
            void persistir('A guardar a etapa…', (atual) => savePhase(user, p, atual),
              () => setNotice('Etapa guardada.'))}
          onDeletePhase={(id) =>
            void persistir('A apagar a etapa…', (atual) => deletePhase(user, id, atual),
              () => setNotice('Etapa apagada.'))}
          onAddPhoto={(foto, nota) =>
            void persistir('A guardar a foto…',
              (atual) => addPhoto(user, {
                id: novoId(), goal_id: selected.id,
                foto_base64: foto, nota, created_at: new Date().toISOString(),
              }, atual),
              () => setNotice('Foto de progresso guardada.'))}
          onDeletePhoto={(id) =>
            void persistir('A apagar a foto…', (atual) => deletePhoto(user, id, atual),
              () => setNotice('Foto apagada.'))}
          onDeleteGoal={() =>
            void persistir('A apagar o objetivo…', (atual) => deleteGoal(user, selected.id, atual), () => {
              setSelectedId(null)
              setNotice('Objetivo apagado.')
            })}
          onRenew={() => {
            const copia = novoObjetivo({
              nome: selected.nome, valor_alvo_cents: selected.valor_alvo_cents,
              icone: selected.icone, cor: selected.cor, categoria: selected.categoria,
              tipo: selected.tipo, prioridade: selected.prioridade,
              descricao: selected.descricao, notas: selected.notas, conta: selected.conta,
              foto_base64: selected.foto_base64, lembrete_dias: selected.lembrete_dias,
              recorrencia: selected.recorrencia, estado: 'ativo',
              concluido: false, data_inicio: hojeIso(),
              data_alvo: selected.data_alvo
                ? (() => {
                    const d = new Date(`${selected.data_alvo}T00:00:00`)
                    if (selected.recorrencia === 'mensal') d.setMonth(d.getMonth() + 1)
                    else d.setFullYear(d.getFullYear() + 1)
                    return d.toISOString().slice(0, 10)
                  })()
                : null,
            })
            const fases = phasesOf(selected.id, state.phases).map((p, i) => ({
              ...novaFase(copia.id, p.titulo, i), descricao: p.descricao, valor_cents: p.valor_cents,
            }))
            void persistir('A criar o próximo período…',
              (atual) => saveGoal(user, copia, atual, { fasesNovas: fases }),
              () => { abrirObjetivo(copia.id); setNotice('Novo período criado, com as etapas por iniciar.') })
          }}
        />
      ) : (
        <main className="goals-main">
          {state.localOnly && (
            <p className="gcal-local-note">
              Guardado neste dispositivo — sincroniza com o servidor quando a ligação voltar.
            </p>
          )}
          {!state.localOnly && state.schemaPending && (
            <p className="gcal-local-note">
              Os valores principais estão no servidor; os detalhes novos (etapas, fotos,
              categorias…) ficam neste dispositivo até a base de dados ser atualizada.
            </p>
          )}
          {notice && <p className="goals-notice" role="status">{notice}</p>}

          {dashboard && (
            <>
              <section className="goals-dashboard" aria-label="Resumo dos objetivos">
                <div className="goals-stat goals-stat-main">
                  <span>Total acumulado</span>
                  <strong>{formatEur(dashboard.acumulado)}</strong>
                  <small>reservado{dashboard.gasto > 0 ? ` · ${formatEur(dashboard.gasto)} já gastos` : ' em todos os objetivos'}</small>
                </div>
                <div className="goals-stat">
                  <span>Objetivos ativos</span>
                  <strong>{dashboard.ativos.length}</strong>
                  <small>em execução</small>
                </div>
                <div className="goals-stat">
                  <span>Valor em falta</span>
                  <strong>{formatEur(dashboard.falta)}</strong>
                  <small>para atingir as metas</small>
                </div>
                <div className="goals-stat">
                  <span>Concluídos</span>
                  <strong>{dashboard.concluidos.length}</strong>
                  <small>metas alcançadas</small>
                </div>
              </section>

              {(dashboard.proximo || dashboard.risco.length > 0 || dashboard.previsoes.length > 0 || dashboard.datas.length > 0) && (
                <section className="goals-panel" aria-label="Alertas e previsões">
                  {dashboard.proximo && (
                    <button type="button" className="goals-alert" onClick={() => abrirObjetivo(dashboard.proximo!.id)}>
                      <span>⏳ Próximo prazo</span>
                      <strong>{dashboard.proximo.nome}</strong>
                      <small>
                        {formatData(dashboard.proximo.data_alvo!)} · faltam{' '}
                        {formatEur(remainingCents(dashboard.proximo, state.movements))}
                      </small>
                    </button>
                  )}
                  {dashboard.risco.map((g) => (
                    <button key={g.id} type="button" className="goals-alert goals-alert-risk"
                      onClick={() => abrirObjetivo(g.id, 'planeamento')}>
                      <span>⚠️ Em risco</span>
                      <strong>{g.nome}</strong>
                      <small>
                        {(() => {
                          const ritmo = paceCentsPerMonth(g, state.movements)
                          const necessario = neededPerPeriod(g, state.movements)
                          if (!necessario) return 'Prazo em risco.'
                          return ritmo && ritmo > 0
                            ? `Ritmo atual ${formatEur(Math.round(ritmo))}/mês; precisas de ${formatEur(necessario.mensalCents)}/mês.`
                            : `Sem ritmo de poupança; precisas de ${formatEur(necessario.mensalCents)}/mês.`
                        })()}
                      </small>
                    </button>
                  ))}
                  {dashboard.previsoes.slice(0, 3).map(({ goal, data }) => (
                    <button key={goal.id} type="button" className="goals-alert"
                      onClick={() => abrirObjetivo(goal.id, 'planeamento')}>
                      <span>🔮 Previsão de conclusão</span>
                      <strong>{goal.nome}</strong>
                      <small>{formatMes(data)} ao ritmo atual</small>
                    </button>
                  ))}
                  {dashboard.datas.length > 0 && (
                    <div className="goals-dates">
                      <h3>Datas importantes próximas</h3>
                      {dashboard.datas.map((d, i) => (
                        <button key={`${d.goalId}-${d.data}-${i}`} type="button"
                          onClick={() => abrirObjetivo(d.goalId)}>
                          <span>{formatData(d.data)}</span>
                          <strong>{d.texto}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}

          <div className="goals-toolbar">
            <input
              className="goals-search"
              value={pesquisa}
              onChange={(e) => setPesquisa(e.target.value)}
              placeholder="Pesquisar objetivos…"
              aria-label="Pesquisar objetivos"
            />
            <select value={ordenar} onChange={(e) => setOrdenar(e.target.value as Ordenar)}
              aria-label="Ordenar objetivos" className="goals-select">
              <option value="prazo">Prazo</option>
              <option value="prioridade">Prioridade</option>
              <option value="progresso">Progresso</option>
              <option value="recente">Mais recentes</option>
            </select>
          </div>
          <div className="goals-filters" role="tablist" aria-label="Filtrar objetivos">
            {([
              ['todos', 'Todos'], ['ativo', 'Ativos'], ['concluido', 'Concluídos'],
              ['pausado', 'Pausados'], ['arquivado', 'Arquivados'],
            ] as [Filtro, string][]).map(([chave, nome]) => (
              <button key={chave} type="button" role="tab" aria-selected={filtro === chave}
                className={filtro === chave ? 'goals-chip-active' : ''}
                onClick={() => setFiltro(chave)}>
                {nome}
              </button>
            ))}
          </div>

          {state.goals.length === 0 ? (
            <section className="goals-empty">
              <svg className="goals-empty-art" viewBox="0 0 180 110" aria-hidden="true" focusable="false">
                <g transform="rotate(-3 90 55)">
                  <rect x="48" y="14" width="88" height="84" rx="5" fill="#17352e" transform="translate(5 5)" />
                  <rect x="48" y="14" width="88" height="84" rx="5" fill="#fffdf6" stroke="#17352e" strokeWidth="2" />
                  <line x1="62" y1="14" x2="62" y2="98" stroke="#c94f26" strokeOpacity=".55" strokeWidth="1.5" />
                  <g stroke="#17352e" strokeOpacity=".16">
                    <line x1="48" x2="136" y1="34" y2="34" /><line x1="48" x2="136" y1="52" y2="52" />
                    <line x1="48" x2="136" y1="70" y2="70" /><line x1="48" x2="136" y1="88" y2="88" />
                  </g>
                  <path d="M70 84 L88 68 L100 75 L120 54" fill="none" stroke="#14624e"
                    strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="122" cy="52" r="11" fill="#c94f26" stroke="#17352e" strokeWidth="1.8" />
                  <text x="122" y="57.5" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#fffdf6">€</text>
                </g>
              </svg>
              <h2>Ainda não tens objetivos</h2>
              <p>Cria o primeiro — juntar dinheiro, tirar a carta, fazer um curso — e planeia as etapas até lá.</p>
              <button type="button" className="goals-primary-btn" onClick={() => setEditor({ goal: null })}>
                Criar objetivo
              </button>
            </section>
          ) : lista.length === 0 ? (
            <p className="goal-meta goals-none">Nenhum objetivo neste filtro.</p>
          ) : (
            <ul className="goals-list">
              {lista.map((goal) => (
                <li key={goal.id}>
                  <GoalCard goal={goal} state={state} onOpen={() => abrirObjetivo(goal.id)} />
                </li>
              ))}
            </ul>
          )}
        </main>
      )}

      {notice && selected && <p className="goals-notice goals-notice-floating" role="status">{notice}</p>}

      {state && !selected && (
        <button type="button" className="gcal-fab" aria-label="Criar objetivo"
          onClick={() => setEditor({ goal: null })}>
          +
        </button>
      )}

      {editor && state && (
        <GoalEditor
          inicial={editor.goal}
          guardadoAtual={editor.goal ? savedCents(editor.goal.id, state.movements) : 0}
          gastoAtual={editor.goal ? spentCents(editor.goal.id, state.movements) : 0}
          saving={Boolean(saving)}
          onClose={() => setEditor(null)}
          onSave={(dados, fasesTitulos) => {
            if (editor.goal) {
              const atualGuardado = savedCents(editor.goal.id, state.movements)
              const diferenca = dados.guardadoCents - atualGuardado
              const goal: Goal = { ...editor.goal, ...dados.goal }
              const movimento = diferenca !== 0
                ? novoMovimento(goal.id, diferenca, 'Ajuste manual', 'ajuste', user.email ?? '')
                : null
              void persistir('A guardar o objetivo…',
                (atual) => saveGoal(user, goal, atual, { movimento }),
                () => { setEditor(null); setNotice('Objetivo guardado.') })
            } else {
              const goal = novoObjetivo(dados.goal)
              const movimento = dados.guardadoCents > 0
                ? novoMovimento(goal.id, dados.guardadoCents, 'Valor inicial', 'ajuste', user.email ?? '')
                : null
              const fases = fasesTitulos.map((titulo, i) => novaFase(goal.id, titulo, i))
              void persistir('A guardar o objetivo…',
                (atual) => saveGoal(user, goal, atual, { movimento, fasesNovas: fases }),
                () => {
                  setEditor(null)
                  abrirObjetivo(goal.id)
                  setNotice('Objetivo criado.')
                })
            }
          }}
        />
      )}

      {saving && <WaitingOverlay text={saving} />}
    </div>
  )
}

function GoalCard({ goal, state, onOpen }: { goal: Goal; state: GoalsState; onOpen: () => void }) {
  const guardado = savedCents(goal.id, state.movements)
  const gasto = spentCents(goal.id, state.movements)
  const falta = remainingCents(goal, state.movements)
  const percent = goalProgress(goal, state.movements, state.phases)
  const status = goalStatus(goal, state.movements, state.phases)
  const fases = phasesOf(goal.id, state.phases)
  const fasesFeitas = fases.filter((p) => p.estado === 'concluida').length
  const risco = isAtRisk(goal, state.movements, state.phases)
  const previsao = status === 'ativo' ? forecastDate(goal, state.movements) : null
  return (
    <button type="button" className={`goal-card${status === 'concluido' ? ' goal-card-done' : ''}`} onClick={onOpen}>
      {goal.foto_base64 ? (
        <img className="goal-thumb" src={goal.foto_base64} alt="" />
      ) : (
        <span className="goal-icon" style={{ background: `${goal.cor}33`, color: goal.cor }}>
          <GoalIcon chave={goal.icone} size={24} />
        </span>
      )}
      <span className="goal-card-body">
        <span className="goal-card-top">
          <strong>{goal.nome}</strong>
          {status === 'concluido' ? (
            <span className="goal-badge-done">Concluído ✓</span>
          ) : status === 'pausado' ? (
            <span className="goal-badge">Pausado</span>
          ) : status === 'arquivado' ? (
            <span className="goal-badge">Arquivado</span>
          ) : (
            <span className="goal-percent">{Math.round(percent)}%</span>
          )}
        </span>
        <span className="goal-tags">
          {goal.categoria} · {TIPO_NOME[goal.tipo]} · Prioridade {PRIORIDADE_NOME[goal.prioridade].toLowerCase()}
          {risco && <em className="goal-risk"> · em risco</em>}
        </span>
        {goal.valor_alvo_cents > 0 ? (
          <span className="goal-amounts">
            <strong>{formatEur(guardado)}</strong> reservados de {formatEur(goal.valor_alvo_cents)}
            {gasto > 0 ? ` · ${formatEur(gasto)} gastos` : ''}
          </span>
        ) : (
          <span className="goal-amounts">Sem meta financeira</span>
        )}
        <span className="goals-progress" aria-hidden="true">
          <span style={{ width: `${percent}%`, background: goal.cor }} />
        </span>
        <span className="goal-meta">
          {status === 'concluido'
            ? 'Objetivo atingido. Parabéns!'
            : goal.valor_alvo_cents > 0
              ? `Faltam ${formatEur(falta)}`
              : 'Em curso'}
          {goal.data_alvo && status === 'ativo' ? ` · até ${formatData(goal.data_alvo)}` : ''}
          {fases.length > 0 ? ` · ${fasesFeitas} de ${fases.length} etapas` : ''}
          {previsao && falta > 0 ? ` · previsão ${formatMes(previsao)}` : ''}
        </span>
      </span>
    </button>
  )
}

/* ================= Editor por etapas ================= */

interface EditorDados {
  goal: Omit<Goal, 'id' | 'created_at' | 'updated_at' | 'concluido' | 'estado'>
  guardadoCents: number
}

function GoalEditor({
  inicial,
  guardadoAtual,
  gastoAtual,
  saving,
  onClose,
  onSave,
}: {
  inicial: Goal | null
  guardadoAtual: number
  gastoAtual: number
  saving: boolean
  onClose: () => void
  onSave: (dados: EditorDados, fasesTitulos: string[]) => void
}) {
  const [passo, setPasso] = useState(1)
  const [tipo, setTipo] = useState<GoalTipo>(inicial?.tipo ?? 'financeiro')
  const [nome, setNome] = useState(inicial?.nome ?? '')
  const categoriaInicial = inicial?.categoria ?? 'Outros'
  const [categoria, setCategoria] = useState(
    GOAL_CATEGORIAS.includes(categoriaInicial) ? categoriaInicial : 'Personalizada',
  )
  const [categoriaCustom, setCategoriaCustom] = useState(
    GOAL_CATEGORIAS.includes(categoriaInicial) ? '' : categoriaInicial,
  )
  const [prioridade, setPrioridade] = useState<GoalPrioridade>(inicial?.prioridade ?? 'media')
  const [alvo, setAlvo] = useState(inicial ? centsToInput(inicial.valor_alvo_cents) : '')
  const [guardado, setGuardado] = useState(centsToInput(guardadoAtual))
  const [dataInicio, setDataInicio] = useState(inicial?.data_inicio ?? hojeIso())
  const [semLimite, setSemLimite] = useState(inicial ? !inicial.data_alvo : false)
  const [dataAlvo, setDataAlvo] = useState(inicial?.data_alvo ?? '')
  const [conta, setConta] = useState(inicial?.conta ?? '')
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '')
  const [notas, setNotas] = useState(inicial?.notas ?? '')
  const [foto, setFoto] = useState<string | null>(inicial?.foto_base64 ?? null)
  const [icone, setIcone] = useState(inicial?.icone ?? 'alvo')
  const [cor, setCor] = useState(inicial?.cor ?? GOAL_CORES[0].valor)
  const [lembrete, setLembrete] = useState(
    inicial?.lembrete_dias === null || inicial?.lembrete_dias === undefined ? '' : String(inicial.lembrete_dias),
  )
  const [recorrencia, setRecorrencia] = useState<GoalRecorrencia>(inicial?.recorrencia ?? 'nenhuma')
  const [modelo, setModelo] = useState('')
  const [fasesEscolhidas, setFasesEscolhidas] = useState<string[]>([])
  const [error, setError] = useState('')
  const [fotoBusy, setFotoBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const alvoCents = alvo.trim() === '' ? 0 : parseEur(alvo)
  const guardadoCents = guardado.trim() === '' ? 0 : parseEur(guardado)
  const faltaPreview =
    alvoCents !== null && guardadoCents !== null
      ? Math.max(0, alvoCents - guardadoCents - gastoAtual)
      : null
  const necessarioPreview = (() => {
    if (faltaPreview === null || semLimite || !dataAlvo || faltaPreview <= 0) return null
    const dias = diasAte(dataAlvo)
    if (dias <= 0) return null
    return {
      mensal: Math.ceil(faltaPreview / Math.max(dias / 30.44, 1 / 30.44)),
      semanal: Math.ceil(faltaPreview / Math.max(dias / 7, 1 / 7)),
    }
  })()

  async function escolherFoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Escolhe um ficheiro de imagem.')
    setFotoBusy(true)
    try {
      setFoto(await fotoParaBase64(file))
      setError('')
    } catch {
      setError('Não consegui ler essa imagem. Tenta outra.')
    } finally {
      setFotoBusy(false)
    }
  }

  function validarPasso(): boolean {
    if (passo === 1) {
      if (!nome.trim()) { setError('Dá um nome ao objetivo.'); return false }
      if (categoria === 'Personalizada' && !categoriaCustom.trim()) {
        setError('Escreve a categoria personalizada.'); return false
      }
    }
    if (passo === 2) {
      if (alvoCents === null || alvoCents < 0) {
        setError('Indica um valor válido, por exemplo 500 ou 1 250,50.'); return false
      }
      if (tipo !== 'pessoal' && alvoCents <= 0) {
        setError('Para este tipo de objetivo, indica um valor pretendido maior que zero.'); return false
      }
      if (guardadoCents === null || guardadoCents < 0) {
        setError('O valor já poupado não pode ser negativo.'); return false
      }
      if (!semLimite && dataAlvo && dataInicio && dataAlvo < dataInicio) {
        setError('A data-limite é anterior à data de início.'); return false
      }
    }
    setError('')
    return true
  }

  function submit() {
    if (!validarPasso()) return
    onSave(
      {
        guardadoCents: guardadoCents ?? 0,
        goal: {
          nome: nome.trim(),
          valor_alvo_cents: alvoCents ?? 0,
          data_alvo: semLimite || !dataAlvo ? null : dataAlvo,
          icone,
          cor,
          categoria: categoria === 'Personalizada' ? categoriaCustom.trim() : categoria,
          tipo,
          prioridade,
          descricao: descricao.trim(),
          notas: notas.trim(),
          conta: conta.trim(),
          data_inicio: dataInicio || null,
          foto_base64: foto,
          lembrete_dias: lembrete === '' ? null : Number(lembrete),
          recorrencia,
        },
      },
      inicial ? [] : fasesEscolhidas,
    )
  }

  const modeloAtual = PHASE_TEMPLATES.find((t) => t.chave === modelo)

  return (
    <div className="gcal-sheet-root" role="dialog" aria-modal="true"
      aria-label={inicial ? 'Editar objetivo' : 'Novo objetivo'}>
      <div className="gcal-sheet">
        <div className="gcal-sheet-head">
          <button type="button" className="gcal-sheet-close" aria-label="Fechar" disabled={saving} onClick={onClose}>
            ✕
          </button>
          <span className="gcal-sheet-grip" aria-hidden="true" />
          <span className="goals-step-label">Passo {passo} de 3</span>
        </div>
        <h2 className="goals-sheet-title">{inicial ? 'Editar objetivo' : 'Novo objetivo'}</h2>
        <div className="goals-steps" aria-hidden="true">
          {[1, 2, 3].map((n) => <span key={n} className={passo >= n ? 'goals-step-on' : ''} />)}
        </div>
        {error && <p className="gcal-sheet-error" role="alert">{error}</p>}

        {passo === 1 && (
          <>
            <div className="goals-field">
              <span>Tipo de objetivo</span>
              <div className="goals-type-grid" role="radiogroup" aria-label="Tipo de objetivo">
                {GOAL_TIPOS.map((t) => (
                  <button key={t.chave} type="button" role="radio" aria-checked={tipo === t.chave}
                    className={tipo === t.chave ? 'goals-type-active' : ''} disabled={saving}
                    onClick={() => setTipo(t.chave)}>
                    <strong>{t.nome}</strong>
                    <small>{t.descricao}</small>
                  </button>
                ))}
              </div>
            </div>
            <label className="goals-field">
              <span>Nome do objetivo</span>
              <input value={nome} onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Comprar um carro" maxLength={80} disabled={saving} />
            </label>
            <label className="goals-field">
              <span>Categoria</span>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value)}
                disabled={saving} className="goals-select goals-select-full">
                {GOAL_CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="Personalizada">Personalizada…</option>
              </select>
            </label>
            {categoria === 'Personalizada' && (
              <label className="goals-field">
                <span>Categoria personalizada</span>
                <input value={categoriaCustom} onChange={(e) => setCategoriaCustom(e.target.value)}
                  placeholder="Ex.: Negócio" maxLength={40} disabled={saving} />
              </label>
            )}
            <div className="goals-field">
              <span>Prioridade</span>
              <div className="goals-segmented" role="radiogroup" aria-label="Prioridade">
                {(['baixa', 'media', 'alta'] as GoalPrioridade[]).map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={prioridade === p}
                    className={prioridade === p ? 'goals-chip-active' : ''} disabled={saving}
                    onClick={() => setPrioridade(p)}>
                    {PRIORIDADE_NOME[p]}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {passo === 2 && (
          <>
            <label className="goals-field">
              <span>Valor pretendido (€){tipo === 'pessoal' ? ' — opcional' : ''}</span>
              <input value={alvo} onChange={(e) => setAlvo(e.target.value)}
                placeholder="Ex.: 5 000" inputMode="decimal" disabled={saving} />
            </label>
            <label className="goals-field">
              <span>{inicial ? 'Reservado atual (€)' : 'Já poupado (€, opcional)'}</span>
              <input value={guardado} onChange={(e) => setGuardado(e.target.value)}
                placeholder="0" inputMode="decimal" disabled={saving} />
            </label>
            <div className="goals-two-cols">
              <label className="goals-field">
                <span>Data de início</span>
                <input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} disabled={saving} />
              </label>
              <label className="goals-field">
                <span>Data-limite</span>
                <input type="date" value={dataAlvo} disabled={saving || semLimite}
                  onChange={(e) => setDataAlvo(e.target.value)} />
              </label>
            </div>
            <label className="goals-check">
              <input type="checkbox" checked={semLimite} disabled={saving}
                onChange={(e) => setSemLimite(e.target.checked)} />
              <span>Sem data-limite</span>
            </label>
            <label className="goals-field">
              <span>Conta ou carteira associada (opcional)</span>
              <input value={conta} onChange={(e) => setConta(e.target.value)}
                placeholder="Ex.: Conta poupança, mealheiro…" maxLength={60} disabled={saving} />
            </label>
            {faltaPreview !== null && (alvoCents ?? 0) > 0 && (
              <section className="goals-plan-preview" aria-label="Planeamento calculado">
                <h3>Planeamento</h3>
                <p>Valor em falta: <strong>{formatEur(faltaPreview)}</strong></p>
                {necessarioPreview ? (
                  <>
                    <p>Poupança mensal necessária: <strong>{formatEur(necessarioPreview.mensal)}/mês</strong></p>
                    <p>Poupança semanal necessária: <strong>{formatEur(necessarioPreview.semanal)}/semana</strong></p>
                    <p className="goal-meta">Objetivo planeável dentro do prazo com esse ritmo.</p>
                  </>
                ) : semLimite || !dataAlvo ? (
                  <p className="goal-meta">Sem data-limite: poupa ao teu ritmo, a previsão aparece com os depósitos.</p>
                ) : (
                  <p className="goal-meta">A data-limite já passou ou é hoje — escolhe uma data futura para planear.</p>
                )}
              </section>
            )}
          </>
        )}

        {passo === 3 && (
          <>
            <label className="goals-field">
              <span>Descrição (opcional)</span>
              <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex.: Poupar para comprar um carro sem financiamento."
                maxLength={400} rows={3} disabled={saving} />
            </label>
            <label className="goals-field">
              <span>Notas (opcional)</span>
              <textarea value={notas} onChange={(e) => setNotas(e.target.value)}
                placeholder="Observações, links, ideias…" maxLength={1000} rows={3} disabled={saving} />
            </label>
            <div className="goals-field">
              <span>Fotografia do objetivo (opcional)</span>
              <div className="goals-photo-row">
                {foto ? <img className="goal-thumb" src={foto} alt="Fotografia do objetivo" /> : null}
                <button type="button" className="goals-secondary-btn" disabled={saving || fotoBusy}
                  onClick={() => fileRef.current?.click()}>
                  {fotoBusy ? 'A preparar…' : foto ? 'Trocar foto' : 'Escolher foto'}
                </button>
                {foto && (
                  <button type="button" className="goals-secondary-btn" disabled={saving}
                    onClick={() => setFoto(null)}>
                    Remover
                  </button>
                )}
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={escolherFoto} />
              </div>
            </div>
            <div className="goals-field">
              <span>Ícone</span>
              <div className="goals-choices" role="radiogroup" aria-label="Ícone do objetivo">
                {GOAL_ICONS.map((item) => (
                  <button key={item.chave} type="button" role="radio" aria-checked={icone === item.chave}
                    aria-label={item.nome}
                    className={`goals-icon-choice${icone === item.chave ? ' goals-choice-active' : ''}`}
                    style={icone === item.chave ? { color: cor, borderColor: cor } : undefined}
                    disabled={saving} onClick={() => setIcone(item.chave)}>
                    <GoalIcon chave={item.chave} size={23} />
                  </button>
                ))}
              </div>
            </div>
            <div className="goals-field">
              <span>Cor</span>
              <div className="gcal-colors" role="radiogroup" aria-label="Cor do objetivo">
                {GOAL_CORES.map((item) => (
                  <button key={item.valor} type="button" role="radio" aria-checked={cor === item.valor}
                    aria-label={item.nome} className={cor === item.valor ? 'gcal-color-active' : ''}
                    style={{ background: item.valor }} disabled={saving} onClick={() => setCor(item.valor)} />
                ))}
              </div>
            </div>
            <div className="goals-two-cols">
              <label className="goals-field">
                <span>Lembrete de prazo</span>
                <select value={lembrete} onChange={(e) => setLembrete(e.target.value)}
                  disabled={saving} className="goals-select goals-select-full">
                  <option value="">Sem lembrete</option>
                  <option value="1">1 dia antes</option>
                  <option value="3">3 dias antes</option>
                  <option value="7">7 dias antes</option>
                  <option value="30">30 dias antes</option>
                </select>
              </label>
              <label className="goals-field">
                <span>Recorrência</span>
                <select value={recorrencia} onChange={(e) => setRecorrencia(e.target.value as GoalRecorrencia)}
                  disabled={saving} className="goals-select goals-select-full">
                  <option value="nenhuma">Não repete</option>
                  <option value="mensal">Mensal</option>
                  <option value="anual">Anual</option>
                </select>
              </label>
            </div>
            <p className="goal-meta">
              O lembrete fica guardado como preferência; os avisos no telemóvel ainda não estão ativos.
            </p>
            {!inicial && tipo !== 'financeiro' && (
              <div className="goals-field">
                <span>Etapas iniciais (modelo opcional)</span>
                <select value={modelo} disabled={saving} className="goals-select goals-select-full"
                  onChange={(e) => {
                    setModelo(e.target.value)
                    const t = PHASE_TEMPLATES.find((x) => x.chave === e.target.value)
                    setFasesEscolhidas(t ? [...t.fases] : [])
                  }}>
                  <option value="">Sem modelo — crio as etapas depois</option>
                  {PHASE_TEMPLATES.map((t) => <option key={t.chave} value={t.chave}>{t.nome}</option>)}
                </select>
                {modeloAtual && (
                  <ul className="goals-template-list">
                    {modeloAtual.fases.map((fase) => (
                      <li key={fase}>
                        <label className="goals-check">
                          <input type="checkbox" disabled={saving}
                            checked={fasesEscolhidas.includes(fase)}
                            onChange={(e) => setFasesEscolhidas((atual) =>
                              e.target.checked ? [...atual, fase] : atual.filter((f) => f !== fase))} />
                          <span>{fase}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}

        <div className="goals-editor-nav">
          {passo > 1 ? (
            <button type="button" className="goals-secondary-btn" disabled={saving}
              onClick={() => { setError(''); setPasso(passo - 1) }}>
              Voltar
            </button>
          ) : <span />}
          {passo < 3 ? (
            <button type="button" className="goals-primary-btn" disabled={saving}
              onClick={() => { if (validarPasso()) setPasso(passo + 1) }}>
              Continuar
            </button>
          ) : (
            <button type="button" className="goals-primary-btn" disabled={saving} onClick={submit}>
              {saving ? 'A guardar…' : inicial ? 'Guardar alterações' : 'Criar objetivo'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/* ================= Página individual ================= */

interface DetailProps {
  goal: Goal
  state: GoalsState
  tab: Tab
  setTab: (t: Tab) => void
  saving: boolean
  autor: string
  onEdit: () => void
  onSaveGoal: (goal: Goal, texto: string, aviso?: string) => void
  onSaveMovement: (m: GoalMovement) => void
  onDeleteMovement: (id: string) => void
  onSavePhase: (p: GoalPhase) => void
  onDeletePhase: (id: string) => void
  onAddPhoto: (foto: string, nota: string) => void
  onDeletePhoto: (id: string) => void
  onDeleteGoal: () => void
  onRenew: () => void
}

function GoalDetail(props: DetailProps) {
  const { goal, state, tab, setTab, saving } = props
  const movements = movementsOf(goal.id, state.movements)
  const phases = phasesOf(goal.id, state.phases)
  const photos = state.photos.filter((p) => p.goal_id === goal.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const guardado = savedCents(goal.id, state.movements)
  const gasto = spentCents(goal.id, state.movements)
  const falta = remainingCents(goal, state.movements)
  const percent = goalProgress(goal, state.movements, state.phases)
  const status = goalStatus(goal, state.movements, state.phases)
  const proximaEtapa = phases.find((p) => p.estado !== 'concluida') ?? null
  const [confirmDelete, setConfirmDelete] = useState(false)

  const tabs: [Tab, string][] = [
    ['geral', 'Visão geral'], ['planeamento', 'Planeamento'], ['etapas', 'Etapas'],
    ['movimentos', 'Movimentos'], ['estatisticas', 'Estatísticas'], ['notas', 'Notas'],
  ]

  function exportar(formato: 'json' | 'csv') {
    const base = goal.nome.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'objetivo'
    if (formato === 'json') {
      download(`${base}.json`, JSON.stringify({
        objetivo: { ...goal, foto_base64: goal.foto_base64 ? '(foto omitida)' : null },
        reservado_cents: guardado, gasto_cents: gasto, falta_cents: falta,
        movimentos: movements, etapas: phases,
        fotos_progresso: photos.map((p) => ({ nota: p.nota, created_at: p.created_at })),
      }, null, 2), 'application/json')
    } else {
      const linhas = [
        'data;tipo;nota;autor;valor_eur',
        ...movements.map((m) => [
          m.created_at.slice(0, 10), MOVIMENTO_NOME[m.tipo],
          `"${m.nota.replace(/"/g, '""')}"`, m.autor,
          (m.valor_cents / 100).toFixed(2).replace('.', ','),
        ].join(';')),
      ]
      download(`${base}-movimentos.csv`, linhas.join('\n'), 'text/csv;charset=utf-8')
    }
  }

  return (
    <main className="goals-main goals-detail-main">
      {goal.foto_base64 && <img className="goal-hero" src={goal.foto_base64} alt="" />}
      <div className="goal-detail-head">
        {!goal.foto_base64 && (
          <span className="goal-icon goal-icon-large" style={{ background: `${goal.cor}33`, color: goal.cor }}>
            <GoalIcon chave={goal.icone} size={30} />
          </span>
        )}
        <div>
          <h2>{goal.nome}</h2>
          <p>
            {goal.categoria} · {TIPO_NOME[goal.tipo]} · Prioridade {PRIORIDADE_NOME[goal.prioridade].toLowerCase()}
          </p>
          <p>
            {status === 'concluido' ? 'Concluído ✓' : status === 'pausado' ? 'Pausado'
              : status === 'arquivado' ? 'Arquivado' : 'Em execução'}
            {goal.data_alvo ? ` · até ${formatData(goal.data_alvo)}` : ' · sem data-limite'}
            {goal.conta ? ` · ${goal.conta}` : ''}
          </p>
        </div>
        <button type="button" className="goals-edit-btn" disabled={saving} onClick={props.onEdit}>
          Editar
        </button>
      </div>

      {goal.valor_alvo_cents > 0 ? (
        <>
          <p className="goal-detail-amounts">
            <strong>{formatEur(guardado)}</strong> reservados de {formatEur(goal.valor_alvo_cents)}
          </p>
          <div className="goals-progress goals-progress-large" aria-hidden="true">
            <span style={{ width: `${percent}%`, background: goal.cor }} />
          </div>
          <p className="goal-meta">
            {Math.round(percent)}% concluído
            {gasto > 0 ? ` · ${formatEur(gasto)} já gastos` : ''}
            {falta > 0 ? ` · faltam ${formatEur(falta)}` : ' · meta atingida'}
          </p>
        </>
      ) : (
        <>
          <div className="goals-progress goals-progress-large" aria-hidden="true">
            <span style={{ width: `${percent}%`, background: goal.cor }} />
          </div>
          <p className="goal-meta">
            {phases.length > 0
              ? `${phases.filter((p) => p.estado === 'concluida').length} de ${phases.length} etapas concluídas (${Math.round(percent)}%)`
              : 'Objetivo pessoal sem meta financeira. Adiciona etapas para acompanhar.'}
          </p>
        </>
      )}

      <nav className="goals-tabs" aria-label="Secções do objetivo">
        {tabs.map(([chave, nome]) => (
          <button key={chave} type="button" aria-selected={tab === chave}
            className={tab === chave ? 'goals-chip-active' : ''} onClick={() => setTab(chave)}>
            {nome}
          </button>
        ))}
      </nav>

      {tab === 'geral' && (
        <section className="goals-section">
          {goal.descricao && <p className="goals-description">{goal.descricao}</p>}
          {proximaEtapa ? (
            <button type="button" className="goals-next-action" onClick={() => setTab('etapas')}>
              <span>Próxima ação</span>
              <strong>{proximaEtapa.titulo}</strong>
              <small>
                {FASE_NOME[proximaEtapa.estado]}
                {proximaEtapa.prazo ? ` · até ${formatData(proximaEtapa.prazo)}` : ''}
                {proximaEtapa.descricao ? ` · ${proximaEtapa.descricao}` : ''}
              </small>
            </button>
          ) : phases.length > 0 ? (
            <p className="goals-next-action"><span>Etapas</span><strong>Todas concluídas ✓</strong></p>
          ) : null}

          <div className="goals-kpis">
            <div><span>Reservado</span><strong>{formatEur(guardado)}</strong></div>
            <div><span>Já gasto</span><strong>{formatEur(gasto)}</strong></div>
            <div><span>Em falta</span><strong>{formatEur(falta)}</strong></div>
            <div>
              <span>Etapas</span>
              <strong>{phases.filter((p) => p.estado === 'concluida').length}/{phases.length}</strong>
            </div>
          </div>

          <h3>Conquistas</h3>
          <ul className="goals-achievements">
            {achievements(goal, state.movements, state.phases).map((a) => (
              <li key={a.chave} className={a.feito ? 'goals-achievement-on' : ''}>
                {a.feito ? '🏆' : '○'} {a.nome}
              </li>
            ))}
          </ul>

          <div className="goals-actions">
            <button type="button" className="goals-primary-btn" disabled={saving}
              onClick={() => setTab('movimentos')}>
              Adicionar movimento
            </button>
            {goal.estado === 'ativo' && (
              <button type="button" className="goals-secondary-btn" disabled={saving}
                onClick={() => props.onSaveGoal({ ...goal, estado: 'pausado' }, 'A pausar…', 'Objetivo pausado.')}>
                Pausar objetivo
              </button>
            )}
            {goal.estado === 'pausado' && (
              <button type="button" className="goals-secondary-btn" disabled={saving}
                onClick={() => props.onSaveGoal({ ...goal, estado: 'ativo' }, 'A retomar…', 'Objetivo retomado.')}>
                Retomar objetivo
              </button>
            )}
            {goal.estado !== 'arquivado' ? (
              <button type="button" className="goals-secondary-btn" disabled={saving}
                onClick={() => props.onSaveGoal({ ...goal, estado: 'arquivado' }, 'A arquivar…', 'Objetivo arquivado.')}>
                Arquivar
              </button>
            ) : (
              <button type="button" className="goals-secondary-btn" disabled={saving}
                onClick={() => props.onSaveGoal({ ...goal, estado: 'ativo' }, 'A desarquivar…', 'Objetivo desarquivado.')}>
                Desarquivar
              </button>
            )}
            {status === 'concluido' && goal.recorrencia !== 'nenhuma' && (
              <button type="button" className="goals-secondary-btn" disabled={saving} onClick={props.onRenew}>
                Criar próximo período ({goal.recorrencia})
              </button>
            )}
            <button type="button" className="goals-secondary-btn" onClick={() => exportar('json')}>
              Exportar JSON
            </button>
            <button type="button" className="goals-secondary-btn" onClick={() => exportar('csv')}>
              Exportar movimentos CSV
            </button>
          </div>

          {confirmDelete ? (
            <div className="gcal-sheet-delete-confirm">
              <span>Apagar mesmo este objetivo e todo o histórico?</span>
              <button type="button" disabled={saving} onClick={() => setConfirmDelete(false)}>Cancelar</button>
              <button type="button" className="gcal-sheet-delete-yes" disabled={saving} onClick={props.onDeleteGoal}>
                Apagar
              </button>
            </div>
          ) : (
            <button type="button" className="gcal-sheet-delete" disabled={saving}
              onClick={() => setConfirmDelete(true)}>
              Apagar objetivo
            </button>
          )}
        </section>
      )}

      {tab === 'planeamento' && (
        <PlanningTab goal={goal} state={state} saving={saving}
          onSaveGoal={props.onSaveGoal} />
      )}
      {tab === 'etapas' && (
        <PhasesTab goal={goal} phases={phases} saving={saving}
          onSavePhase={props.onSavePhase} onDeletePhase={props.onDeletePhase} />
      )}
      {tab === 'movimentos' && (
        <MovementsTab goal={goal} movements={movements} guardado={guardado} saving={saving}
          autor={props.autor} onSaveMovement={props.onSaveMovement}
          onDeleteMovement={props.onDeleteMovement} />
      )}
      {tab === 'estatisticas' && (
        <StatsTab goal={goal} state={state} movements={movements} phases={phases}
          photos={photos} saving={saving} onAddPhoto={props.onAddPhoto}
          onDeletePhoto={props.onDeletePhoto} />
      )}
      {tab === 'notas' && (
        <NotesTab goal={goal} saving={saving} onSaveGoal={props.onSaveGoal} exportar={exportar} />
      )}
    </main>
  )
}

/* ================= Planeamento / simulador ================= */

function PlanningTab({
  goal, state, saving, onSaveGoal,
}: {
  goal: Goal
  state: GoalsState
  saving: boolean
  onSaveGoal: DetailProps['onSaveGoal']
}) {
  const falta = remainingCents(goal, state.movements)
  const necessario = neededPerPeriod(goal, state.movements)
  const ritmo = paceCentsPerMonth(goal, state.movements)
  const previsao = forecastDate(goal, state.movements)
  const [mensal, setMensal] = useState(
    necessario && necessario.mensalCents > 0 ? centsToInput(necessario.mensalCents) : '100',
  )
  const [novaData, setNovaData] = useState(goal.data_alvo ?? '')
  const [semLimite, setSemLimite] = useState(!goal.data_alvo)
  const mensalCents = parseEur(mensal) ?? 0
  const mesesCustom = monthsToFinish(falta, mensalCents)

  const cenarios = [5000, 10000, 20000, 30000]
    .filter((v) => v !== mensalCents)
    .map((v) => ({ valor: v, meses: monthsToFinish(falta, v) }))
  if (mensalCents > 0) cenarios.unshift({ valor: mensalCents, meses: mesesCustom })

  const recomendacoes: string[] = []
  if (falta > 0 && necessario && ritmo !== null && ritmo > 0 && ritmo < necessario.mensalCents) {
    recomendacoes.push(
      `Aumenta a poupança em ${formatEur(necessario.mensalCents - Math.round(ritmo))}/mês para cumprires o prazo.`,
    )
    const mesesExtra = Math.ceil(falta / ritmo) - Math.max(1, Math.round(necessario.meses))
    if (mesesExtra > 0) recomendacoes.push(`Ou adia a data-limite cerca de ${mesesExtra} ${mesesExtra === 1 ? 'mês' : 'meses'} mantendo o ritmo atual.`)
  }
  if (falta > 0 && ritmo === null) {
    recomendacoes.push('Regista o primeiro depósito para a app calcular o teu ritmo e a previsão.')
  }
  if (goal.data_alvo && diasAte(goal.data_alvo) < 0 && falta > 0) {
    recomendacoes.push('O prazo já passou: define uma nova data-limite realista abaixo.')
  }
  if (falta <= 0 && goal.valor_alvo_cents > 0) {
    recomendacoes.push('Meta financeira atingida. Podes arquivar ou, se for recorrente, criar o próximo período.')
  }

  return (
    <section className="goals-section">
      {goal.valor_alvo_cents <= 0 ? (
        <p className="goal-meta">Este objetivo não tem meta financeira. O planeamento faz-se pelas etapas e prazos.</p>
      ) : (
        <>
          <div className="goals-kpis">
            <div><span>Em falta</span><strong>{formatEur(falta)}</strong></div>
            <div>
              <span>Poupança mensal necessária</span>
              <strong>{necessario ? `${formatEur(necessario.mensalCents)}/mês` : '—'}</strong>
            </div>
            <div>
              <span>Poupança semanal necessária</span>
              <strong>{necessario ? `${formatEur(necessario.semanalCents)}/semana` : '—'}</strong>
            </div>
            <div>
              <span>Ritmo atual</span>
              <strong>{ritmo !== null && ritmo > 0 ? `${formatEur(Math.round(ritmo))}/mês` : 'sem ritmo'}</strong>
            </div>
          </div>
          {goal.data_alvo && falta > 0 && (
            <p className={isAtRisk(goal, state.movements, state.phases) ? 'goals-warning' : 'goal-meta'}>
              {diasAte(goal.data_alvo) < 0
                ? '⚠️ Data-limite ultrapassada: o plano atual já não é viável nesse prazo.'
                : previsao
                  ? `Previsão ao ritmo atual: ${formatMes(previsao)} (prazo: ${formatData(goal.data_alvo)}).`
                  : 'Ainda sem ritmo de poupança para prever a conclusão.'}
            </p>
          )}

          <h3>Simulador de poupança</h3>
          <label className="goals-field">
            <span>Se poupares por mês (€)</span>
            <input value={mensal} onChange={(e) => setMensal(e.target.value)}
              inputMode="decimal" placeholder="Ex.: 150" />
          </label>
          <input
            type="range" min={10} max={1000} step={10} className="goals-range"
            aria-label="Valor mensal simulado"
            value={Math.min(1000, Math.max(10, Math.round(mensalCents / 100) || 10))}
            onChange={(e) => setMensal(e.target.value)}
          />
          {mesesCustom !== null && falta > 0 && (
            <p className="goal-meta">
              Com {formatEur(mensalCents)}/mês concluis em {mesesCustom}{' '}
              {mesesCustom === 1 ? 'mês' : 'meses'} (
              {formatMes(new Date(Date.now() + mesesCustom * 30.44 * 86_400_000))}).
              Semanal equivalente: {formatEur(Math.round((mensalCents * 12) / 52))}/semana.
            </p>
          )}
          <table className="goals-table">
            <thead><tr><th>Cenário</th><th>Tempo até concluir</th><th>Data prevista</th></tr></thead>
            <tbody>
              {cenarios.map((c) => (
                <tr key={c.valor} className={c.valor === mensalCents ? 'goals-row-active' : ''}>
                  <td>{formatEur(c.valor)}/mês</td>
                  <td>{c.meses === null ? '—' : c.meses === 0 ? 'já concluído' : `${c.meses} ${c.meses === 1 ? 'mês' : 'meses'}`}</td>
                  <td>{c.meses ? formatMes(new Date(Date.now() + c.meses * 30.44 * 86_400_000)) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {recomendacoes.length > 0 && (
        <>
          <h3>Recomendações</h3>
          <ul className="goals-recommendations">
            {recomendacoes.map((r) => <li key={r}>{r}</li>)}
          </ul>
          <p className="goal-meta">Sugestões calculadas a partir dos teus números, sem serviços externos.</p>
        </>
      )}

      <h3>Alterar data-limite</h3>
      <label className="goals-field">
        <span>Nova data-limite</span>
        <input type="date" value={novaData} disabled={saving || semLimite}
          onChange={(e) => setNovaData(e.target.value)} />
      </label>
      <label className="goals-check">
        <input type="checkbox" checked={semLimite} disabled={saving}
          onChange={(e) => setSemLimite(e.target.checked)} />
        <span>Sem data-limite</span>
      </label>
      <button type="button" className="goals-secondary-btn" disabled={saving}
        onClick={() => onSaveGoal(
          { ...goal, data_alvo: semLimite || !novaData ? null : novaData },
          'A guardar o prazo…', 'Data-limite atualizada; planeamento recalculado.',
        )}>
        Guardar data-limite
      </button>
    </section>
  )
}

/* ================= Etapas ================= */

function PhasesTab({
  goal, phases, saving, onSavePhase, onDeletePhase,
}: {
  goal: Goal
  phases: GoalPhase[]
  saving: boolean
  onSavePhase: (p: GoalPhase) => void
  onDeletePhase: (id: string) => void
}) {
  const [editing, setEditing] = useState<GoalPhase | 'nova' | null>(null)
  const feitas = phases.filter((p) => p.estado === 'concluida').length
  return (
    <section className="goals-section">
      <p className="goal-meta">
        {phases.length === 0
          ? 'Ainda sem etapas. Divide o objetivo em fases — concluir uma etapa não mexe no dinheiro guardado.'
          : `${feitas} de ${phases.length} etapas concluídas. As etapas são independentes dos pagamentos.`}
      </p>
      {phases.length > 0 && (
        <div className="goals-progress" aria-hidden="true">
          <span style={{ width: `${(feitas / phases.length) * 100}%`, background: goal.cor }} />
        </div>
      )}
      <ul className="goals-phases">
        {phases.map((p) => (
          <li key={p.id} className={p.estado === 'concluida' ? 'goals-phase-done' : ''}>
            <button type="button" className="goals-phase-main" disabled={saving}
              onClick={() => setEditing(p)}>
              <span className="goals-phase-check" aria-hidden="true">
                {p.estado === 'concluida' ? '✓' : p.estado === 'em_progresso' ? '◐' : '○'}
              </span>
              <span>
                <strong>{p.titulo}</strong>
                <small>
                  {FASE_NOME[p.estado]}
                  {p.prazo ? ` · até ${formatData(p.prazo)}` : ''}
                  {p.valor_cents !== null ? ` · ${formatEur(p.valor_cents)}` : ''}
                  {p.descricao ? ` · ${p.descricao}` : ''}
                </small>
              </span>
            </button>
            <select
              value={p.estado} disabled={saving} className="goals-select"
              aria-label={`Estado de ${p.titulo}`}
              onChange={(e) => onSavePhase({ ...p, estado: e.target.value as PhaseEstado })}
            >
              <option value="por_iniciar">Por iniciar</option>
              <option value="em_progresso">Em progresso</option>
              <option value="concluida">Concluída</option>
            </select>
          </li>
        ))}
      </ul>
      <button type="button" className="goals-primary-btn" disabled={saving}
        onClick={() => setEditing('nova')}>
        Adicionar etapa
      </button>
      {editing && (
        <PhaseEditor
          inicial={editing === 'nova' ? null : editing}
          saving={saving}
          onClose={() => setEditing(null)}
          onDelete={editing !== 'nova' ? () => { onDeletePhase(editing.id); setEditing(null) } : undefined}
          onSave={(dados) => {
            const base = editing === 'nova'
              ? novaFase(goal.id, dados.titulo, phases.length)
              : editing
            onSavePhase({ ...base, ...dados })
            setEditing(null)
          }}
        />
      )}
    </section>
  )
}

function PhaseEditor({
  inicial, saving, onClose, onSave, onDelete,
}: {
  inicial: GoalPhase | null
  saving: boolean
  onClose: () => void
  onSave: (dados: Pick<GoalPhase, 'titulo' | 'descricao' | 'estado' | 'prazo' | 'valor_cents'>) => void
  onDelete?: () => void
}) {
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '')
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '')
  const [estado, setEstado] = useState<PhaseEstado>(inicial?.estado ?? 'por_iniciar')
  const [prazo, setPrazo] = useState(inicial?.prazo ?? '')
  const [valor, setValor] = useState(inicial?.valor_cents !== null && inicial?.valor_cents !== undefined
    ? centsToInput(inicial.valor_cents) : '')
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  function submit() {
    if (!titulo.trim()) return setError('Dá um título à etapa.')
    const valorCents = valor.trim() === '' ? null : parseEur(valor)
    if (valor.trim() !== '' && (valorCents === null || valorCents < 0)) {
      return setError('Indica um valor válido ou deixa em branco.')
    }
    onSave({
      titulo: titulo.trim(), descricao: descricao.trim(), estado,
      prazo: prazo || null, valor_cents: valorCents,
    })
  }

  return (
    <div className="gcal-sheet-root" role="dialog" aria-modal="true"
      aria-label={inicial ? 'Editar etapa' : 'Nova etapa'}>
      <div className="gcal-sheet">
        <div className="gcal-sheet-head">
          <button type="button" className="gcal-sheet-close" aria-label="Fechar" disabled={saving} onClick={onClose}>✕</button>
          <span className="gcal-sheet-grip" aria-hidden="true" />
          <button type="button" className="gcal-sheet-save" disabled={saving} onClick={submit}>
            {saving ? 'A guardar…' : 'Guardar'}
          </button>
        </div>
        <h2 className="goals-sheet-title">{inicial ? 'Editar etapa' : 'Nova etapa'}</h2>
        {error && <p className="gcal-sheet-error" role="alert">{error}</p>}
        <label className="goals-field">
          <span>Título</span>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: Exame teórico" maxLength={80} disabled={saving} />
        </label>
        <label className="goals-field">
          <span>Descrição (opcional)</span>
          <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)}
            rows={2} maxLength={300} disabled={saving} />
        </label>
        <div className="goals-two-cols">
          <label className="goals-field">
            <span>Estado</span>
            <select value={estado} onChange={(e) => setEstado(e.target.value as PhaseEstado)}
              disabled={saving} className="goals-select goals-select-full">
              <option value="por_iniciar">Por iniciar</option>
              <option value="em_progresso">Em progresso</option>
              <option value="concluida">Concluída</option>
            </select>
          </label>
          <label className="goals-field">
            <span>Prazo (opcional)</span>
            <input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} disabled={saving} />
          </label>
        </div>
        <label className="goals-field">
          <span>Valor associado (€, opcional)</span>
          <input value={valor} onChange={(e) => setValor(e.target.value)}
            inputMode="decimal" placeholder="Ex.: 99" disabled={saving} />
        </label>
        <p className="goal-meta">O valor é só referência da etapa; concluir a etapa não regista nenhum pagamento.</p>
        {onDelete && (confirmDelete ? (
          <div className="gcal-sheet-delete-confirm">
            <span>Apagar esta etapa?</span>
            <button type="button" disabled={saving} onClick={() => setConfirmDelete(false)}>Cancelar</button>
            <button type="button" className="gcal-sheet-delete-yes" disabled={saving} onClick={onDelete}>Apagar</button>
          </div>
        ) : (
          <button type="button" className="gcal-sheet-delete" disabled={saving}
            onClick={() => setConfirmDelete(true)}>
            Apagar etapa
          </button>
        ))}
      </div>
    </div>
  )
}

/* ================= Movimentos ================= */

function MovementsTab({
  goal, movements, guardado, saving, autor, onSaveMovement, onDeleteMovement,
}: {
  goal: Goal
  movements: GoalMovement[]
  guardado: number
  saving: boolean
  autor: string
  onSaveMovement: (m: GoalMovement) => void
  onDeleteMovement: (id: string) => void
}) {
  const [tipo, setTipo] = useState<MovementTipo>('deposito')
  const [valor, setValor] = useState('')
  const [nota, setNota] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const historico = [...movements].sort((a, b) => b.created_at.localeCompare(a.created_at))
  let saldoCorrido = 0
  const saldos = new Map<string, number>()
  for (const m of [...movements].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    saldoCorrido += m.valor_cents
    saldos.set(m.id, saldoCorrido)
  }

  function submit() {
    const cents = parseEur(valor)
    if (cents === null || cents <= 0) return setError('Indica um valor maior que zero, por exemplo 50 ou 25,50.')
    const existente = editingId ? movements.find((m) => m.id === editingId) : null
    const sinal =
      tipo === 'deposito' ? cents
      : tipo === 'ajuste' ? (existente && existente.valor_cents < 0 ? -cents : cents)
      : -cents
    const baseReservado = guardado - (existente?.valor_cents ?? 0)
    if (sinal < 0 && Math.abs(sinal) > baseReservado) {
      return setError(`Só tens ${formatEur(baseReservado)} reservados neste objetivo.`)
    }
    setError('')
    if (existente) {
      onSaveMovement({ ...existente, valor_cents: sinal, nota: nota.trim(), tipo })
    } else {
      onSaveMovement(novoMovimento(goal.id, sinal, nota, tipo, autor))
    }
    setValor('')
    setNota('')
    setEditingId(null)
  }

  return (
    <section className="goals-section">
      <p className="goal-meta">
        Reservado agora: <strong>{formatEur(guardado)}</strong>. «Gasto» sai da reserva porque já
        pagaste algo do objetivo, mas continua a contar para a meta; «levantamento» é tirar dinheiro
        para outro fim.
      </p>
      <div className="goals-segmented goals-segmented-wrap" role="tablist" aria-label="Tipo de movimento">
        {(Object.keys(MOVIMENTO_NOME) as MovementTipo[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tipo === t}
            className={tipo === t ? 'goals-chip-active' : ''} disabled={saving}
            onClick={() => setTipo(t)}>
            {MOVIMENTO_NOME[t]}
          </button>
        ))}
      </div>
      {error && <p className="gcal-sheet-error" role="alert">{error}</p>}
      <label className="goals-field">
        <span>Valor (€)</span>
        <input value={valor} onChange={(e) => setValor(e.target.value)}
          placeholder="Ex.: 50" inputMode="decimal" disabled={saving} />
      </label>
      <label className="goals-field">
        <span>Nota (opcional)</span>
        <input value={nota} onChange={(e) => setNota(e.target.value)}
          placeholder="Ex.: salário, inscrição, exame…" maxLength={120} disabled={saving} />
      </label>
      <button type="button" className="goals-primary-btn goals-movement-btn" disabled={saving} onClick={submit}>
        {saving ? 'A registar…' : editingId ? 'Guardar correção' : `Registar ${MOVIMENTO_NOME[tipo].toLowerCase()}`}
      </button>
      {editingId && (
        <button type="button" className="goals-secondary-btn" disabled={saving}
          onClick={() => { setEditingId(null); setValor(''); setNota('') }}>
          Cancelar correção
        </button>
      )}

      <h3 className="goals-history-title">Histórico</h3>
      {historico.length === 0 ? (
        <p className="goal-meta">Ainda sem movimentos. Regista o primeiro depósito acima.</p>
      ) : (
        <ul className="goals-history">
          {historico.map((m) => (
            <li key={m.id}>
              <span className="goals-history-text">
                <strong>{m.nota || MOVIMENTO_NOME[m.tipo]}</strong>
                <small>
                  {MOVIMENTO_NOME[m.tipo]} · {formatDataHora(m.created_at)}
                  {m.autor ? ` · ${m.autor}` : ''} · saldo {formatEur(saldos.get(m.id) ?? 0)}
                </small>
              </span>
              <strong className={m.valor_cents >= 0 ? 'goals-history-in' : 'goals-history-out'}>
                {m.valor_cents >= 0 ? '+' : '−'}{formatEur(Math.abs(m.valor_cents))}
              </strong>
              <span className="goals-history-actions">
                <button type="button" disabled={saving} aria-label="Corrigir movimento"
                  onClick={() => {
                    setEditingId(m.id)
                    setTipo(m.tipo)
                    setValor(centsToInput(Math.abs(m.valor_cents)))
                    setNota(m.nota)
                  }}>
                  Editar
                </button>
                <button type="button" disabled={saving} aria-label="Apagar movimento"
                  onClick={() => onDeleteMovement(m.id)}>
                  Apagar
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* ================= Estatísticas + fotos de progresso ================= */

function StatsTab({
  goal, state, movements, phases, photos, saving, onAddPhoto, onDeletePhoto,
}: {
  goal: Goal
  state: GoalsState
  movements: GoalMovement[]
  phases: GoalPhase[]
  photos: GoalsState['photos']
  saving: boolean
  onAddPhoto: (foto: string, nota: string) => void
  onDeletePhoto: (id: string) => void
}) {
  const [notaFoto, setNotaFoto] = useState('')
  const [fotoBusy, setFotoBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const meses = useMemo(() => {
    const resultado: { rotulo: string; liquido: number; saldo: number }[] = []
    const hoje = new Date()
    for (let i = 5; i >= 0; i--) {
      const ref = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1)
      const fim = new Date(ref.getFullYear(), ref.getMonth() + 1, 1)
      const doMes = movements.filter((m) => {
        const d = new Date(m.created_at)
        return d >= ref && d < fim
      })
      const saldo = movements
        .filter((m) => new Date(m.created_at) < fim)
        .reduce((s, m) => s + m.valor_cents, 0)
      resultado.push({
        rotulo: new Intl.DateTimeFormat('pt-PT', { month: 'short' }).format(ref),
        liquido: doMes.reduce((s, m) => s + m.valor_cents, 0),
        saldo,
      })
    }
    return resultado
  }, [movements])
  const maxSaldo = Math.max(1, ...meses.map((m) => Math.abs(m.saldo)))

  const depositos = movements.filter((m) => m.tipo === 'deposito')
  const totalDepositos = depositos.reduce((s, m) => s + m.valor_cents, 0)
  const maiorDeposito = depositos.reduce((max, m) => Math.max(max, m.valor_cents), 0)
  const ritmo = paceCentsPerMonth(goal, state.movements)
  const previsao = forecastDate(goal, state.movements)

  async function escolherFoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Escolhe um ficheiro de imagem.')
    setFotoBusy(true)
    try {
      onAddPhoto(await fotoParaBase64(file), notaFoto.trim())
      setNotaFoto('')
      setError('')
    } catch {
      setError('Não consegui ler essa imagem. Tenta outra.')
    } finally {
      setFotoBusy(false)
    }
  }

  return (
    <section className="goals-section">
      <div className="goals-kpis">
        <div><span>Total depositado</span><strong>{formatEur(totalDepositos)}</strong></div>
        <div><span>Maior depósito</span><strong>{formatEur(maiorDeposito)}</strong></div>
        <div>
          <span>Ritmo mensal</span>
          <strong>{ritmo !== null && ritmo > 0 ? `${formatEur(Math.round(ritmo))}/mês` : '—'}</strong>
        </div>
        <div>
          <span>Previsão de conclusão</span>
          <strong>{previsao ? formatMes(previsao) : '—'}</strong>
        </div>
      </div>

      <h3>Evolução do reservado (6 meses)</h3>
      <div className="goals-chart" role="img"
        aria-label={meses.map((m) => `${m.rotulo}: ${formatEur(m.saldo)}`).join('; ')}>
        {meses.map((m) => (
          <div key={m.rotulo} className="goals-chart-col">
            <span className="goals-chart-value">{formatEur(m.saldo)}</span>
            <span className="goals-chart-bar"
              style={{ height: `${Math.max(4, (Math.abs(m.saldo) / maxSaldo) * 100)}%`, background: goal.cor }} />
            <span className="goals-chart-label">{m.rotulo}</span>
            <small className={m.liquido >= 0 ? 'goals-history-in' : 'goals-history-out'}>
              {m.liquido >= 0 ? '+' : '−'}{formatEur(Math.abs(m.liquido))}
            </small>
          </div>
        ))}
      </div>

      <h3>Conquistas</h3>
      <ul className="goals-achievements">
        {achievements(goal, state.movements, phases).map((a) => (
          <li key={a.chave} className={a.feito ? 'goals-achievement-on' : ''}>
            {a.feito ? '🏆' : '○'} {a.nome}
          </li>
        ))}
      </ul>

      <h3>Fotos de progresso</h3>
      {error && <p className="gcal-sheet-error" role="alert">{error}</p>}
      <label className="goals-field">
        <span>Nota da foto (opcional)</span>
        <input value={notaFoto} onChange={(e) => setNotaFoto(e.target.value)}
          placeholder="Ex.: primeira aula prática" maxLength={80} disabled={saving} />
      </label>
      <button type="button" className="goals-secondary-btn" disabled={saving || fotoBusy}
        onClick={() => fileRef.current?.click()}>
        {fotoBusy ? 'A preparar…' : 'Adicionar foto de progresso'}
      </button>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={escolherFoto} />
      {photos.length === 0 ? (
        <p className="goal-meta">Ainda sem fotos. Regista visualmente a evolução deste objetivo.</p>
      ) : (
        <ul className="goals-photos">
          {photos.map((p) => (
            <li key={p.id}>
              <img src={p.foto_base64} alt={p.nota || 'Foto de progresso'} />
              <span>
                <strong>{p.nota || 'Progresso'}</strong>
                <small>{formatDataHora(p.created_at)}</small>
              </span>
              <button type="button" disabled={saving} onClick={() => onDeletePhoto(p.id)}>
                Apagar
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* ================= Notas / definições ================= */

function NotesTab({
  goal, saving, onSaveGoal, exportar,
}: {
  goal: Goal
  saving: boolean
  onSaveGoal: DetailProps['onSaveGoal']
  exportar: (f: 'json' | 'csv') => void
}) {
  const [descricao, setDescricao] = useState(goal.descricao)
  const [notas, setNotas] = useState(goal.notas)
  const [conta, setConta] = useState(goal.conta)
  const [lembrete, setLembrete] = useState(goal.lembrete_dias === null ? '' : String(goal.lembrete_dias))
  const [recorrencia, setRecorrencia] = useState<GoalRecorrencia>(goal.recorrencia)
  return (
    <section className="goals-section">
      <label className="goals-field">
        <span>Descrição</span>
        <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)}
          rows={3} maxLength={400} disabled={saving} />
      </label>
      <label className="goals-field">
        <span>Notas e observações</span>
        <textarea value={notas} onChange={(e) => setNotas(e.target.value)}
          rows={5} maxLength={1000} disabled={saving}
          placeholder="Ideias, contactos, próximos passos…" />
      </label>
      <label className="goals-field">
        <span>Conta ou carteira associada</span>
        <input value={conta} onChange={(e) => setConta(e.target.value)}
          maxLength={60} disabled={saving} placeholder="Ex.: Conta poupança" />
      </label>
      <div className="goals-two-cols">
        <label className="goals-field">
          <span>Lembrete de prazo</span>
          <select value={lembrete} onChange={(e) => setLembrete(e.target.value)}
            disabled={saving} className="goals-select goals-select-full">
            <option value="">Sem lembrete</option>
            <option value="1">1 dia antes</option>
            <option value="3">3 dias antes</option>
            <option value="7">7 dias antes</option>
            <option value="30">30 dias antes</option>
          </select>
        </label>
        <label className="goals-field">
          <span>Recorrência</span>
          <select value={recorrencia} onChange={(e) => setRecorrencia(e.target.value as GoalRecorrencia)}
            disabled={saving} className="goals-select goals-select-full">
            <option value="nenhuma">Não repete</option>
            <option value="mensal">Mensal</option>
            <option value="anual">Anual</option>
          </select>
        </label>
      </div>
      <p className="goal-meta">
        Lembrete guardado como preferência (avisos no telemóvel em breve). Se o objetivo for
        recorrente, ao concluir aparece a opção de criar o próximo período sem perder este histórico.
      </p>
      <button type="button" className="goals-primary-btn" disabled={saving}
        onClick={() => onSaveGoal({
          ...goal, descricao: descricao.trim(), notas: notas.trim(), conta: conta.trim(),
          lembrete_dias: lembrete === '' ? null : Number(lembrete), recorrencia,
        }, 'A guardar…', 'Notas e definições guardadas.')}>
        Guardar notas e definições
      </button>

      <h3>Partilha</h3>
      <p className="goal-meta">
        Objetivos partilhados (duas ou mais pessoas a contribuir) estão em breve. Os movimentos já
        registam quem os fez, para a partilha não perder o histórico.
      </p>
      <h3>Exportação</h3>
      <div className="goals-actions">
        <button type="button" className="goals-secondary-btn" onClick={() => exportar('json')}>
          Exportar objetivo (JSON)
        </button>
        <button type="button" className="goals-secondary-btn" onClick={() => exportar('csv')}>
          Exportar movimentos (CSV)
        </button>
      </div>
    </section>
  )
}

/* ================= Ícones ================= */

function IconWrap({ size, children }: { size: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

export function GoalIcon({ chave, size = 24 }: { chave: string; size?: number }) {
  switch (chave) {
    case 'poupanca':
      return (
        <IconWrap size={size}>
          <path d="M5 11a7 5.5 0 0 1 14 0c0 3-2.5 5.5-7 5.5S5 14 5 11Z" />
          <path d="M9 6.5c.8-1.6 2.4-2.5 4.5-2.3" />
          <circle cx="15.5" cy="10.5" r=".9" fill="currentColor" stroke="none" />
          <path d="M8 16.5 7 20M16 16.5l1 3.5" />
        </IconWrap>
      )
    case 'casa':
      return (
        <IconWrap size={size}>
          <path d="m3 10.5 9-7.5 9 7.5" />
          <path d="M5 9.5V21h14V9.5" />
          <path d="M9.5 21v-6h5v6" />
        </IconWrap>
      )
    case 'carro':
      return (
        <IconWrap size={size}>
          <path d="M4 16 5.6 9.8A2 2 0 0 1 7.5 8.3h9a2 2 0 0 1 1.9 1.5L20 16" />
          <path d="M3 16h18v4h-2.5M3 20h2.5" />
          <circle cx="7.5" cy="17.5" r="1.6" />
          <circle cx="16.5" cy="17.5" r="1.6" />
        </IconWrap>
      )
    case 'viagem':
      return (
        <IconWrap size={size}>
          <path d="M10.5 13.5 3 11l1.8-1.8L11 11l4.2-6.2c.5-.8 1.8-.9 2.5-.2.7.7.6 1.9-.2 2.5L11.5 11l1.7 6.2L11.4 19l-1-5.5Z" />
        </IconWrap>
      )
    case 'telemovel':
      return (
        <IconWrap size={size}>
          <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
          <path d="M11 18.5h2" />
        </IconWrap>
      )
    case 'computador':
      return (
        <IconWrap size={size}>
          <rect x="4" y="4.5" width="16" height="11" rx="2" />
          <path d="M2.5 19.5h19" />
        </IconWrap>
      )
    case 'formacao':
      return (
        <IconWrap size={size}>
          <path d="m12 4 10 4.5-10 4.5L2 8.5 12 4Z" />
          <path d="M6 10.8V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-5.2" />
          <path d="M22 8.5V15" />
        </IconWrap>
      )
    case 'saude':
      return (
        <IconWrap size={size}>
          <path d="M12 20.5S3.5 15.5 3.5 9.6A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.5 2.9c0 5.9-8.5 10.9-8.5 10.9Z" />
        </IconWrap>
      )
    case 'presente':
      return (
        <IconWrap size={size}>
          <rect x="3.5" y="8" width="17" height="4" rx="1" />
          <path d="M5.5 12v8.5h13V12M12 8v12.5" />
          <path d="M12 8a3 3 0 1 1 3-3c0 2-3 3-3 3Zm0 0a3 3 0 1 0-3-3c0 2 3 3 3 3Z" />
        </IconWrap>
      )
    default:
      return (
        <IconWrap size={size}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
        </IconWrap>
      )
  }
}
