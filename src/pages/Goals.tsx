import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { Spinner, WaitingOverlay, waitMinimum } from '../components/Loading'
import { novoId } from '../lib/calendar'
import {
  GOAL_CORES,
  GOAL_ICONS,
  addMovement,
  centsToInput,
  deleteGoal,
  fetchGoals,
  formatEur,
  goalProgress,
  isConcluido,
  novoMovimento,
  parseEur,
  saveGoal,
  savedCents,
  type Goal,
  type GoalsState,
} from '../lib/goals'

interface Props {
  user: User
  onOpenMenu: () => void
}

type Sheet =
  | { tipo: 'criar' }
  | { tipo: 'editar'; goal: Goal }
  | { tipo: 'detalhe'; goalId: string }
  | null

function formatDataAlvo(data: string): string {
  const [ano, mes, dia] = data.split('-').map(Number)
  return new Intl.DateTimeFormat('pt-PT', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ano, mes - 1, dia))
}

function formatDataMovimento(iso: string): string {
  return new Intl.DateTimeFormat('pt-PT', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso))
}

export default function GoalsPage({ user, onOpenMenu }: Props) {
  const [state, setState] = useState<GoalsState | null>(null)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [saving, setSaving] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    const startedAt = Date.now()
    fetchGoals(user)
      .then(async (loaded) => {
        await waitMinimum(startedAt)
        if (active) setState(loaded)
      })
      .catch(async () => {
        await waitMinimum(startedAt)
        if (active) setState({ goals: [], movements: [], localOnly: true })
      })
    return () => {
      active = false
    }
  }, [user])

  const totals = useMemo(() => {
    if (!state) return { guardado: 0, alvo: 0, percent: 0 }
    const guardado = state.goals.reduce(
      (soma, g) => soma + Math.max(0, savedCents(g.id, state.movements)),
      0,
    )
    const alvo = state.goals.reduce((soma, g) => soma + g.valor_alvo_cents, 0)
    return { guardado, alvo, percent: alvo > 0 ? Math.min(100, (guardado / alvo) * 100) : 0 }
  }, [state])

  async function persistir(
    texto: string,
    acao: (atual: GoalsState) => Promise<GoalsState>,
    depois?: () => void,
  ) {
    if (!state || saving) return
    setSaving(texto)
    setNotice('')
    const startedAt = Date.now()
    try {
      const next = await acao(state)
      await waitMinimum(startedAt)
      setState(next)
      depois?.()
    } finally {
      setSaving('')
    }
  }

  const detalheGoal =
    sheet?.tipo === 'detalhe' && state
      ? state.goals.find((g) => g.id === sheet.goalId) ?? null
      : null

  return (
    <div className="goals-page">
      <header className="goals-header">
        <button
          type="button"
          className="gcal-icon-btn"
          aria-label="Abrir o menu"
          onClick={onOpenMenu}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <h1>Objetivos</h1>
      </header>

      {!state ? (
        <div className="gcal-loading" role="status" aria-label="A abrir os objetivos…">
          <Spinner label="A abrir os objetivos…" />
          <span>A abrir os objetivos…</span>
        </div>
      ) : (
        <main className="goals-main">
          {state.localOnly && (
            <p className="gcal-local-note">
              Guardado neste dispositivo — sincroniza com o servidor quando as tabelas dos
              objetivos existirem.
            </p>
          )}
          {notice && <p className="goals-notice" role="status">{notice}</p>}

          <section className="goals-summary" aria-label="Resumo dos objetivos">
            <span className="goals-summary-label">Total guardado</span>
            <strong className="goals-summary-value">{formatEur(totals.guardado)}</strong>
            <span className="goals-summary-sub">
              de {formatEur(totals.alvo)} em {state.goals.length}{' '}
              {state.goals.length === 1 ? 'objetivo' : 'objetivos'}
            </span>
            <div className="goals-progress" aria-hidden="true">
              <span style={{ width: `${totals.percent}%` }} />
            </div>
            <span className="goals-summary-percent">
              {Math.round(totals.percent)}% do total
            </span>
          </section>

          {state.goals.length === 0 ? (
            <section className="goals-empty">
              <span className="goals-empty-icon"><GoalIcon chave="alvo" size={34} /></span>
              <h2>Ainda não tens objetivos</h2>
              <p>
                Cria o primeiro — uma viagem, um carro, uma poupança — e regista os
                depósitos até chegares lá.
              </p>
              <button
                type="button"
                className="goals-primary-btn"
                onClick={() => setSheet({ tipo: 'criar' })}
              >
                Criar objetivo
              </button>
            </section>
          ) : (
            <ul className="goals-list">
              {state.goals.map((goal) => {
                const guardado = savedCents(goal.id, state.movements)
                const falta = Math.max(0, goal.valor_alvo_cents - guardado)
                const percent = goalProgress(goal, state.movements)
                const concluido = isConcluido(goal, state.movements)
                return (
                  <li key={goal.id}>
                    <button
                      type="button"
                      className={`goal-card${concluido ? ' goal-card-done' : ''}`}
                      onClick={() => setSheet({ tipo: 'detalhe', goalId: goal.id })}
                    >
                      <span
                        className="goal-icon"
                        style={{ background: `${goal.cor}33`, color: goal.cor }}
                      >
                        <GoalIcon chave={goal.icone} size={24} />
                      </span>
                      <span className="goal-card-body">
                        <span className="goal-card-top">
                          <strong>{goal.nome}</strong>
                          {concluido ? (
                            <span className="goal-badge-done">Concluído ✓</span>
                          ) : (
                            <span className="goal-percent">{Math.round(percent)}%</span>
                          )}
                        </span>
                        <span className="goal-amounts">
                          <strong>{formatEur(guardado)}</strong> de{' '}
                          {formatEur(goal.valor_alvo_cents)}
                        </span>
                        <span className="goals-progress" aria-hidden="true">
                          <span style={{ width: `${percent}%`, background: goal.cor }} />
                        </span>
                        <span className="goal-meta">
                          {concluido
                            ? 'Objetivo atingido. Parabéns!'
                            : `Faltam ${formatEur(falta)}`}
                          {goal.data_alvo && !concluido
                            ? ` · até ${formatDataAlvo(goal.data_alvo)}`
                            : ''}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </main>
      )}

      {state && (
        <button
          type="button"
          className="gcal-fab"
          aria-label="Criar objetivo"
          onClick={() => setSheet({ tipo: 'criar' })}
        >
          +
        </button>
      )}

      {sheet?.tipo === 'criar' && state && (
        <GoalEditor
          titulo="Novo objetivo"
          inicial={null}
          guardadoAtual={0}
          saving={Boolean(saving)}
          onClose={() => setSheet(null)}
          onSave={(dados) => {
            const goal: Goal = {
              id: novoId(),
              nome: dados.nome,
              valor_alvo_cents: dados.alvoCents,
              data_alvo: dados.dataAlvo,
              icone: dados.icone,
              cor: dados.cor,
              concluido: false,
              created_at: new Date().toISOString(),
            }
            const movimento =
              dados.guardadoCents > 0
                ? novoMovimento(goal.id, dados.guardadoCents, 'Valor inicial')
                : null
            void persistir(
              'A guardar o objetivo…',
              (atual) => saveGoal(user, goal, atual, movimento),
              () => {
                setSheet(null)
                setNotice(
                  dados.guardadoCents >= dados.alvoCents
                    ? 'Objetivo criado e já concluído. Parabéns!'
                    : 'Objetivo criado.',
                )
              },
            )
          }}
        />
      )}

      {sheet?.tipo === 'editar' && state && (
        <GoalEditor
          titulo="Editar objetivo"
          inicial={sheet.goal}
          guardadoAtual={savedCents(sheet.goal.id, state.movements)}
          saving={Boolean(saving)}
          onClose={() => setSheet({ tipo: 'detalhe', goalId: sheet.goal.id })}
          onSave={(dados) => {
            const atualGuardado = savedCents(sheet.goal.id, state.movements)
            const diferenca = dados.guardadoCents - atualGuardado
            const goal: Goal = {
              ...sheet.goal,
              nome: dados.nome,
              valor_alvo_cents: dados.alvoCents,
              data_alvo: dados.dataAlvo,
              icone: dados.icone,
              cor: dados.cor,
            }
            const movimento =
              diferenca !== 0 ? novoMovimento(goal.id, diferenca, 'Ajuste manual') : null
            void persistir(
              'A guardar o objetivo…',
              (atual) => saveGoal(user, goal, atual, movimento),
              () => setSheet({ tipo: 'detalhe', goalId: goal.id }),
            )
          }}
        />
      )}

      {detalheGoal && state && (
        <GoalDetail
          goal={detalheGoal}
          movements={state.movements.filter((m) => m.goal_id === detalheGoal.id)}
          saving={Boolean(saving)}
          onClose={() => setSheet(null)}
          onEdit={() => setSheet({ tipo: 'editar', goal: detalheGoal })}
          onMovement={(valorCents, nota) => {
            const antes = isConcluido(detalheGoal, state.movements)
            void persistir(
              valorCents >= 0 ? 'A registar o depósito…' : 'A registar o levantamento…',
              (atual) =>
                addMovement(user, novoMovimento(detalheGoal.id, valorCents, nota), atual),
              () => {
                const guardado = savedCents(detalheGoal.id, state.movements) + valorCents
                if (!antes && guardado >= detalheGoal.valor_alvo_cents) {
                  setNotice(`Objetivo «${detalheGoal.nome}» concluído. Parabéns!`)
                  setSheet(null)
                }
              },
            )
          }}
          onDelete={() => {
            void persistir(
              'A apagar o objetivo…',
              (atual) => deleteGoal(user, detalheGoal.id, atual),
              () => {
                setSheet(null)
                setNotice('Objetivo apagado.')
              },
            )
          }}
        />
      )}

      {saving && <WaitingOverlay text={saving} />}
    </div>
  )
}

/* ================= Editor (criar/editar) ================= */

interface EditorDados {
  nome: string
  alvoCents: number
  guardadoCents: number
  dataAlvo: string | null
  icone: string
  cor: string
}

function GoalEditor({
  titulo,
  inicial,
  guardadoAtual,
  saving,
  onClose,
  onSave,
}: {
  titulo: string
  inicial: Goal | null
  guardadoAtual: number
  saving: boolean
  onClose: () => void
  onSave: (dados: EditorDados) => void
}) {
  const [nome, setNome] = useState(inicial?.nome ?? '')
  const [alvo, setAlvo] = useState(inicial ? centsToInput(inicial.valor_alvo_cents) : '')
  const [guardado, setGuardado] = useState(centsToInput(guardadoAtual))
  const [dataAlvo, setDataAlvo] = useState(inicial?.data_alvo ?? '')
  const [icone, setIcone] = useState(inicial?.icone ?? 'alvo')
  const [cor, setCor] = useState(inicial?.cor ?? GOAL_CORES[0].valor)
  const [error, setError] = useState('')

  function submit() {
    const nomeLimpo = nome.trim()
    if (!nomeLimpo) return setError('Dá um nome ao objetivo.')
    const alvoCents = parseEur(alvo)
    if (alvoCents === null || alvoCents <= 0)
      return setError('Indica um valor alvo maior que zero, por exemplo 500 ou 1 250,50.')
    const guardadoCents = guardado.trim() === '' ? 0 : parseEur(guardado)
    if (guardadoCents === null || guardadoCents < 0)
      return setError('O valor guardado não pode ser negativo.')
    if (dataAlvo && Number.isNaN(new Date(`${dataAlvo}T00:00:00`).getTime()))
      return setError('A data alvo não é válida.')
    setError('')
    onSave({
      nome: nomeLimpo,
      alvoCents,
      guardadoCents,
      dataAlvo: dataAlvo || null,
      icone,
      cor,
    })
  }

  return (
    <div className="gcal-sheet-root" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="gcal-sheet">
        <div className="gcal-sheet-head">
          <button type="button" className="gcal-sheet-close" aria-label="Fechar" disabled={saving} onClick={onClose}>
            ✕
          </button>
          <span className="gcal-sheet-grip" aria-hidden="true" />
          <button type="button" className="gcal-sheet-save" disabled={saving} onClick={submit}>
            {saving ? 'A guardar…' : 'Guardar'}
          </button>
        </div>

        <h2 className="goals-sheet-title">{titulo}</h2>
        {error && <p className="gcal-sheet-error" role="alert">{error}</p>}

        <label className="goals-field">
          <span>Nome</span>
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Viagem, carro, poupança…"
            maxLength={80}
            disabled={saving}
          />
        </label>

        <label className="goals-field">
          <span>Valor alvo (€)</span>
          <input
            value={alvo}
            onChange={(e) => setAlvo(e.target.value)}
            placeholder="Ex.: 1 000"
            inputMode="decimal"
            disabled={saving}
          />
        </label>

        <label className="goals-field">
          <span>{inicial ? 'Valor guardado atual (€)' : 'Já guardado (€, opcional)'}</span>
          <input
            value={guardado}
            onChange={(e) => setGuardado(e.target.value)}
            placeholder="0"
            inputMode="decimal"
            disabled={saving}
          />
        </label>

        <label className="goals-field">
          <span>Data alvo (opcional)</span>
          <input
            type="date"
            value={dataAlvo}
            onChange={(e) => setDataAlvo(e.target.value)}
            disabled={saving}
          />
        </label>

        <div className="goals-field">
          <span>Ícone</span>
          <div className="goals-choices" role="radiogroup" aria-label="Ícone do objetivo">
            {GOAL_ICONS.map((item) => (
              <button
                key={item.chave}
                type="button"
                role="radio"
                aria-checked={icone === item.chave}
                aria-label={item.nome}
                className={`goals-icon-choice${icone === item.chave ? ' goals-choice-active' : ''}`}
                style={icone === item.chave ? { color: cor, borderColor: cor } : undefined}
                disabled={saving}
                onClick={() => setIcone(item.chave)}
              >
                <GoalIcon chave={item.chave} size={23} />
              </button>
            ))}
          </div>
        </div>

        <div className="goals-field">
          <span>Cor</span>
          <div className="gcal-colors" role="radiogroup" aria-label="Cor do objetivo">
            {GOAL_CORES.map((item) => (
              <button
                key={item.valor}
                type="button"
                role="radio"
                aria-checked={cor === item.valor}
                aria-label={item.nome}
                className={cor === item.valor ? 'gcal-color-active' : ''}
                style={{ background: item.valor }}
                disabled={saving}
                onClick={() => setCor(item.valor)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ================= Detalhe + movimentos ================= */

function GoalDetail({
  goal,
  movements,
  saving,
  onClose,
  onEdit,
  onMovement,
  onDelete,
}: {
  goal: Goal
  movements: GoalsState['movements']
  saving: boolean
  onClose: () => void
  onEdit: () => void
  onMovement: (valorCents: number, nota: string) => void
  onDelete: () => void
}) {
  const [tipo, setTipo] = useState<'deposito' | 'levantamento'>('deposito')
  const [valor, setValor] = useState('')
  const [nota, setNota] = useState('')
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const guardado = savedCents(goal.id, movements)
  const falta = Math.max(0, goal.valor_alvo_cents - guardado)
  const percent = goalProgress(goal, movements)
  const concluido = isConcluido(goal, movements)
  const historico = [...movements].sort((a, b) => b.created_at.localeCompare(a.created_at))

  function submitMovement() {
    const cents = parseEur(valor)
    if (cents === null || cents <= 0)
      return setError('Indica um valor maior que zero, por exemplo 50 ou 25,50.')
    if (tipo === 'levantamento' && cents > guardado)
      return setError(`Só tens ${formatEur(guardado)} guardados neste objetivo.`)
    setError('')
    onMovement(tipo === 'deposito' ? cents : -cents, nota)
    setValor('')
    setNota('')
  }

  return (
    <div className="gcal-sheet-root" role="dialog" aria-modal="true" aria-label={goal.nome}>
      <div className="gcal-sheet">
        <div className="gcal-sheet-head">
          <button type="button" className="gcal-sheet-close" aria-label="Fechar" disabled={saving} onClick={onClose}>
            ✕
          </button>
          <span className="gcal-sheet-grip" aria-hidden="true" />
          <button type="button" className="goals-edit-btn" disabled={saving} onClick={onEdit}>
            Editar
          </button>
        </div>

        <div className="goal-detail-head">
          <span className="goal-icon goal-icon-large" style={{ background: `${goal.cor}33`, color: goal.cor }}>
            <GoalIcon chave={goal.icone} size={30} />
          </span>
          <div>
            <h2>{goal.nome}</h2>
            <p>
              {concluido ? 'Concluído ✓ · ' : ''}
              {Math.round(percent)}%
              {goal.data_alvo ? ` · até ${formatDataAlvo(goal.data_alvo)}` : ''}
            </p>
          </div>
        </div>

        <p className="goal-detail-amounts">
          <strong>{formatEur(guardado)}</strong> de {formatEur(goal.valor_alvo_cents)}
        </p>
        <div className="goals-progress goals-progress-large" aria-hidden="true">
          <span style={{ width: `${percent}%`, background: goal.cor }} />
        </div>
        <p className="goal-meta">
          {concluido ? 'Objetivo atingido. Parabéns!' : `Faltam ${formatEur(falta)}`}
        </p>

        <div className="gcal-sheet-tabs" role="tablist" aria-label="Tipo de movimento">
          <button
            type="button"
            role="tab"
            aria-selected={tipo === 'deposito'}
            className={tipo === 'deposito' ? 'gcal-tab-active' : ''}
            disabled={saving}
            onClick={() => setTipo('deposito')}
          >
            Depositar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tipo === 'levantamento'}
            className={tipo === 'levantamento' ? 'gcal-tab-active' : ''}
            disabled={saving}
            onClick={() => setTipo('levantamento')}
          >
            Levantar
          </button>
        </div>

        {error && <p className="gcal-sheet-error" role="alert">{error}</p>}

        <label className="goals-field">
          <span>{tipo === 'deposito' ? 'Valor do depósito (€)' : 'Valor do levantamento (€)'}</span>
          <input
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder="Ex.: 50"
            inputMode="decimal"
            disabled={saving}
          />
        </label>
        <label className="goals-field">
          <span>Nota (opcional)</span>
          <input
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Ex.: salário, venda, extra…"
            maxLength={120}
            disabled={saving}
          />
        </label>
        <button
          type="button"
          className="goals-primary-btn goals-movement-btn"
          disabled={saving}
          onClick={submitMovement}
        >
          {saving ? 'A registar…' : tipo === 'deposito' ? 'Registar depósito' : 'Registar levantamento'}
        </button>

        <h3 className="goals-history-title">Histórico</h3>
        {historico.length === 0 ? (
          <p className="goal-meta">Ainda sem movimentos. Regista o primeiro depósito acima.</p>
        ) : (
          <ul className="goals-history">
            {historico.map((m) => (
              <li key={m.id}>
                <span className="goals-history-text">
                  <strong>{m.nota || (m.valor_cents >= 0 ? 'Depósito' : 'Levantamento')}</strong>
                  <small>{formatDataMovimento(m.created_at)}</small>
                </span>
                <strong className={m.valor_cents >= 0 ? 'goals-history-in' : 'goals-history-out'}>
                  {m.valor_cents >= 0 ? '+' : '−'}{formatEur(Math.abs(m.valor_cents))}
                </strong>
              </li>
            ))}
          </ul>
        )}

        {confirmDelete ? (
          <div className="gcal-sheet-delete-confirm">
            <span>Apagar mesmo este objetivo?</span>
            <button type="button" disabled={saving} onClick={() => setConfirmDelete(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="gcal-sheet-delete-yes"
              disabled={saving}
              onClick={onDelete}
            >
              Apagar
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="gcal-sheet-delete"
            disabled={saving}
            onClick={() => setConfirmDelete(true)}
          >
            Apagar objetivo
          </button>
        )}
      </div>
    </div>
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
