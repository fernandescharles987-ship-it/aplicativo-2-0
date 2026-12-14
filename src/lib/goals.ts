import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { novoId } from './calendar'

export interface Goal {
  id: string
  nome: string
  /** Valor alvo em cêntimos. */
  valor_alvo_cents: number
  /** YYYY-MM-DD ou null. */
  data_alvo: string | null
  icone: string
  cor: string
  concluido: boolean
  created_at: string
}

export interface GoalMovement {
  id: string
  goal_id: string
  /** Cêntimos com sinal: positivo = depósito, negativo = levantamento. */
  valor_cents: number
  nota: string
  created_at: string
}

export interface GoalsState {
  goals: Goal[]
  movements: GoalMovement[]
  /** true quando os dados estão só neste dispositivo (tabelas por criar/sem ligação). */
  localOnly: boolean
}

export const GOAL_ICONS: { chave: string; nome: string }[] = [
  { chave: 'alvo', nome: 'Alvo' },
  { chave: 'poupanca', nome: 'Poupança' },
  { chave: 'casa', nome: 'Casa' },
  { chave: 'carro', nome: 'Carro' },
  { chave: 'viagem', nome: 'Viagem' },
  { chave: 'telemovel', nome: 'Telemóvel' },
  { chave: 'computador', nome: 'Computador' },
  { chave: 'formacao', nome: 'Formação' },
  { chave: 'saude', nome: 'Saúde' },
  { chave: 'presente', nome: 'Presente' },
]

export const GOAL_CORES: { nome: string; valor: string }[] = [
  { nome: 'Violeta', valor: '#8b5cf6' },
  { nome: 'Roxo claro', valor: '#c4b5fd' },
  { nome: 'Rosa', valor: '#f2a7c3' },
  { nome: 'Azul', valor: '#7aa5f8' },
  { nome: 'Verde-água', valor: '#5fb8a6' },
  { nome: 'Verde', valor: '#7fc97f' },
  { nome: 'Amarelo', valor: '#f2c94c' },
  { nome: 'Laranja', valor: '#f2994a' },
]

const eur = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' })

export function formatEur(cents: number): string {
  return eur.format(cents / 100)
}

/** Aceita «1 234,56», «1234.56», «500 €». Devolve cêntimos ou null se inválido. */
export function parseEur(texto: string): number | null {
  const limpo = texto.replace(/[€\s\u00a0]/g, '').trim()
  if (!limpo) return null
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalizado)) return null
  const valor = Number(normalizado)
  if (!Number.isFinite(valor)) return null
  return Math.round(valor * 100)
}

/** Texto editável a partir de cêntimos, ex.: 123456 → «1234,56». */
export function centsToInput(cents: number): string {
  if (!cents) return ''
  return (cents / 100).toFixed(2).replace('.', ',')
}

export function savedCents(goalId: string, movements: GoalMovement[]): number {
  return movements
    .filter((m) => m.goal_id === goalId)
    .reduce((soma, m) => soma + m.valor_cents, 0)
}

export function goalProgress(goal: Goal, movements: GoalMovement[]): number {
  if (goal.valor_alvo_cents <= 0) return 0
  return Math.min(100, Math.max(0, (savedCents(goal.id, movements) / goal.valor_alvo_cents) * 100))
}

export function isConcluido(goal: Goal, movements: GoalMovement[]): boolean {
  return goal.valor_alvo_cents > 0 && savedCents(goal.id, movements) >= goal.valor_alvo_cents
}

/* ================= Persistência (Supabase + fallback local) ================= */

function localKey(userId: string): string {
  return `aplicativo-2-0:objetivos:${userId}`
}
function tombKey(userId: string): string {
  return `aplicativo-2-0:objetivos-apagados:${userId}`
}

interface LocalData {
  goals: Goal[]
  movements: GoalMovement[]
}

function readLocal(userId: string): LocalData {
  try {
    const raw = window.localStorage.getItem(localKey(userId))
    if (!raw) return { goals: [], movements: [] }
    const parsed = JSON.parse(raw) as Partial<LocalData>
    return {
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      movements: Array.isArray(parsed.movements) ? parsed.movements : [],
    }
  } catch {
    return { goals: [], movements: [] }
  }
}

function writeLocal(userId: string, data: LocalData): void {
  try {
    window.localStorage.setItem(localKey(userId), JSON.stringify(data))
  } catch {
    // Sem espaço/permissão: a gravação no servidor continua a valer.
  }
}

function readTombstones(userId: string): string[] {
  try {
    const raw = window.localStorage.getItem(tombKey(userId))
    const parsed = raw ? (JSON.parse(raw) as string[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeTombstones(userId: string, ids: string[]): void {
  try {
    window.localStorage.setItem(tombKey(userId), JSON.stringify(ids))
  } catch {
    /* ignora */
  }
}

function ordenarGoals(goals: Goal[]): Goal[] {
  return [...goals].sort((a, b) => a.created_at.localeCompare(b.created_at))
}
function ordenarMovements(movements: GoalMovement[]): GoalMovement[] {
  return [...movements].sort((a, b) => a.created_at.localeCompare(b.created_at))
}

function rowToGoal(row: Record<string, unknown>): Goal {
  return {
    id: String(row.id),
    nome: String(row.nome ?? ''),
    valor_alvo_cents: Number(row.valor_alvo_cents ?? 0),
    data_alvo: row.data_alvo ? String(row.data_alvo).slice(0, 10) : null,
    icone: String(row.icone ?? 'alvo'),
    cor: String(row.cor ?? GOAL_CORES[0].valor),
    concluido: Boolean(row.concluido),
    created_at: String(row.created_at ?? new Date().toISOString()),
  }
}

function goalToRow(userId: string, goal: Goal): Record<string, unknown> {
  return {
    id: goal.id,
    user_id: userId,
    nome: goal.nome,
    valor_alvo_cents: goal.valor_alvo_cents,
    data_alvo: goal.data_alvo,
    icone: goal.icone,
    cor: goal.cor,
    concluido: goal.concluido,
    created_at: goal.created_at,
  }
}

function rowToMovement(row: Record<string, unknown>): GoalMovement {
  return {
    id: String(row.id),
    goal_id: String(row.goal_id),
    valor_cents: Number(row.valor_cents ?? 0),
    nota: String(row.nota ?? ''),
    created_at: String(row.created_at ?? new Date().toISOString()),
  }
}

function movementToRow(userId: string, m: GoalMovement): Record<string, unknown> {
  return {
    id: m.id,
    goal_id: m.goal_id,
    user_id: userId,
    valor_cents: m.valor_cents,
    nota: m.nota,
    created_at: m.created_at,
  }
}

/**
 * Lê objetivos e movimentos do utilizador. Servidor primeiro; dados
 * criados offline (fallback local) são sincronizados por upsert quando
 * as tabelas passam a existir, e apagamentos pendentes são aplicados.
 * Sem fingir servidor: localOnly diz a verdade à interface.
 */
export async function fetchGoals(user: User): Promise<GoalsState> {
  const local = readLocal(user.id)
  const tombstones = readTombstones(user.id)
  const localFiltrado: LocalData = {
    goals: ordenarGoals(local.goals.filter((g) => !tombstones.includes(g.id))),
    movements: ordenarMovements(
      local.movements.filter((m) => !tombstones.includes(m.goal_id)),
    ),
  }
  try {
    const [goalsRes, movRes] = await Promise.all([
      supabase
        .from('goals')
        .select('id, nome, valor_alvo_cents, data_alvo, icone, cor, concluido, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('goal_movements')
        .select('id, goal_id, valor_cents, nota, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true }),
    ])
    if (goalsRes.error || movRes.error || !goalsRes.data || !movRes.data) {
      return { ...localFiltrado, localOnly: true }
    }

    const serverGoals = (goalsRes.data as Record<string, unknown>[]).map(rowToGoal)
    const serverMovements = (movRes.data as Record<string, unknown>[]).map(rowToMovement)
    const serverGoalIds = new Set(serverGoals.map((g) => g.id))
    const serverMovIds = new Set(serverMovements.map((m) => m.id))

    // Apagamentos feitos offline: aplicar agora no servidor
    // (os movimentos caem por cascade).
    const pendingDeletes = tombstones.filter((id) => serverGoalIds.has(id))
    if (pendingDeletes.length > 0) {
      await supabase.from('goals').delete().in('id', pendingDeletes).eq('user_id', user.id)
    }
    writeTombstones(user.id, [])

    // Objetivos/movimentos só locais: sincronizar.
    const onlyLocalGoals = localFiltrado.goals.filter((g) => !serverGoalIds.has(g.id))
    if (onlyLocalGoals.length > 0) {
      await supabase
        .from('goals')
        .upsert(onlyLocalGoals.map((g) => goalToRow(user.id, g)), { onConflict: 'id' })
    }
    const goalIdsFinais = new Set([
      ...serverGoals.filter((g) => !tombstones.includes(g.id)).map((g) => g.id),
      ...onlyLocalGoals.map((g) => g.id),
    ])
    const onlyLocalMovs = localFiltrado.movements.filter(
      (m) => !serverMovIds.has(m.id) && goalIdsFinais.has(m.goal_id),
    )
    if (onlyLocalMovs.length > 0) {
      await supabase
        .from('goal_movements')
        .upsert(onlyLocalMovs.map((m) => movementToRow(user.id, m)), { onConflict: 'id' })
    }

    const merged: LocalData = {
      goals: ordenarGoals([
        ...serverGoals.filter((g) => !tombstones.includes(g.id)),
        ...onlyLocalGoals,
      ]),
      movements: ordenarMovements([
        ...serverMovements.filter((m) => goalIdsFinais.has(m.goal_id)),
        ...onlyLocalMovs,
      ]),
    }
    writeLocal(user.id, merged)
    return { ...merged, localOnly: false }
  } catch {
    return { ...localFiltrado, localOnly: true }
  }
}

function comConcluido(goal: Goal, movements: GoalMovement[]): Goal {
  return { ...goal, concluido: isConcluido(goal, movements) }
}

/** Guarda (cria ou atualiza) um objetivo e, se dado, um movimento inicial/ajuste. */
export async function saveGoal(
  user: User,
  goal: Goal,
  state: GoalsState,
  movimentoExtra?: GoalMovement | null,
): Promise<GoalsState> {
  const movements = movimentoExtra
    ? ordenarMovements([...state.movements.filter((m) => m.id !== movimentoExtra.id), movimentoExtra])
    : state.movements
  const goalFinal = comConcluido(goal, movements)
  const goals = ordenarGoals([...state.goals.filter((g) => g.id !== goal.id), goalFinal])
  writeLocal(user.id, { goals, movements })
  try {
    const { error } = await supabase
      .from('goals')
      .upsert(goalToRow(user.id, goalFinal), { onConflict: 'id' })
    if (error) return { goals, movements, localOnly: true }
    if (movimentoExtra) {
      const { error: movError } = await supabase
        .from('goal_movements')
        .upsert(movementToRow(user.id, movimentoExtra), { onConflict: 'id' })
      if (movError) return { goals, movements, localOnly: true }
    }
    return { goals, movements, localOnly: false }
  } catch {
    return { goals, movements, localOnly: true }
  }
}

/** Regista depósito/levantamento e atualiza o estado concluído do objetivo. */
export async function addMovement(
  user: User,
  movimento: GoalMovement,
  state: GoalsState,
): Promise<GoalsState> {
  const movements = ordenarMovements([...state.movements, movimento])
  const goals = state.goals.map((g) =>
    g.id === movimento.goal_id ? comConcluido(g, movements) : g,
  )
  writeLocal(user.id, { goals, movements })
  try {
    const { error } = await supabase
      .from('goal_movements')
      .upsert(movementToRow(user.id, movimento), { onConflict: 'id' })
    if (error) return { goals, movements, localOnly: true }
    const goal = goals.find((g) => g.id === movimento.goal_id)
    if (goal) {
      await supabase
        .from('goals')
        .update({ concluido: goal.concluido })
        .eq('id', goal.id)
        .eq('user_id', user.id)
    }
    return { goals, movements, localOnly: false }
  } catch {
    return { goals, movements, localOnly: true }
  }
}

/** Apaga um objetivo e os seus movimentos (pendente se o servidor não responder). */
export async function deleteGoal(
  user: User,
  id: string,
  state: GoalsState,
): Promise<GoalsState> {
  const goals = state.goals.filter((g) => g.id !== id)
  const movements = state.movements.filter((m) => m.goal_id !== id)
  writeLocal(user.id, { goals, movements })
  try {
    const { error } = await supabase.from('goals').delete().eq('id', id).eq('user_id', user.id)
    if (error) {
      writeTombstones(user.id, [...readTombstones(user.id), id])
      return { goals, movements, localOnly: true }
    }
    return { goals, movements, localOnly: false }
  } catch {
    writeTombstones(user.id, [...readTombstones(user.id), id])
    return { goals, movements, localOnly: true }
  }
}

export function novoMovimento(
  goalId: string,
  valorCents: number,
  nota: string,
): GoalMovement {
  return {
    id: novoId(),
    goal_id: goalId,
    valor_cents: valorCents,
    nota: nota.trim(),
    created_at: new Date().toISOString(),
  }
}
