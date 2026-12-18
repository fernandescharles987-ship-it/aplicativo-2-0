import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { novoId } from './calendar'
import { reconcile } from './syncMerge'
import { confirmedDelete, confirmedWrite } from './confirmedWrite'

/* ================= Tipos ================= */

export type AccountTipo = 'ordem' | 'poupanca' | 'dinheiro' | 'outra'
export type AccountMovementTipo = 'saldo_inicial' | 'ajuste'

export interface Account {
  id: string
  nome: string
  tipo: AccountTipo
  /** Saldo de abertura em cêntimos (pode ser negativo, ex.: descoberto). */
  saldo_inicial_cents: number
  cor: string
  icone: string
  created_at: string
  updated_at: string
}

export interface AccountMovement {
  id: string
  account_id: string
  /** Cêntimos com sinal. O saldo da conta é a soma dos movimentos. */
  valor_cents: number
  descricao: string
  tipo: AccountMovementTipo
  created_at: string
  updated_at: string
}

export interface AccountsState {
  accounts: Account[]
  movements: AccountMovement[]
  /** true quando os dados estão só neste dispositivo (tabelas por criar/sem ligação). */
  localOnly: boolean
  /** true quando as tabelas ainda não existem/estão expostas no Supabase. */
  schemaPending: boolean
  /** Aviso de conflito: edição deste dispositivo perdeu para outra mais recente. */
  conflito?: string
}

export const ACCOUNT_TIPOS: { chave: AccountTipo; nome: string }[] = [
  { chave: 'ordem', nome: 'Conta à ordem' },
  { chave: 'poupanca', nome: 'Poupança' },
  { chave: 'dinheiro', nome: 'Dinheiro vivo' },
  { chave: 'outra', nome: 'Outra' },
]

export const ACCOUNT_ICONS: { chave: string; nome: string }[] = [
  { chave: 'banco', nome: 'Banco' },
  { chave: 'cofre', nome: 'Cofre' },
  { chave: 'notas', nome: 'Notas' },
  { chave: 'carteira', nome: 'Carteira' },
]

export const ACCOUNT_CORES: { nome: string; valor: string }[] = [
  { nome: 'Verde-garrafa', valor: '#14624e' },
  { nome: 'Lacre', valor: '#c94f26' },
  { nome: 'Tinta', valor: '#17352e' },
  { nome: 'Mostarda', valor: '#b7791f' },
  { nome: 'Azul-petróleo', valor: '#256d85' },
  { nome: 'Ameixa', valor: '#7a5c8f' },
]

export function nomeTipoConta(tipo: AccountTipo): string {
  return ACCOUNT_TIPOS.find((t) => t.chave === tipo)?.nome ?? 'Outra'
}

/* ================= Cálculos (puros, testáveis) ================= */

export function saldoContaCents(accountId: string, movements: AccountMovement[]): number {
  return movements
    .filter((m) => m.account_id === accountId)
    .reduce((soma, m) => soma + m.valor_cents, 0)
}

export function saldoTotalCents(state: Pick<AccountsState, 'accounts' | 'movements'>): number {
  const ids = new Set(state.accounts.map((a) => a.id))
  return state.movements
    .filter((m) => ids.has(m.account_id))
    .reduce((soma, m) => soma + m.valor_cents, 0)
}

export interface ExtratoItem {
  movimento: AccountMovement
  contaNome: string
}

/** Movimentos mais recentes primeiro, com o nome da conta. Sem inventar nada. */
export function extratoRecente(
  state: Pick<AccountsState, 'accounts' | 'movements'>,
  limite = 8,
): ExtratoItem[] {
  const nomes = new Map(state.accounts.map((a) => [a.id, a.nome]))
  return state.movements
    .filter((m) => nomes.has(m.account_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
    .slice(0, limite)
    .map((movimento) => ({ movimento, contaNome: nomes.get(movimento.account_id) ?? '' }))
}

/** Diferença para chegar ao saldo pretendido (0 = sem ajuste). */
export function ajusteParaSaldoCents(saldoAtualCents: number, saldoPretendidoCents: number): number {
  return saldoPretendidoCents - saldoAtualCents
}

export function novaConta(parcial: Partial<Account> & { nome: string }): Account {
  const now = new Date().toISOString()
  return normalizeAccount({
    id: novoId(),
    created_at: now,
    updated_at: now,
    ...parcial,
  })
}

export function novoMovimentoConta(
  accountId: string,
  valorCents: number,
  tipo: AccountMovementTipo,
  descricao = tipo === 'saldo_inicial' ? 'Saldo inicial' : 'Ajuste de saldo',
): AccountMovement {
  const now = new Date().toISOString()
  return {
    id: novoId(),
    account_id: accountId,
    valor_cents: valorCents,
    descricao,
    tipo,
    created_at: now,
    updated_at: now,
  }
}

/* ================= Persistência (Supabase + fallback local) ================= */

function localKey(userId: string): string {
  return `aplicativo-2-0:contas:${userId}`
}
function tombKey(userId: string): string {
  return `aplicativo-2-0:contas-apagadas:${userId}`
}
function pendingKey(userId: string): string {
  return `aplicativo-2-0:contas-pendentes:${userId}`
}

interface LocalData {
  accounts: Account[]
  movements: AccountMovement[]
}
interface IdSets {
  accounts: string[]
  movements: string[]
}
const EMPTY_LOCAL: LocalData = { accounts: [], movements: [] }
const EMPTY_IDS: IdSets = { accounts: [], movements: [] }

function normalizeAccount(a: Partial<Account> & { id: string }): Account {
  const now = new Date().toISOString()
  const tipo = ACCOUNT_TIPOS.some((t) => t.chave === a.tipo) ? (a.tipo as AccountTipo) : 'ordem'
  return {
    id: a.id,
    nome: a.nome ?? '',
    tipo,
    saldo_inicial_cents: Number(a.saldo_inicial_cents ?? 0),
    cor: a.cor ?? ACCOUNT_CORES[0].valor,
    icone: a.icone ?? 'banco',
    created_at: a.created_at ?? now,
    updated_at: a.updated_at ?? a.created_at ?? now,
  }
}

function normalizeMovement(
  m: Partial<AccountMovement> & { id: string; account_id: string },
): AccountMovement {
  const now = new Date().toISOString()
  return {
    id: m.id,
    account_id: m.account_id,
    valor_cents: Number(m.valor_cents ?? 0),
    descricao: m.descricao ?? '',
    tipo: m.tipo === 'saldo_inicial' ? 'saldo_inicial' : 'ajuste',
    created_at: m.created_at ?? now,
    updated_at: m.updated_at ?? m.created_at ?? now,
  }
}

function readLocal(userId: string): LocalData {
  try {
    const raw = window.localStorage.getItem(localKey(userId))
    if (!raw) return { ...EMPTY_LOCAL }
    const parsed = JSON.parse(raw) as Partial<LocalData>
    return {
      accounts: (Array.isArray(parsed.accounts) ? parsed.accounts : []).map(normalizeAccount),
      movements: (Array.isArray(parsed.movements) ? parsed.movements : []).map(normalizeMovement),
    }
  } catch {
    return { ...EMPTY_LOCAL }
  }
}

function writeLocal(userId: string, data: LocalData): void {
  try {
    window.localStorage.setItem(localKey(userId), JSON.stringify(data))
  } catch {
    // Sem espaço/permissão: a gravação no servidor continua a valer.
  }
}

function readIds(key: string): IdSets {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return { ...EMPTY_IDS }
    const parsed = JSON.parse(raw) as Partial<IdSets>
    return {
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      movements: Array.isArray(parsed.movements) ? parsed.movements : [],
    }
  } catch {
    return { ...EMPTY_IDS }
  }
}

function writeIds(key: string, ids: IdSets): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(ids))
  } catch {
    /* ignora */
  }
}

const readTombstones = (userId: string) => readIds(tombKey(userId))
const writeTombstones = (userId: string, ids: IdSets) => writeIds(tombKey(userId), ids)
const readPending = (userId: string) => readIds(pendingKey(userId))
const writePending = (userId: string, ids: IdSets) => writeIds(pendingKey(userId), ids)

function markPending(userId: string, key: keyof IdSets, ids: string[], on: boolean): void {
  if (ids.length === 0) return
  const pending = readPending(userId)
  const set = new Set(pending[key])
  for (const id of ids) {
    if (on) set.add(id)
    else set.delete(id)
  }
  writePending(userId, { ...pending, [key]: [...set] })
}

const byCreated = <T extends { created_at: string }>(list: T[]): T[] =>
  [...list].sort((a, b) => a.created_at.localeCompare(b.created_at))

function rowToAccount(row: Record<string, unknown>): Account {
  return normalizeAccount({
    id: String(row.id),
    nome: String(row.nome ?? ''),
    tipo: row.tipo as AccountTipo,
    saldo_inicial_cents: Number(row.saldo_inicial_cents ?? 0),
    cor: String(row.cor ?? ACCOUNT_CORES[0].valor),
    icone: String(row.icone ?? 'banco'),
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  })
}

function accountToRow(userId: string, a: Account): Record<string, unknown> {
  return {
    id: a.id,
    user_id: userId,
    nome: a.nome,
    tipo: a.tipo,
    saldo_inicial_cents: a.saldo_inicial_cents,
    cor: a.cor,
    icone: a.icone,
    created_at: a.created_at,
    updated_at: a.updated_at,
  }
}

function rowToMovement(row: Record<string, unknown>): AccountMovement {
  return normalizeMovement({
    id: String(row.id),
    account_id: String(row.account_id),
    valor_cents: Number(row.valor_cents ?? 0),
    descricao: String(row.descricao ?? ''),
    tipo: row.tipo as AccountMovementTipo,
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  })
}

function movementToRow(userId: string, m: AccountMovement): Record<string, unknown> {
  return {
    id: m.id,
    account_id: m.account_id,
    user_id: userId,
    valor_cents: m.valor_cents,
    descricao: m.descricao,
    tipo: m.tipo,
    created_at: m.created_at,
    updated_at: m.updated_at,
  }
}

function faltaTabela(error: unknown): boolean {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : ''
  return /accounts|account_movements|relation|schema cache|does not exist|PGRST205/i.test(message)
}

const ACCOUNT_COLS =
  'id, nome, tipo, saldo_inicial_cents, cor, icone, created_at, updated_at'
const MOVEMENT_COLS =
  'id, account_id, valor_cents, descricao, tipo, created_at, updated_at'

/**
 * Lê contas e movimentos. O servidor é a fonte de verdade: cache local
 * ausente do servidor e sem marca de pendente foi apagada noutro
 * dispositivo e desaparece daqui, sem voltar a subir. Só pendentes
 * (criados/editados offline) sincronizam, com escrita confirmada e
 * condicional; apagamentos pendentes são aplicados. Enquanto as
 * tabelas não existirem/estiverem expostas, guarda só no dispositivo
 * e diz a verdade à interface (localOnly/schemaPending).
 */
export async function fetchAccounts(user: User): Promise<AccountsState> {
  const local = readLocal(user.id)
  const tomb = readTombstones(user.id)
  const localFiltrado: LocalData = {
    accounts: byCreated(local.accounts.filter((a) => !tomb.accounts.includes(a.id))),
    movements: byCreated(
      local.movements.filter(
        (m) => !tomb.accounts.includes(m.account_id) && !tomb.movements.includes(m.id),
      ),
    ),
  }
  try {
    const [accountsRes, movementsRes] = await Promise.all([
      supabase.from('accounts').select(ACCOUNT_COLS).eq('user_id', user.id),
      supabase.from('account_movements').select(MOVEMENT_COLS).eq('user_id', user.id),
    ])
    if (accountsRes.error || movementsRes.error || !accountsRes.data || !movementsRes.data) {
      return {
        ...localFiltrado,
        localOnly: true,
        schemaPending: faltaTabela(accountsRes.error) || faltaTabela(movementsRes.error),
      }
    }

    const serverAccounts = (accountsRes.data as Record<string, unknown>[]).map(rowToAccount)
    const serverMovements = (movementsRes.data as Record<string, unknown>[]).map(rowToMovement)

    // Apagamentos feitos offline: aplicar agora no servidor (apagar a
    // conta apaga os movimentos em cascade). Se falhar, a marca fica.
    const remainingTomb: IdSets = { ...EMPTY_IDS }
    const apagar = async (table: string, ids: string[], key: keyof IdSets) => {
      if (ids.length === 0) return
      const { error } = await supabase
        .from(table)
        .delete()
        .in('id', ids)
        .eq('user_id', user.id)
        .select('id')
      if (error) remainingTomb[key] = ids
    }
    await apagar(
      'accounts',
      tomb.accounts.filter((id) => serverAccounts.some((a) => a.id === id)),
      'accounts',
    )
    await apagar(
      'account_movements',
      tomb.movements.filter((id) => serverMovements.some((m) => m.id === id)),
      'movements',
    )
    writeTombstones(user.id, remainingTomb)

    const pending = readPending(user.id)
    const a = reconcile(serverAccounts, localFiltrado.accounts, pending.accounts, tomb.accounts)
    const accountIds = new Set(a.merged.map((x) => x.id))
    const m = reconcile(
      serverMovements,
      localFiltrado.movements.filter((x) => accountIds.has(x.account_id)),
      pending.movements,
      tomb.movements,
    )

    // Pendentes sobem um a um (contas antes dos movimentos, por causa
    // da chave estrangeira), com escrita confirmada e condicional: se
    // outro dispositivo editou/apagou entretanto, o servidor ganha.
    const stillPending: IdSets = { ...EMPTY_IDS }
    const conflitoIds: string[] = [...a.conflicts, ...m.conflicts]
    const contasFinais = new Map(a.merged.map((x) => [x.id, x]))
    const movsFinais = new Map(m.merged.map((x) => [x.id, x]))

    for (const conta of a.toPush) {
      const res = await confirmedWrite('accounts', accountToRow(user.id, conta), user.id, {
        antesDe: conta.updated_at,
      })
      if (res.estado === 'ok') contasFinais.set(conta.id, rowToAccount(res.linha))
      else if (res.estado === 'conflito') {
        conflitoIds.push(conta.id)
        contasFinais.set(conta.id, rowToAccount(res.linha))
      } else if (res.estado === 'apagado') {
        conflitoIds.push(conta.id)
        contasFinais.delete(conta.id)
      } else stillPending.accounts.push(conta.id)
    }
    for (const mov of m.toPush) {
      if (!contasFinais.has(mov.account_id)) continue // conta apagada: movimento não ressuscita
      const res = await confirmedWrite(
        'account_movements',
        movementToRow(user.id, mov),
        user.id,
        { antesDe: mov.updated_at },
      )
      if (res.estado === 'ok') movsFinais.set(mov.id, rowToMovement(res.linha))
      else if (res.estado === 'conflito') {
        conflitoIds.push(mov.id)
        movsFinais.set(mov.id, rowToMovement(res.linha))
      } else if (res.estado === 'apagado') {
        conflitoIds.push(mov.id)
        movsFinais.delete(mov.id)
      } else stillPending.movements.push(mov.id)
    }
    writePending(user.id, stillPending)

    const idsFinais = new Set(contasFinais.keys())
    const merged: LocalData = {
      accounts: byCreated([...contasFinais.values()]),
      movements: byCreated([...movsFinais.values()].filter((x) => idsFinais.has(x.account_id))),
    }
    writeLocal(user.id, merged)
    return {
      ...merged,
      localOnly: stillPending.accounts.length + stillPending.movements.length > 0,
      schemaPending: false,
      conflito:
        conflitoIds.length > 0
          ? 'Uma alteração deste dispositivo foi substituída por uma versão mais recente de outro dispositivo.'
          : undefined,
    }
  } catch {
    return { ...localFiltrado, localOnly: true, schemaPending: false }
  }
}

interface PushOutcome {
  ok: boolean
  conflito?: string
  data?: LocalData
  schemaPending?: boolean
}

/**
 * Guarda uma conta (e, quando existe, o movimento de saldo inicial ou
 * de ajuste) com confirmação do Supabase e controlo de conflitos:
 * editar a partir de cópia antiga não sobrescreve edição mais recente
 * de outro dispositivo, e conta apagada entretanto não ressuscita —
 * nesse caso o ajuste também não é aplicado. Sem confirmação total
 * fica pendente (localOnly), nunca finge que guardou.
 */
export async function saveAccount(
  user: User,
  account: Account,
  state: AccountsState,
  movimento?: AccountMovement | null,
): Promise<AccountsState> {
  const contaFinal: Account = { ...account, updated_at: new Date().toISOString() }
  const base = state.accounts.find((a) => a.id === account.id)
  const eraPendente = readPending(user.id).accounts.includes(account.id)

  markPending(user.id, 'accounts', [account.id], true)
  if (movimento) markPending(user.id, 'movements', [movimento.id], true)

  const data: LocalData = {
    accounts: byCreated([...state.accounts.filter((a) => a.id !== account.id), contaFinal]),
    movements: byCreated(
      movimento
        ? [...state.movements.filter((m) => m.id !== movimento.id), movimento]
        : state.movements,
    ),
  }
  writeLocal(user.id, data)

  const opcoes =
    base && !eraPendente
      ? { baseUpdatedAt: base.updated_at }
      : base
        ? { antesDe: contaFinal.updated_at }
        : {}
  const res = await confirmedWrite('accounts', accountToRow(user.id, contaFinal), user.id, opcoes)

  let outcome: PushOutcome
  if (res.estado === 'ok') {
    markPending(user.id, 'accounts', [account.id], false)
    const confirmada = rowToAccount(res.linha)
    outcome = {
      ok: true,
      data: {
        ...data,
        accounts: data.accounts.map((a) => (a.id === account.id ? confirmada : a)),
      },
    }
  } else if (res.estado === 'conflito') {
    markPending(user.id, 'accounts', [account.id], false)
    if (movimento) markPending(user.id, 'movements', [movimento.id], false)
    const doServidor = rowToAccount(res.linha)
    outcome = {
      ok: true,
      conflito:
        'Esta conta foi alterada noutro dispositivo entretanto. Ficou a versão mais recente; a tua alteração não foi guardada.',
      data: {
        accounts: data.accounts.map((a) => (a.id === account.id ? doServidor : a)),
        // O ajuste foi calculado sobre uma cópia antiga: não se aplica.
        movements: movimento
          ? data.movements.filter((m) => m.id !== movimento.id)
          : data.movements,
      },
    }
    const dadosConflito = outcome.data as LocalData
    writeLocal(user.id, dadosConflito)
    return { ...dadosConflito, localOnly: false, schemaPending: false, conflito: outcome.conflito }
  } else if (res.estado === 'apagado') {
    markPending(user.id, 'accounts', [account.id], false)
    if (movimento) markPending(user.id, 'movements', [movimento.id], false)
    outcome = {
      ok: true,
      conflito: 'Esta conta foi apagada noutro dispositivo. A eliminação ficou.',
      data: {
        accounts: data.accounts.filter((a) => a.id !== account.id),
        movements: data.movements.filter((m) => m.account_id !== account.id),
      },
    }
    const dadosApagado = outcome.data as LocalData
    writeLocal(user.id, dadosApagado)
    return { ...dadosApagado, localOnly: false, schemaPending: false, conflito: outcome.conflito }
  } else {
    outcome = { ok: false, schemaPending: faltaTabela(res.erro), data }
  }

  let dados = outcome.data ?? data
  let ok = outcome.ok
  let schemaPending = outcome.schemaPending ?? false
  if (movimento) {
    const movRes = await confirmedWrite(
      'account_movements',
      movementToRow(user.id, movimento),
      user.id,
    )
    if (movRes.estado === 'ok' || movRes.estado === 'conflito') {
      markPending(user.id, 'movements', [movimento.id], false)
      const confirmado = rowToMovement(movRes.linha)
      dados = {
        ...dados,
        movements: dados.movements.map((m) => (m.id === movimento.id ? confirmado : m)),
      }
    } else {
      // Fica pendente e sobe na próxima sincronização.
      ok = false
      schemaPending = schemaPending || faltaTabela(movRes.estado === 'erro' ? movRes.erro : null)
    }
  }

  writeLocal(user.id, dados)
  return { ...dados, localOnly: !ok, schemaPending, conflito: outcome.conflito }
}

/** Apaga uma conta e os seus movimentos; só está apagada com confirmação do Supabase. */
export async function deleteAccount(
  user: User,
  id: string,
  state: AccountsState,
): Promise<AccountsState> {
  markPending(user.id, 'accounts', [id], false)
  markPending(
    user.id,
    'movements',
    state.movements.filter((m) => m.account_id === id).map((m) => m.id),
    false,
  )
  const data: LocalData = {
    accounts: state.accounts.filter((a) => a.id !== id),
    movements: state.movements.filter((m) => m.account_id !== id),
  }
  writeLocal(user.id, data)
  const confirmado = await confirmedDelete('accounts', id, user.id)
  if (!confirmado) {
    const tomb = readTombstones(user.id)
    writeTombstones(user.id, { ...tomb, accounts: [...new Set([...tomb.accounts, id])] })
  }
  return {
    ...data,
    localOnly: !confirmado,
    schemaPending: state.schemaPending,
  }
}
