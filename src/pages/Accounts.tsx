import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { BrandMark, Spinner, WaitingOverlay, waitMinimum } from '../components/Loading'
import {
  ACCOUNT_CORES,
  ACCOUNT_ICONS,
  ACCOUNT_TIPOS,
  ajusteParaSaldoCents,
  deleteAccount,
  extratoRecente,
  fetchAccounts,
  nomeTipoConta,
  novaConta,
  novoMovimentoConta,
  saldoContaCents,
  saldoTotalCents,
  saveAccount,
  type Account,
  type AccountTipo,
  type AccountsState,
} from '../lib/accounts'
import { centsToInput, formatEur, parseEur } from '../lib/goals'

interface Props {
  user: User
  onOpenMenu: () => void
  onOpenHome: () => void
  onOpenCalendar: () => void
  onOpenGoals: () => void
}

function formatDataHora(iso: string): string {
  return new Intl.DateTimeFormat('pt-PT', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso))
}

function inputSaldo(cents: number): string {
  return cents === 0 ? '0,00' : centsToInput(cents)
}

/**
 * Aba Contas (modelo 1 aprovado por Fernandes no Figma, 2026-12-18):
 * cartão verde-garrafa de saldo total, contas em cartões-folha com
 * sombra dura, botão lacre «+ Nova conta», extrato recente dos
 * movimentos reais (saldo inicial e ajustes) e pílula de navegação.
 * Sincronização como Calendário/Objetivos: servidor é a fonte
 * oficial, escrita confirmada, sem ressuscitar apagados.
 */
export default function AccountsPage({
  user,
  onOpenMenu,
  onOpenHome,
  onOpenCalendar,
  onOpenGoals,
}: Props) {
  const [state, setState] = useState<AccountsState | null>(null)
  const [editor, setEditor] = useState<{ account: Account | null } | null>(null)
  const [saving, setSaving] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    const startedAt = Date.now()
    fetchAccounts(user)
      .then(async (loaded) => {
        await waitMinimum(startedAt)
        if (active) {
          setState(loaded)
          if (loaded.conflito) setNotice(loaded.conflito)
        }
      })
      .catch(async () => {
        await waitMinimum(startedAt)
        if (active)
          setState({ accounts: [], movements: [], localOnly: true, schemaPending: false })
      })
    return () => {
      active = false
    }
  }, [user])

  // Sincronização multi-dispositivo sem botão: de 30 em 30 segundos e
  // ao voltar à página/recuperar internet, como nas outras abas.
  const savingRef = useRef('')
  savingRef.current = saving
  const editorRef = useRef(editor)
  editorRef.current = editor
  const stateRef = useRef(state)
  stateRef.current = state
  useEffect(() => {
    let active = true
    let inFlight = false
    const assinatura = (s: AccountsState) =>
      [
        s.accounts.map((a) => `${a.id}:${a.updated_at}`).join(','),
        s.movements.map((m) => `${m.id}:${m.updated_at}:${m.valor_cents}`).join(','),
        String(s.localOnly),
        String(s.schemaPending),
        s.conflito ?? '',
      ].join('|')
    const sincronizar = () => {
      if (!active || inFlight || savingRef.current || editorRef.current) return
      if (document.visibilityState !== 'visible') return
      inFlight = true
      fetchAccounts(user)
        .then((loaded) => {
          if (!active || savingRef.current || editorRef.current) return
          const atual = stateRef.current
          if (!atual || assinatura(atual) !== assinatura(loaded)) setState(loaded)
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

  async function persistir(
    texto: string,
    acao: (atual: AccountsState) => Promise<AccountsState>,
    depois?: (next: AccountsState) => void,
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
      if (next.conflito) setNotice(next.conflito)
      else if (next.localOnly)
        setNotice(
          'Guardado neste dispositivo, a aguardar confirmação do servidor. Sincroniza sozinho quando a ligação voltar.',
        )
    } finally {
      setSaving('')
    }
  }

  const extrato = useMemo(() => (state ? extratoRecente(state) : []), [state])

  return (
    <div className="accounts-page">
      <header className="accounts-header">
        <button type="button" className="gcal-icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <h1>Contas</h1>
        <span className="accounts-header-brand" aria-hidden="true">
          <BrandMark size={30} />
        </span>
      </header>

      {!state ? (
        <div className="gcal-loading" role="status" aria-label="A abrir as contas…">
          <Spinner label="A abrir as contas…" />
          <span>A abrir as contas…</span>
        </div>
      ) : (
        <main className="accounts-main">
          {state.localOnly && (
            <p className="gcal-local-note">
              Guardado neste dispositivo — sincroniza com o servidor quando a ligação voltar.
            </p>
          )}
          {notice && (
            <p className="goals-notice" role="status">
              {notice}
            </p>
          )}

          <section className="accounts-total" aria-label="Saldo total">
            <span className="accounts-total-label">Saldo total</span>
            <strong className="accounts-total-value">{formatEur(saldoTotalCents(state))}</strong>
            <span className="accounts-total-sub">
              {state.accounts.length === 0
                ? 'Ainda sem contas'
                : state.accounts.length === 1
                  ? '1 conta'
                  : `${state.accounts.length} contas`}
            </span>
          </section>

          {state.accounts.length === 0 ? (
            <section className="accounts-empty">
              <span className="accounts-empty-icon" aria-hidden="true">
                <AccountIcon chave="carteira" size={27} />
              </span>
              <h2>Ainda não tens contas</h2>
              <p>
                Cria a primeira — conta à ordem, poupança ou dinheiro vivo — com o saldo que
                tens agora.
              </p>
            </section>
          ) : (
            <ul className="accounts-list">
              {state.accounts.map((conta) => {
                const saldo = saldoContaCents(conta.id, state.movements)
                return (
                  <li key={conta.id}>
                    <button
                      type="button"
                      className="account-card"
                      onClick={() => setEditor({ account: conta })}
                      aria-label={`Editar conta ${conta.nome}`}
                    >
                      <span
                        className="account-icon"
                        style={{ background: `${conta.cor}26`, color: conta.cor }}
                        aria-hidden="true"
                      >
                        <AccountIcon chave={conta.icone} size={22} />
                      </span>
                      <span className="account-card-body">
                        <strong>{conta.nome}</strong>
                        <small>{nomeTipoConta(conta.tipo)}</small>
                      </span>
                      <span className={`account-balance${saldo < 0 ? ' account-balance-neg' : ''}`}>
                        {formatEur(saldo)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          <button
            type="button"
            className="accounts-new-btn"
            onClick={() => setEditor({ account: null })}
          >
            + Nova conta
          </button>

          <section className="accounts-statement" aria-label="Extrato recente">
            <h2>Extrato recente</h2>
            {extrato.length === 0 ? (
              <p className="accounts-statement-empty">
                Ainda sem movimentos. O saldo inicial e os ajustes das tuas contas aparecem aqui.
              </p>
            ) : (
              <ul className="accounts-statement-list">
                {extrato.map(({ movimento, contaNome }) => (
                  <li key={movimento.id}>
                    <span className="accounts-statement-text">
                      <strong>{movimento.descricao}</strong>
                      <small>
                        {contaNome} · {formatDataHora(movimento.created_at)}
                      </small>
                    </span>
                    <span
                      className={
                        movimento.valor_cents >= 0
                          ? 'accounts-statement-in'
                          : 'accounts-statement-out'
                      }
                    >
                      {movimento.valor_cents >= 0 ? '+' : '−'}
                      {formatEur(Math.abs(movimento.valor_cents))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </main>
      )}

      <nav className="home-pillnav" aria-label="Navegação principal">
        <button type="button" className="home-pillnav-item" aria-label="Início" onClick={onOpenHome}>
          <PillIcon>
            <path d="m3 10.5 9-7.5 9 7.5" />
            <path d="M5 9.5V21h14V9.5" />
            <path d="M9.5 21v-6h5v6" />
          </PillIcon>
        </button>
        <button
          type="button"
          className="home-pillnav-item"
          aria-label="Calendário"
          onClick={onOpenCalendar}
        >
          <PillIcon>
            <rect x="3" y="5" width="18" height="16" rx="2.5" />
            <path d="M3 10h18" />
            <path d="M8 3v4M16 3v4" />
          </PillIcon>
        </button>
        <button
          type="button"
          className="home-pillnav-item"
          aria-label="Objetivos"
          onClick={onOpenGoals}
        >
          <PillIcon>
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="5" />
            <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
          </PillIcon>
        </button>
        <button
          type="button"
          className="home-pillnav-item home-pillnav-active"
          aria-label="Contas"
          aria-current="page"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <PillIcon>
            <path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" />
            <path d="M3 7v11a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Z" />
            <circle cx="16.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
          </PillIcon>
        </button>
      </nav>

      {editor && state && (
        <AccountEditor
          inicial={editor.account}
          saldoAtualCents={
            editor.account ? saldoContaCents(editor.account.id, state.movements) : 0
          }
          saving={Boolean(saving)}
          onClose={() => setEditor(null)}
          onSave={(dados) => {
            if (editor.account) {
              const atual = saldoContaCents(editor.account.id, state.movements)
              const diferenca = ajusteParaSaldoCents(atual, dados.saldoCents)
              const conta: Account = { ...editor.account, ...dados.conta }
              const movimento =
                diferenca !== 0
                  ? novoMovimentoConta(conta.id, diferenca, 'ajuste')
                  : null
              void persistir(
                'A guardar a conta…',
                (estadoAtual) => saveAccount(user, conta, estadoAtual, movimento),
                () => {
                  setEditor(null)
                  setNotice('Conta guardada.')
                },
              )
            } else {
              const conta = novaConta({
                ...dados.conta,
                saldo_inicial_cents: dados.saldoCents,
              })
              const movimento = novoMovimentoConta(conta.id, dados.saldoCents, 'saldo_inicial')
              void persistir(
                'A criar a conta…',
                (estadoAtual) => saveAccount(user, conta, estadoAtual, movimento),
                () => {
                  setEditor(null)
                  setNotice('Conta criada.')
                },
              )
            }
          }}
          onDelete={
            editor.account
              ? () =>
                  void persistir(
                    'A apagar a conta…',
                    (estadoAtual) => deleteAccount(user, editor.account!.id, estadoAtual),
                    () => {
                      setEditor(null)
                      setNotice('Conta apagada.')
                    },
                  )
              : undefined
          }
        />
      )}

      {saving && <WaitingOverlay text={saving} />}
    </div>
  )
}

function PillIcon({ children }: { children: ReactNode }) {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      focusable="false">
      {children}
    </svg>
  )
}

function AccountIcon({ chave, size = 22 }: { chave: string; size?: number }) {
  const comum = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: false,
  }
  if (chave === 'cofre') {
    return (
      <svg {...comum}>
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <circle cx="12" cy="12" r="3.6" />
        <path d="M12 8.4v1.6M12 14v1.6M8.4 12H10M14 12h1.6" />
      </svg>
    )
  }
  if (chave === 'notas') {
    return (
      <svg {...comum}>
        <rect x="2.5" y="6" width="19" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.8" />
        <path d="M6 9.5h.01M18 14.5h.01" />
      </svg>
    )
  }
  if (chave === 'carteira') {
    return (
      <svg {...comum}>
        <path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" />
        <path d="M3 7v11a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Z" />
        <circle cx="16.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    )
  }
  // banco (omissão)
  return (
    <svg {...comum}>
      <path d="m3 9 9-5.5L21 9" />
      <path d="M4.5 9.5v8M9.5 9.5v8M14.5 9.5v8M19.5 9.5v8" />
      <path d="M3 20.5h18" />
    </svg>
  )
}

/* ================= Editor (criar/editar/apagar) ================= */

interface EditorDados {
  conta: Pick<Account, 'nome' | 'tipo' | 'cor' | 'icone'>
  saldoCents: number
}

function AccountEditor({
  inicial,
  saldoAtualCents,
  saving,
  onClose,
  onSave,
  onDelete,
}: {
  inicial: Account | null
  saldoAtualCents: number
  saving: boolean
  onClose: () => void
  onSave: (dados: EditorDados) => void
  onDelete?: () => void
}) {
  const [nome, setNome] = useState(inicial?.nome ?? '')
  const [tipo, setTipo] = useState<AccountTipo>(inicial?.tipo ?? 'ordem')
  const [saldo, setSaldo] = useState(inicial ? inputSaldo(saldoAtualCents) : '')
  const [cor, setCor] = useState(inicial?.cor ?? ACCOUNT_CORES[0].valor)
  const [icone, setIcone] = useState(inicial?.icone ?? 'banco')
  const [error, setError] = useState('')
  const [confirmarApagar, setConfirmarApagar] = useState(false)

  function submit() {
    if (!nome.trim()) return setError('Dá um nome à conta, por exemplo «Conta à ordem».')
    const saldoCents = saldo.trim() === '' ? 0 : parseEur(saldo)
    if (saldoCents === null)
      return setError('Saldo inválido. Usa por exemplo 250 ou 1 234,56 (negativo também serve).')
    setError('')
    onSave({
      conta: { nome: nome.trim(), tipo, cor, icone },
      saldoCents,
    })
  }

  return (
    <div
      className="gcal-sheet-root"
      role="dialog"
      aria-modal="true"
      aria-label={inicial ? 'Editar conta' : 'Nova conta'}
    >
      <div className="gcal-sheet">
        <div className="gcal-sheet-head">
          <button
            type="button"
            className="gcal-sheet-close"
            aria-label="Fechar"
            disabled={saving}
            onClick={onClose}
          >
            ✕
          </button>
          <span className="gcal-sheet-grip" aria-hidden="true" />
          <span className="accounts-sheet-brand" aria-hidden="true">
            <BrandMark size={26} />
          </span>
        </div>
        <h2 className="goals-sheet-title">{inicial ? 'Editar conta' : 'Nova conta'}</h2>
        {error && (
          <p className="gcal-sheet-error" role="alert">
            {error}
          </p>
        )}

        <label className="goals-field">
          <span>Nome</span>
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Conta à ordem, Poupança, Dinheiro vivo"
            autoComplete="off"
            disabled={saving}
          />
        </label>

        <div className="goals-field">
          <span>Tipo</span>
          <div className="goals-segmented goals-segmented-wrap" role="radiogroup" aria-label="Tipo de conta">
            {ACCOUNT_TIPOS.map((t) => (
              <button
                key={t.chave}
                type="button"
                role="radio"
                aria-checked={tipo === t.chave}
                className={tipo === t.chave ? 'goals-chip-active' : ''}
                disabled={saving}
                onClick={() => setTipo(t.chave)}
              >
                {t.nome}
              </button>
            ))}
          </div>
        </div>

        <label className="goals-field">
          <span>{inicial ? 'Saldo atual (€)' : 'Saldo inicial (€)'}</span>
          <input
            value={saldo}
            onChange={(e) => setSaldo(e.target.value)}
            placeholder="0,00"
            inputMode="decimal"
            autoComplete="off"
            disabled={saving}
          />
        </label>
        {inicial && (
          <p className="gcal-sheet-hint">
            Se mudares o saldo, a diferença fica registada no extrato como ajuste.
          </p>
        )}

        <div className="goals-field">
          <span>Ícone</span>
          <div className="goals-choices" role="radiogroup" aria-label="Ícone da conta">
            {ACCOUNT_ICONS.map((i) => (
              <button
                key={i.chave}
                type="button"
                role="radio"
                aria-checked={icone === i.chave}
                aria-label={i.nome}
                title={i.nome}
                className={`goals-icon-choice${icone === i.chave ? ' goals-choice-active' : ''}`}
                disabled={saving}
                onClick={() => setIcone(i.chave)}
              >
                <AccountIcon chave={i.chave} size={21} />
              </button>
            ))}
          </div>
        </div>

        <div className="goals-field">
          <span>Cor</span>
          <div className="gcal-colors" role="radiogroup" aria-label="Cor da conta">
            {ACCOUNT_CORES.map((c) => (
              <button
                key={c.valor}
                type="button"
                role="radio"
                aria-checked={cor === c.valor}
                aria-label={c.nome}
                title={c.nome}
                className={cor === c.valor ? 'gcal-color-active' : ''}
                style={{ background: c.valor }}
                disabled={saving}
                onClick={() => setCor(c.valor)}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          className="goals-primary-btn accounts-save-btn"
          disabled={saving}
          onClick={submit}
        >
          {saving ? 'A guardar…' : inicial ? 'Guardar alterações' : 'Criar conta'}
        </button>

        {inicial &&
          onDelete &&
          (confirmarApagar ? (
            <div className="gcal-sheet-delete-confirm">
              <span>Apagar mesmo esta conta e o seu extrato?</span>
              <button type="button" disabled={saving} onClick={() => setConfirmarApagar(false)}>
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
              onClick={() => setConfirmarApagar(true)}
            >
              Apagar conta
            </button>
          ))}
      </div>
    </div>
  )
}
