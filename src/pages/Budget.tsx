import { useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { BrandMark, Spinner, waitMinimum } from '../components/Loading'
import {
  ano2027,
  cartaoRefeicaoCents,
  despesasCents,
  despesasFixasCents,
  despesasVariaveisCents,
  faltaObjetivoCents,
  fetchBudget,
  ginasioMensalCents,
  novaLinha,
  percentagemObjetivo,
  rendimentosCents,
  saveBudget,
  sobraMesCents,
  type BudgetGoal,
  type BudgetLine,
  type BudgetSheet,
  type BudgetState,
} from '../lib/budget'
import { centsToInput, formatEur, parseEur } from '../lib/goals'

interface Props {
  user: User
  onOpenMenu: () => void
}

/**
 * Aba «Folha de gestão» (pedida por Fernandes em 2026-12-26, a partir
 * do reel da folha de orçamento): escreve-se um mês normal e os 12
 * meses de 2027 preenchem-se automaticamente. Rendimentos, despesas
 * fixas/variáveis, sobra mensal e acumulado, objetivos e cenários
 * ainda não decididos (não somados como despesa real).
 * Sincronização como Contas/Objetivos: servidor é a fonte oficial,
 * gravação confirmada, sem ressuscitar apagados; enquanto a tabela
 * não existir no Supabase, guarda só no dispositivo e diz a verdade.
 */
export default function BudgetPage({ user, onOpenMenu }: Props) {
  const [state, setState] = useState<BudgetState | null>(null)
  const [draft, setDraft] = useState<BudgetSheet | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    const startedAt = Date.now()
    fetchBudget(user)
      .then(async (loaded) => {
        await waitMinimum(startedAt)
        if (active) {
          setState(loaded)
          setDraft(loaded.sheet)
          if (loaded.conflito) setNotice(loaded.conflito)
        }
      })
      .catch(async () => {
        await waitMinimum(startedAt)
        if (active) setNotice('Não foi possível abrir a folha. Tenta outra vez.')
      })
    return () => {
      active = false
    }
  }, [user])

  const dirty = useMemo(
    () => Boolean(state && draft && JSON.stringify(draft) !== JSON.stringify(state.sheet)),
    [state, draft],
  )

  // Sincronização multi-dispositivo sem botão: de 30 em 30 segundos e
  // ao voltar à página, como nas outras abas. Nunca sobrescreve
  // alterações por guardar neste dispositivo.
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const savingRef = useRef(saving)
  savingRef.current = saving
  const stateRef = useRef(state)
  stateRef.current = state
  useEffect(() => {
    let active = true
    let inFlight = false
    const sincronizar = () => {
      if (!active || inFlight || savingRef.current || dirtyRef.current) return
      if (document.visibilityState !== 'visible') return
      inFlight = true
      fetchBudget(user)
        .then((loaded) => {
          if (!active || savingRef.current || dirtyRef.current) return
          const atual = stateRef.current
          const mudou =
            !atual ||
            atual.serverUpdatedAt !== loaded.serverUpdatedAt ||
            atual.localOnly !== loaded.localOnly ||
            JSON.stringify(atual.sheet) !== JSON.stringify(loaded.sheet)
          if (mudou) {
            setState(loaded)
            setDraft(loaded.sheet)
          }
          if (loaded.conflito) setNotice(loaded.conflito)
        })
        .catch(() => {
          /* mantém o que está; tenta no próximo ciclo */
        })
        .finally(() => {
          inFlight = false
        })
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

  async function guardar() {
    if (!state || !draft || saving) return
    setSaving(true)
    setNotice('')
    const startedAt = Date.now()
    try {
      const next = await saveBudget(user, draft, state)
      await waitMinimum(startedAt)
      setState(next)
      setDraft(next.sheet)
      if (next.conflito) setNotice(next.conflito)
      else if (next.localOnly)
        setNotice(
          next.schemaPending
            ? 'Guardado neste dispositivo. Falta ativar a folha no servidor para sincronizar entre telefones.'
            : 'Guardado neste dispositivo, a aguardar confirmação do servidor. Sincroniza sozinho quando a ligação voltar.',
        )
      else setNotice('Folha guardada.')
    } finally {
      setSaving(false)
    }
  }

  const sheet = draft
  const meses = useMemo(() => (sheet ? ano2027(sheet) : []), [sheet])
  const sobra = sheet ? sobraMesCents(sheet) : 0

  function atualizar(parcial: Partial<BudgetSheet>) {
    setDraft((atual) => (atual ? { ...atual, ...parcial } : atual))
  }

  return (
    <div className="budget-page">
      <header className="accounts-header budget-header">
        <button type="button" className="gcal-icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <h1>Folha de gestão</h1>
        <span className="accounts-header-brand" aria-hidden="true">
          <BrandMark size={30} />
        </span>
      </header>

      {!state || !sheet ? (
        <div className="gcal-loading" role="status" aria-label="A abrir a folha de gestão…">
          <Spinner label="A abrir a folha de gestão…" />
          <span>A abrir a folha de gestão…</span>
        </div>
      ) : (
        <main className="accounts-main budget-main">
          {state.localOnly && (
            <p className="gcal-local-note">
              {state.schemaPending
                ? 'Guardado neste dispositivo — falta ativar a folha no servidor para sincronizar entre telefones.'
                : 'Guardado neste dispositivo — sincroniza com o servidor quando a ligação voltar.'}
            </p>
          )}
          {notice && (
            <p className="goals-notice" role="status">
              {notice}
            </p>
          )}

          <section className="budget-hero" aria-label="Sobra do mês normal">
            <span className="budget-hero-label">Sobra do mês normal</span>
            <strong className={`budget-hero-value${sobra < 0 ? ' budget-negativo' : ''}`}>
              {formatEur(sobra)}
            </strong>
            <span className="budget-hero-sub">
              {formatEur(rendimentosCents(sheet))} entram · {formatEur(despesasCents(sheet))} saem
            </span>
          </section>

          <p className="budget-intro">
            Escreve um mês normal. Os 12 meses de 2027, mais abaixo, preenchem-se sozinhos a
            partir dele.
          </p>

          <section className="budget-card" aria-label="Rendimentos do mês normal">
            <h2>Rendimentos</h2>
            <MoneyField
              label="Salário líquido (Lidl)"
              cents={sheet.salario_cents}
              onChange={(cents) => atualizar({ salario_cents: cents })}
            />
            <div className="budget-row">
              <span className="budget-row-label">
                Cartão de refeição
                <small>
                  {sheet.dias_cartao} dias × {formatEur(sheet.cartao_dia_cents)} ={' '}
                  {formatEur(cartaoRefeicaoCents(sheet))}
                </small>
              </span>
              <label className="budget-days">
                <span>Dias trabalhados</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={31}
                  value={sheet.dias_cartao || ''}
                  placeholder="0"
                  aria-label="Dias trabalhados no mês"
                  onChange={(e) => {
                    const dias = Math.max(0, Math.min(31, Math.round(Number(e.target.value)) || 0))
                    atualizar({ dias_cartao: dias })
                  }}
                />
              </label>
            </div>
            <MoneyField
              label="Cartão por dia trabalhado"
              cents={sheet.cartao_dia_cents}
              onChange={(cents) => atualizar({ cartao_dia_cents: cents })}
            />
            <LineList
              linhas={sheet.outros_rendimentos}
              onChange={(outros_rendimentos) => atualizar({ outros_rendimentos })}
              adicionarLabel="+ Outro rendimento"
            />
            <TotalRow label="Total de rendimentos" cents={rendimentosCents(sheet)} />
          </section>

          <section className="budget-card" aria-label="Despesas fixas do mês normal">
            <h2>Despesas fixas</h2>
            <MoneyField
              label="Renda do quarto (Caneças)"
              cents={sheet.renda_cents}
              onChange={(cents) => atualizar({ renda_cents: cents })}
            />
            <MoneyField
              label="Ginásio Element (quinzenal)"
              hint={`≈ ${formatEur(ginasioMensalCents(sheet))} por mês`}
              cents={sheet.ginasio_quinzenal_cents}
              onChange={(cents) => atualizar({ ginasio_quinzenal_cents: cents })}
            />
            <LineList
              linhas={sheet.outras_fixas}
              onChange={(outras_fixas) => atualizar({ outras_fixas })}
              adicionarLabel="+ Outra despesa fixa"
            />
            <TotalRow label="Total de despesas fixas" cents={despesasFixasCents(sheet)} />
          </section>

          <section className="budget-card" aria-label="Despesas variáveis do mês normal">
            <h2>Despesas variáveis</h2>
            <LineList
              linhas={sheet.variaveis}
              onChange={(variaveis) => atualizar({ variaveis })}
              adicionarLabel="+ Outra despesa"
            />
            <TotalRow label="Total de despesas variáveis" cents={despesasVariaveisCents(sheet)} />
          </section>

          <button
            type="button"
            className="budget-save-btn"
            disabled={!dirty || saving}
            onClick={() => void guardar()}
          >
            {saving ? 'A guardar…' : dirty ? 'Guardar folha' : 'Folha guardada'}
          </button>

          <section className="budget-card" aria-label="Os 12 meses de 2027">
            <h2>2027, mês a mês</h2>
            <div className="budget-table" role="table" aria-label="Orçamento de 2027">
              <div className="budget-table-head" role="row">
                <span role="columnheader">Mês</span>
                <span role="columnheader">Sobra</span>
                <span role="columnheader">Acumulado</span>
              </div>
              {meses.map((mes) => (
                <div key={mes.nome} className="budget-table-row" role="row">
                  <span role="cell">{mes.nome}</span>
                  <span role="cell" className={mes.sobra_cents < 0 ? 'budget-negativo' : ''}>
                    {formatEur(mes.sobra_cents)}
                  </span>
                  <span role="cell" className={mes.acumulado_cents < 0 ? 'budget-negativo' : ''}>
                    {formatEur(mes.acumulado_cents)}
                  </span>
                </div>
              ))}
              <div className="budget-table-row budget-table-total" role="row">
                <span role="cell">Total 2027</span>
                <span role="cell">{formatEur(sobra * 12)}</span>
                <span role="cell">{formatEur(meses[11]?.acumulado_cents ?? 0)}</span>
              </div>
            </div>
            <p className="budget-hint">
              Cada mês repete o mês normal: {formatEur(rendimentosCents(sheet))} de rendimentos e{' '}
              {formatEur(despesasCents(sheet))} de despesas.
            </p>
          </section>

          <section className="budget-card" aria-label="Objetivos da folha">
            <h2>Objetivos</h2>
            {sheet.objetivos.map((goal) => (
              <GoalBlock
                key={goal.id}
                goal={goal}
                onChange={(novo) =>
                  atualizar({
                    objetivos: sheet.objetivos.map((g) => (g.id === goal.id ? novo : g)),
                  })
                }
              />
            ))}
          </section>

          <section className="budget-card budget-scenarios" aria-label="Cenários ainda não decididos">
            <h2>Ainda não decidido</h2>
            <p className="budget-hint">
              Estes valores não entram nas contas acima. São só para veres o impacto, se
              avançares.
            </p>
            <div className="budget-scenario">
              <span>
                Crédito do carro em Angola
                <small>≈ 319 €/mês durante 24 meses, ainda não pedido</small>
              </span>
              <strong>
                Sobra passaria a {formatEur(sobra - 31900)}/mês
              </strong>
            </div>
            <div className="budget-scenario">
              <span>
                Renault 1.5 dCi em Portugal
                <small>Até 3.500 €, compra futura</small>
              </span>
              <strong>
                {sobra > 0
                  ? `≈ ${Math.ceil(350000 / sobra)} meses de sobra`
                  : 'Sem sobra no mês normal'}
              </strong>
            </div>
          </section>

          <button
            type="button"
            className="budget-save-btn"
            disabled={!dirty || saving}
            onClick={() => void guardar()}
          >
            {saving ? 'A guardar…' : dirty ? 'Guardar folha' : 'Folha guardada'}
          </button>
        </main>
      )}
    </div>
  )
}

function MoneyField({
  label,
  hint,
  cents,
  onChange,
}: {
  label: string
  hint?: string
  cents: number
  onChange: (cents: number) => void
}) {
  const [texto, setTexto] = useState<string | null>(null)
  return (
    <label className="budget-row">
      <span className="budget-row-label">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <span className="budget-money">
        <input
          type="text"
          inputMode="decimal"
          value={texto ?? (cents === 0 ? '' : centsToInput(cents))}
          placeholder="0,00"
          aria-label={`${label}, em euros`}
          onChange={(e) => {
            setTexto(e.target.value)
            const parsed = parseEur(e.target.value)
            onChange(parsed ?? 0)
          }}
          onBlur={() => setTexto(null)}
        />
        <span aria-hidden="true">€</span>
      </span>
    </label>
  )
}

function LineList({
  linhas,
  onChange,
  adicionarLabel,
}: {
  linhas: BudgetLine[]
  onChange: (linhas: BudgetLine[]) => void
  adicionarLabel: string
}) {
  return (
    <>
      {linhas.map((linha) => (
        <div key={linha.id} className="budget-line">
          <input
            type="text"
            className="budget-line-name"
            value={linha.nome}
            placeholder="Nome"
            aria-label="Nome da linha"
            onChange={(e) =>
              onChange(linhas.map((l) => (l.id === linha.id ? { ...l, nome: e.target.value } : l)))
            }
          />
          <MoneyInput
            cents={linha.valor_cents}
            label={linha.nome || 'Valor da linha'}
            onChange={(cents) =>
              onChange(
                linhas.map((l) => (l.id === linha.id ? { ...l, valor_cents: cents } : l)),
              )
            }
          />
          <button
            type="button"
            className="budget-remove"
            aria-label={`Remover ${linha.nome || 'linha'}`}
            onClick={() => onChange(linhas.filter((l) => l.id !== linha.id))}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className="budget-add"
        onClick={() => onChange([...linhas, novaLinha()])}
      >
        {adicionarLabel}
      </button>
    </>
  )
}

function MoneyInput({
  cents,
  label,
  onChange,
}: {
  cents: number
  label: string
  onChange: (cents: number) => void
}) {
  const [texto, setTexto] = useState<string | null>(null)
  return (
    <span className="budget-money">
      <input
        type="text"
        inputMode="decimal"
        value={texto ?? (cents === 0 ? '' : centsToInput(cents))}
        placeholder="0,00"
        aria-label={`${label}, em euros`}
        onChange={(e) => {
          setTexto(e.target.value)
          const parsed = parseEur(e.target.value)
          onChange(parsed ?? 0)
        }}
        onBlur={() => setTexto(null)}
      />
      <span aria-hidden="true">€</span>
    </span>
  )
}

function TotalRow({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="budget-total">
      <span>{label}</span>
      <strong>{formatEur(cents)}</strong>
    </div>
  )
}

function GoalBlock({
  goal,
  onChange,
}: {
  goal: BudgetGoal
  onChange: (goal: BudgetGoal) => void
}) {
  const percentagem = percentagemObjetivo(goal)
  const falta = faltaObjetivoCents(goal)
  return (
    <div className="budget-goal">
      <div className="budget-goal-head">
        <span>
          <strong>{goal.nome}</strong>
          {goal.nota && <small>{goal.nota}</small>}
        </span>
        <span className="budget-goal-percent">{percentagem}%</span>
      </div>
      <div
        className="budget-goal-bar"
        role="progressbar"
        aria-valuenow={percentagem}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Progresso de ${goal.nome}`}
      >
        <span style={{ width: `${percentagem}%` }} />
      </div>
      <p className="budget-goal-meta">
        {formatEur(goal.guardado_cents)} de {formatEur(goal.total_cents)}
        {falta > 0 ? ` · faltam ${formatEur(falta)}` : ' · completo'}
      </p>
      <MoneyField
        label="Já guardado"
        cents={goal.guardado_cents}
        onChange={(cents) => onChange({ ...goal, guardado_cents: cents })}
      />
      <MoneyField
        label="Total pretendido"
        cents={goal.total_cents}
        onChange={(cents) => onChange({ ...goal, total_cents: cents })}
      />
    </div>
  )
}
