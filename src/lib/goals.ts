import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { novoId } from './calendar'
import { reconcile } from './syncMerge'
import { confirmedDelete, confirmedWrite, type WriteResult } from './confirmedWrite'

/* ================= Tipos ================= */

export type GoalTipo = 'financeiro' | 'etapas' | 'pessoal'
export type GoalPrioridade = 'baixa' | 'media' | 'alta'
export type GoalEstado = 'ativo' | 'pausado' | 'arquivado'
export type GoalRecorrencia = 'nenhuma' | 'mensal' | 'anual'
export type MovementTipo = 'deposito' | 'levantamento' | 'gasto' | 'ajuste'
export type PhaseEstado = 'por_iniciar' | 'em_progresso' | 'concluida'

export interface Goal {
  id: string
  nome: string
  /** Valor alvo em cêntimos (0 = objetivo pessoal sem meta financeira). */
  valor_alvo_cents: number
  /** Data-limite YYYY-MM-DD ou null (sem data-limite). */
  data_alvo: string | null
  icone: string
  cor: string
  concluido: boolean
  created_at: string
  categoria: string
  tipo: GoalTipo
  prioridade: GoalPrioridade
  descricao: string
  notas: string
  conta: string
  data_inicio: string | null
  foto_base64: string | null
  estado: GoalEstado
  /** Preferência de lembrete: avisar X dias antes do prazo (sem notificações reais ainda). */
  lembrete_dias: number | null
  recorrencia: GoalRecorrencia
  updated_at: string
}

export interface GoalMovement {
  id: string
  goal_id: string
  /** Cêntimos com sinal: depósito/ajuste positivo somam ao reservado; levantamento/gasto subtraem. */
  valor_cents: number
  nota: string
  created_at: string
  tipo: MovementTipo
  /** Quem registou (email/nome do utilizador atual; partilha futura fica preparada). */
  autor: string
  updated_at: string
}

export interface GoalPhase {
  id: string
  goal_id: string
  titulo: string
  descricao: string
  estado: PhaseEstado
  prazo: string | null
  /** Valor associado opcional em cêntimos (independente do dinheiro guardado). */
  valor_cents: number | null
  ordem: number
  created_at: string
  updated_at: string
}

export interface GoalPhoto {
  id: string
  goal_id: string
  foto_base64: string
  nota: string
  created_at: string
}

export interface GoalsState {
  goals: Goal[]
  movements: GoalMovement[]
  phases: GoalPhase[]
  photos: GoalPhoto[]
  /** true quando os dados estão só neste dispositivo (tabelas por criar/sem ligação). */
  localOnly: boolean
  /** true quando o servidor ainda não tem as colunas/tabelas novas (SQL por executar). */
  schemaPending: boolean
  /** Aviso de conflito: edição deste dispositivo perdeu para outra mais recente. */
  conflito?: string
}

export const GOAL_CATEGORIAS = [
  'Transportes',
  'Educação',
  'Viagens',
  'Habitação',
  'Saúde',
  'Tecnologia',
  'Família',
  'Outros',
]

export const GOAL_TIPOS: { chave: GoalTipo; nome: string; descricao: string }[] = [
  { chave: 'financeiro', nome: 'Financeiro', descricao: 'Juntar um valor até uma data.' },
  { chave: 'etapas', nome: 'Com etapas', descricao: 'Dinheiro + fases e tarefas (carta, curso, casa…).' },
  { chave: 'pessoal', nome: 'Pessoal', descricao: 'Aprender ou concluir algo, com ou sem valor.' },
]

export const PHASE_TEMPLATES: { chave: string; nome: string; fases: string[] }[] = [
  {
    chave: 'carta',
    nome: 'Carta de condução',
    fases: [
      'Inscrição na escola',
      'Preparação para o exame teórico',
      'Exame teórico',
      'Aulas práticas',
      'Exame de condução',
    ],
  },
  {
    chave: 'curso',
    nome: 'Curso / formação',
    fases: ['Pesquisar e comparar cursos', 'Inscrição', 'Frequentar o curso', 'Exame / avaliação final', 'Certificado'],
  },
  {
    chave: 'viagem',
    nome: 'Viagem',
    fases: ['Escolher destino e datas', 'Reservar transporte', 'Reservar alojamento', 'Preparar documentos', 'Viajar'],
  },
  {
    chave: 'compra',
    nome: 'Compra grande',
    fases: ['Pesquisar opções', 'Comparar preços', 'Juntar o valor', 'Comprar'],
  },
]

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
  { nome: 'Rosa velho', valor: '#e58bb1' },
  { nome: 'Verde', valor: '#3e9b74' },
  { nome: 'Azul', valor: '#6b93c9' },
  { nome: 'Terracota', valor: '#c96f4a' },
  { nome: 'Turquesa', valor: '#4aa3a2' },
  { nome: 'Framboesa', valor: '#c94f7c' },
  { nome: 'Ameixa', valor: '#8a7bc9' },
  { nome: 'Cinzento', valor: '#8a9199' },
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

/* ================= Cálculos ================= */

export function movementsOf(goalId: string, movements: GoalMovement[]): GoalMovement[] {
  return movements.filter((m) => m.goal_id === goalId)
}
export function phasesOf(goalId: string, phases: GoalPhase[]): GoalPhase[] {
  return phases
    .filter((p) => p.goal_id === goalId)
    .sort((a, b) => a.ordem - b.ordem || a.created_at.localeCompare(b.created_at))
}

/** Dinheiro reservado/disponível na poupança do objetivo. */
export function savedCents(goalId: string, movements: GoalMovement[]): number {
  return movementsOf(goalId, movements).reduce((s, m) => s + m.valor_cents, 0)
}
/** Dinheiro já gasto no objetivo (saiu da reserva, mas conta para a meta). */
export function spentCents(goalId: string, movements: GoalMovement[]): number {
  return movementsOf(goalId, movements)
    .filter((m) => m.tipo === 'gasto')
    .reduce((s, m) => s + Math.abs(m.valor_cents), 0)
}
/** Progresso financeiro: reservado + já gasto. */
export function achievedCents(goalId: string, movements: GoalMovement[]): number {
  return savedCents(goalId, movements) + spentCents(goalId, movements)
}
export function remainingCents(goal: Goal, movements: GoalMovement[]): number {
  return Math.max(0, goal.valor_alvo_cents - achievedCents(goal.id, movements))
}

export function goalProgress(goal: Goal, movements: GoalMovement[], phases: GoalPhase[] = []): number {
  if (goal.valor_alvo_cents > 0) {
    return Math.min(100, Math.max(0, (achievedCents(goal.id, movements) / goal.valor_alvo_cents) * 100))
  }
  const own = phasesOf(goal.id, phases)
  if (own.length === 0) return 0
  return (own.filter((p) => p.estado === 'concluida').length / own.length) * 100
}

export function isConcluido(goal: Goal, movements: GoalMovement[], phases: GoalPhase[] = []): boolean {
  if (goal.valor_alvo_cents > 0) return achievedCents(goal.id, movements) >= goal.valor_alvo_cents
  const own = phasesOf(goal.id, phases)
  return own.length > 0 && own.every((p) => p.estado === 'concluida')
}

export function goalStatus(
  goal: Goal,
  movements: GoalMovement[],
  phases: GoalPhase[] = [],
): 'ativo' | 'concluido' | 'pausado' | 'arquivado' {
  if (goal.estado === 'arquivado') return 'arquivado'
  if (goal.estado === 'pausado') return 'pausado'
  return isConcluido(goal, movements, phases) ? 'concluido' : 'ativo'
}

const DIA_MS = 86_400_000
export function diasAte(dataIso: string, hoje = new Date()): number {
  const alvo = new Date(`${dataIso.slice(0, 10)}T00:00:00`)
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  return Math.round((alvo.getTime() - base.getTime()) / DIA_MS)
}

/** Poupança mensal/semanal necessária para cumprir a data-limite. */
export function neededPerPeriod(
  goal: Goal,
  movements: GoalMovement[],
  hoje = new Date(),
): { mensalCents: number; semanalCents: number; meses: number; dias: number } | null {
  if (!goal.data_alvo) return null
  const falta = remainingCents(goal, movements)
  const dias = diasAte(goal.data_alvo, hoje)
  if (falta <= 0) return { mensalCents: 0, semanalCents: 0, meses: 0, dias }
  if (dias <= 0) return { mensalCents: falta, semanalCents: falta, meses: 0, dias }
  const meses = Math.max(dias / 30.44, 1 / 30.44)
  return {
    mensalCents: Math.ceil(falta / meses),
    semanalCents: Math.ceil(falta / Math.max(dias / 7, 1 / 7)),
    meses,
    dias,
  }
}

/**
 * Ritmo atual de poupança (cêntimos/mês): depósitos − levantamentos
 * (sem valor inicial, ajustes nem gastos) desde o início do objetivo.
 * null quando ainda não há movimentos de poupança.
 */
export function paceCentsPerMonth(goal: Goal, movements: GoalMovement[], hoje = new Date()): number | null {
  const own = movementsOf(goal.id, movements).filter(
    (m) => (m.tipo === 'deposito' || m.tipo === 'levantamento') && m.nota !== 'Valor inicial',
  )
  if (own.length === 0) return null
  const liquido = own.reduce((s, m) => s + m.valor_cents, 0)
  const inicio = goal.data_inicio
    ? new Date(`${goal.data_inicio}T00:00:00`)
    : new Date(goal.created_at)
  const dias = Math.max(1, (hoje.getTime() - inicio.getTime()) / DIA_MS)
  const meses = Math.max(1, dias / 30.44)
  return liquido / meses
}

/** Data prevista de conclusão mantendo o ritmo atual. */
export function forecastDate(goal: Goal, movements: GoalMovement[], hoje = new Date()): Date | null {
  const falta = remainingCents(goal, movements)
  if (falta <= 0) return hoje
  const ritmo = paceCentsPerMonth(goal, movements, hoje)
  if (ritmo === null || ritmo <= 0) return null
  const meses = falta / ritmo
  return new Date(hoje.getTime() + meses * 30.44 * DIA_MS)
}

export function isAtRisk(goal: Goal, movements: GoalMovement[], phases: GoalPhase[] = []): boolean {
  if (goalStatus(goal, movements, phases) !== 'ativo' || !goal.data_alvo) return false
  if (remainingCents(goal, movements) <= 0) return false
  if (diasAte(goal.data_alvo) < 0) return true
  const previsao = forecastDate(goal, movements)
  if (!previsao) return true // sem ritmo de poupança e com prazo
  return previsao.getTime() > new Date(`${goal.data_alvo}T23:59:59`).getTime()
}

/** Meses até concluir poupando X/mês (simulador). */
export function monthsToFinish(faltaCents: number, mensalCents: number): number | null {
  if (faltaCents <= 0) return 0
  if (mensalCents <= 0) return null
  return Math.ceil(faltaCents / mensalCents)
}

/** Conquistas simples: marcos financeiros e de etapas. */
export function achievements(
  goal: Goal,
  movements: GoalMovement[],
  phases: GoalPhase[],
): { chave: string; nome: string; feito: boolean }[] {
  const percent = goalProgress(goal, movements, phases)
  const own = phasesOf(goal.id, phases)
  const feitas = own.filter((p) => p.estado === 'concluida').length
  const lista = [25, 50, 75, 100].map((marco) => ({
    chave: `marco-${marco}`,
    nome: `${marco}% da meta`,
    feito: percent >= marco,
  }))
  if (own.length > 0) {
    lista.push(
      { chave: 'primeira-etapa', nome: 'Primeira etapa concluída', feito: feitas >= 1 },
      { chave: 'todas-etapas', nome: 'Todas as etapas concluídas', feito: feitas === own.length },
    )
  }
  lista.push({
    chave: 'primeiro-deposito',
    nome: 'Primeiro depósito',
    feito: movementsOf(goal.id, movements).some((m) => m.tipo === 'deposito' && m.valor_cents > 0),
  })
  return lista
}

/* ================= Persistência (Supabase + fallback local) ================= */

function localKey(userId: string): string {
  return `aplicativo-2-0:objetivos:${userId}`
}
function tombKey(userId: string): string {
  return `aplicativo-2-0:objetivos-apagados:${userId}`
}
function pendingKey(userId: string): string {
  return `aplicativo-2-0:objetivos-pendentes:${userId}`
}

interface LocalData {
  goals: Goal[]
  movements: GoalMovement[]
  phases: GoalPhase[]
  photos: GoalPhoto[]
}
interface Tombstones {
  goals: string[]
  movements: string[]
  phases: string[]
  photos: string[]
}
const EMPTY_LOCAL: LocalData = { goals: [], movements: [], phases: [], photos: [] }
const EMPTY_TOMB: Tombstones = { goals: [], movements: [], phases: [], photos: [] }

function normalizeGoal(g: Partial<Goal> & { id: string }): Goal {
  const now = new Date().toISOString()
  return {
    id: g.id,
    nome: g.nome ?? '',
    valor_alvo_cents: g.valor_alvo_cents ?? 0,
    data_alvo: g.data_alvo ?? null,
    icone: g.icone ?? 'alvo',
    cor: g.cor ?? GOAL_CORES[0].valor,
    concluido: Boolean(g.concluido),
    created_at: g.created_at ?? now,
    categoria: g.categoria ?? 'Outros',
    tipo: g.tipo ?? 'financeiro',
    prioridade: g.prioridade ?? 'media',
    descricao: g.descricao ?? '',
    notas: g.notas ?? '',
    conta: g.conta ?? '',
    data_inicio: g.data_inicio ?? null,
    foto_base64: g.foto_base64 ?? null,
    estado: g.estado ?? 'ativo',
    lembrete_dias: g.lembrete_dias ?? null,
    recorrencia: g.recorrencia ?? 'nenhuma',
    updated_at: g.updated_at ?? g.created_at ?? now,
  }
}
function normalizeMovement(m: Partial<GoalMovement> & { id: string; goal_id: string }): GoalMovement {
  const valor = m.valor_cents ?? 0
  return {
    id: m.id,
    goal_id: m.goal_id,
    valor_cents: valor,
    nota: m.nota ?? '',
    created_at: m.created_at ?? new Date().toISOString(),
    tipo: m.tipo ?? (m.nota === 'Ajuste manual' ? 'ajuste' : valor >= 0 ? 'deposito' : 'levantamento'),
    autor: m.autor ?? '',
    updated_at: m.updated_at ?? m.created_at ?? new Date().toISOString(),
  }
}
function normalizePhase(p: Partial<GoalPhase> & { id: string; goal_id: string }): GoalPhase {
  const now = new Date().toISOString()
  return {
    id: p.id,
    goal_id: p.goal_id,
    titulo: p.titulo ?? '',
    descricao: p.descricao ?? '',
    estado: p.estado ?? 'por_iniciar',
    prazo: p.prazo ?? null,
    valor_cents: p.valor_cents ?? null,
    ordem: p.ordem ?? 0,
    created_at: p.created_at ?? now,
    updated_at: p.updated_at ?? p.created_at ?? now,
  }
}

function readLocal(userId: string): LocalData {
  try {
    const raw = window.localStorage.getItem(localKey(userId))
    if (!raw) return { ...EMPTY_LOCAL }
    const parsed = JSON.parse(raw) as Partial<LocalData>
    return {
      goals: (Array.isArray(parsed.goals) ? parsed.goals : []).map(normalizeGoal),
      movements: (Array.isArray(parsed.movements) ? parsed.movements : []).map(normalizeMovement),
      phases: (Array.isArray(parsed.phases) ? parsed.phases : []).map(normalizePhase),
      photos: Array.isArray(parsed.photos) ? parsed.photos : [],
    }
  } catch {
    return { ...EMPTY_LOCAL }
  }
}
function writeLocal(userId: string, data: LocalData): void {
  try {
    window.localStorage.setItem(localKey(userId), JSON.stringify(data))
  } catch {
    // Sem espaço (fotos): a gravação no servidor continua a valer.
  }
}
function readTombstones(userId: string): Tombstones {
  try {
    const raw = window.localStorage.getItem(tombKey(userId))
    if (!raw) return { ...EMPTY_TOMB }
    const parsed = JSON.parse(raw) as string[] | Partial<Tombstones>
    if (Array.isArray(parsed)) return { ...EMPTY_TOMB, goals: parsed }
    return {
      goals: parsed.goals ?? [],
      movements: parsed.movements ?? [],
      phases: parsed.phases ?? [],
      photos: parsed.photos ?? [],
    }
  } catch {
    return { ...EMPTY_TOMB }
  }
}
function writeTombstones(userId: string, tomb: Tombstones): void {
  try {
    window.localStorage.setItem(tombKey(userId), JSON.stringify(tomb))
  } catch {
    /* ignora */
  }
}

/**
 * Pendentes: registos criados/editados neste dispositivo que o servidor
 * ainda não confirmou (offline/falha). Só estes podem subir numa
 * sincronização; cache antiga sem esta marca nunca ressuscita apagados.
 */
type Pending = Tombstones
function readPending(userId: string): Pending {
  try {
    const raw = window.localStorage.getItem(pendingKey(userId))
    if (!raw) return { ...EMPTY_TOMB }
    const parsed = JSON.parse(raw) as Partial<Pending>
    return {
      goals: parsed.goals ?? [],
      movements: parsed.movements ?? [],
      phases: parsed.phases ?? [],
      photos: parsed.photos ?? [],
    }
  } catch {
    return { ...EMPTY_TOMB }
  }
}
function writePending(userId: string, pending: Pending): void {
  try {
    window.localStorage.setItem(pendingKey(userId), JSON.stringify(pending))
  } catch {
    /* ignora */
  }
}
function markPending(userId: string, key: keyof Pending, ids: string[], on: boolean): void {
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

function rowToGoal(row: Record<string, unknown>): Goal {
  return normalizeGoal({
    id: String(row.id),
    nome: String(row.nome ?? ''),
    valor_alvo_cents: Number(row.valor_alvo_cents ?? 0),
    data_alvo: row.data_alvo ? String(row.data_alvo).slice(0, 10) : null,
    icone: String(row.icone ?? 'alvo'),
    cor: String(row.cor ?? GOAL_CORES[0].valor),
    concluido: Boolean(row.concluido),
    created_at: String(row.created_at ?? new Date().toISOString()),
    categoria: row.categoria ? String(row.categoria) : undefined,
    tipo: (row.tipo as GoalTipo) ?? undefined,
    prioridade: (row.prioridade as GoalPrioridade) ?? undefined,
    descricao: row.descricao ? String(row.descricao) : undefined,
    notas: row.notas ? String(row.notas) : undefined,
    conta: row.conta ? String(row.conta) : undefined,
    data_inicio: row.data_inicio ? String(row.data_inicio).slice(0, 10) : null,
    foto_base64: row.foto_base64 ? String(row.foto_base64) : null,
    estado: (row.estado as GoalEstado) ?? undefined,
    lembrete_dias: row.lembrete_dias === null || row.lembrete_dias === undefined ? null : Number(row.lembrete_dias),
    recorrencia: (row.recorrencia as GoalRecorrencia) ?? undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  })
}
function goalToRow(userId: string, g: Goal): Record<string, unknown> {
  return {
    id: g.id, user_id: userId, nome: g.nome, valor_alvo_cents: g.valor_alvo_cents,
    data_alvo: g.data_alvo, icone: g.icone, cor: g.cor, concluido: g.concluido,
    created_at: g.created_at, categoria: g.categoria, tipo: g.tipo, prioridade: g.prioridade,
    descricao: g.descricao, notas: g.notas, conta: g.conta, data_inicio: g.data_inicio,
    foto_base64: g.foto_base64, estado: g.estado, lembrete_dias: g.lembrete_dias,
    recorrencia: g.recorrencia, updated_at: g.updated_at,
  }
}
function goalToLegacyRow(userId: string, g: Goal): Record<string, unknown> {
  return {
    id: g.id, user_id: userId, nome: g.nome,
    valor_alvo_cents: Math.max(1, g.valor_alvo_cents),
    data_alvo: g.data_alvo, icone: g.icone, cor: g.cor, concluido: g.concluido,
    created_at: g.created_at,
  }
}
function rowToMovement(row: Record<string, unknown>): GoalMovement {
  return normalizeMovement({
    id: String(row.id), goal_id: String(row.goal_id),
    valor_cents: Number(row.valor_cents ?? 0), nota: String(row.nota ?? ''),
    created_at: String(row.created_at ?? new Date().toISOString()),
    tipo: (row.tipo as MovementTipo) ?? undefined,
    autor: row.autor ? String(row.autor) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  })
}
function movementToRow(userId: string, m: GoalMovement): Record<string, unknown> {
  return {
    id: m.id, goal_id: m.goal_id, user_id: userId, valor_cents: m.valor_cents,
    nota: m.nota, created_at: m.created_at, tipo: m.tipo, autor: m.autor,
    updated_at: m.updated_at,
  }
}
function movementToLegacyRow(userId: string, m: GoalMovement): Record<string, unknown> {
  return {
    id: m.id, goal_id: m.goal_id, user_id: userId, valor_cents: m.valor_cents,
    nota: m.nota, created_at: m.created_at,
  }
}
function rowToPhase(row: Record<string, unknown>): GoalPhase {
  return normalizePhase({
    id: String(row.id), goal_id: String(row.goal_id), titulo: String(row.titulo ?? ''),
    descricao: String(row.descricao ?? ''), estado: (row.estado as PhaseEstado) ?? undefined,
    prazo: row.prazo ? String(row.prazo).slice(0, 10) : null,
    valor_cents: row.valor_cents === null || row.valor_cents === undefined ? null : Number(row.valor_cents),
    ordem: Number(row.ordem ?? 0),
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  })
}
function phaseToRow(userId: string, p: GoalPhase): Record<string, unknown> {
  return {
    id: p.id, goal_id: p.goal_id, user_id: userId, titulo: p.titulo, descricao: p.descricao,
    estado: p.estado, prazo: p.prazo, valor_cents: p.valor_cents, ordem: p.ordem,
    created_at: p.created_at, updated_at: p.updated_at,
  }
}
function rowToPhoto(row: Record<string, unknown>): GoalPhoto {
  return {
    id: String(row.id), goal_id: String(row.goal_id),
    foto_base64: String(row.foto_base64 ?? ''), nota: String(row.nota ?? ''),
    created_at: String(row.created_at ?? new Date().toISOString()),
  }
}
function photoToRow(userId: string, p: GoalPhoto): Record<string, unknown> {
  return {
    id: p.id, goal_id: p.goal_id, user_id: userId, foto_base64: p.foto_base64,
    nota: p.nota, created_at: p.created_at,
  }
}

/**
 * Junta servidor + local com o servidor como fonte de verdade:
 * registo local ausente do servidor e sem marca de pendente foi
 * apagado (neste ou noutro dispositivo) e sai da cache, sem subir.
 * Só pendentes (criados/editados offline, nunca confirmados) sobem;
 * edição concorrente resolve-se por updated_at (última escrita ganha).
 */
function mergeById<T extends { id: string; updated_at?: string; created_at: string }>(
  server: T[],
  local: T[],
  tomb: string[],
  pending: string[],
): { merged: T[]; toSync: T[]; conflicts: string[] } {
  const { merged, toPush, conflicts } = reconcile(server, local, pending, tomb, (serverItem, localItem, winner) =>
    // Preserva extras locais que um servidor antigo ainda não conhece;
    // nos campos do servidor, quem ganha manda.
    winner === 'local' ? { ...serverItem, ...localItem } : { ...localItem, ...serverItem },
  )
  return { merged: byCreated(merged), toSync: toPush, conflicts }
}

const GOAL_COLS =
  'id, nome, valor_alvo_cents, data_alvo, icone, cor, concluido, created_at, categoria, tipo, prioridade, descricao, notas, conta, data_inicio, foto_base64, estado, lembrete_dias, recorrencia, updated_at'
const GOAL_COLS_LEGACY = 'id, nome, valor_alvo_cents, data_alvo, icone, cor, concluido, created_at'
const MOV_COLS = 'id, goal_id, valor_cents, nota, created_at, tipo, autor, updated_at'
const MOV_COLS_LEGACY = 'id, goal_id, valor_cents, nota, created_at'

/**
 * Lê objetivos/movimentos/fases/fotos. O servidor é a fonte de verdade
 * (com recuo para as colunas antigas enquanto o SQL novo não for
 * executado): cache local ausente do servidor e sem marca de pendente
 * foi apagada noutro dispositivo e desaparece daqui, sem voltar a
 * subir. Só pendentes (criados/editados offline) sincronizam por
 * upsert; apagamentos pendentes aplicam-se. Sem fingir servidor:
 * localOnly/schemaPending dizem a verdade à interface.
 */
export async function fetchGoals(user: User): Promise<GoalsState> {
  const local = readLocal(user.id)
  const tomb = readTombstones(user.id)
  const localFiltrado: LocalData = {
    goals: byCreated(local.goals.filter((g) => !tomb.goals.includes(g.id))),
    movements: byCreated(local.movements.filter((m) => !tomb.goals.includes(m.goal_id) && !tomb.movements.includes(m.id))),
    phases: byCreated(local.phases.filter((p) => !tomb.goals.includes(p.goal_id) && !tomb.phases.includes(p.id))),
    photos: byCreated(local.photos.filter((p) => !tomb.goals.includes(p.goal_id) && !tomb.photos.includes(p.id))),
  }
  try {
    let schemaPending = false
    let goalsRes: { data: unknown; error: unknown } =
      await supabase.from('goals').select(GOAL_COLS).eq('user_id', user.id)
    if (goalsRes.error) {
      schemaPending = true
      goalsRes = await supabase.from('goals').select(GOAL_COLS_LEGACY).eq('user_id', user.id)
    }
    if (goalsRes.error || !goalsRes.data) {
      return { ...localFiltrado, localOnly: true, schemaPending }
    }
    let movRes: { data: unknown; error: unknown } =
      await supabase.from('goal_movements').select(MOV_COLS).eq('user_id', user.id)
    if (movRes.error) {
      schemaPending = true
      movRes = await supabase.from('goal_movements').select(MOV_COLS_LEGACY).eq('user_id', user.id)
    }
    const phasesRes = await supabase
      .from('goal_phases')
      .select('id, goal_id, titulo, descricao, estado, prazo, valor_cents, ordem, created_at, updated_at')
      .eq('user_id', user.id)
    const photosRes = await supabase
      .from('goal_photos')
      .select('id, goal_id, foto_base64, nota, created_at')
      .eq('user_id', user.id)
    if (phasesRes.error || photosRes.error) schemaPending = true

    const serverGoals = (goalsRes.data as unknown as Record<string, unknown>[]).map(rowToGoal)
    const serverMovs = movRes.data
      ? (movRes.data as unknown as Record<string, unknown>[]).map(rowToMovement)
      : []
    const serverPhases = phasesRes.data
      ? (phasesRes.data as unknown as Record<string, unknown>[]).map(rowToPhase)
      : []
    const serverPhotos = photosRes.data
      ? (photosRes.data as unknown as Record<string, unknown>[]).map(rowToPhoto)
      : []

    // Apagamentos pendentes no servidor.
    const remainingTomb: Tombstones = { ...EMPTY_TOMB }
    const del = async (table: string, ids: string[], key: keyof Tombstones) => {
      if (ids.length === 0) return
      const { error } = await supabase.from(table).delete().in('id', ids).eq('user_id', user.id).select('id')
      if (error) remainingTomb[key] = ids
    }
    await del('goals', tomb.goals.filter((id) => serverGoals.some((g) => g.id === id)), 'goals')
    await del('goal_movements', tomb.movements, 'movements')
    if (!phasesRes.error) await del('goal_phases', tomb.phases, 'phases')
    else remainingTomb.phases = tomb.phases
    if (!photosRes.error) await del('goal_photos', tomb.photos, 'photos')
    else remainingTomb.photos = tomb.photos
    writeTombstones(user.id, remainingTomb)

    // Servidor = fonte de verdade. Cache local sem marca de pendente
    // que já não exista no servidor foi apagada noutro dispositivo:
    // sai da cache e nunca volta a subir (bug de 2026-12-14).
    const pending = readPending(user.id)
    const g = mergeById(serverGoals, localFiltrado.goals, tomb.goals, pending.goals)
    const goalIds = new Set(g.merged.map((x) => x.id))
    const m = mergeById(
      serverMovs,
      localFiltrado.movements.filter((x) => goalIds.has(x.goal_id)),
      tomb.movements,
      pending.movements,
    )
    // Tabela de fases/fotos ilegível (SQL por executar): a ausência no
    // servidor não é prova de apagamento — mantém o local como pendente.
    const localPhases = localFiltrado.phases.filter((x) => goalIds.has(x.goal_id))
    const localPhotos = localFiltrado.photos.filter((x) => goalIds.has(x.goal_id))
    const p = phasesRes.error
      ? { merged: byCreated(localPhases), toSync: [] as GoalPhase[], conflicts: [] as string[] }
      : mergeById(serverPhases, localPhases, tomb.phases, pending.phases)
    const f = photosRes.error
      ? { merged: byCreated(localPhotos), toSync: [] as GoalPhoto[], conflicts: [] as string[] }
      : mergeById(serverPhotos, localPhotos, tomb.photos, pending.photos)

    // Sobe apenas pendentes, um a um com escrita confirmada e
    // condicional: se outro dispositivo editou/apagou entretanto, o
    // servidor ganha e a cópia local é corrigida já. Quem falhar por
    // rede continua pendente; quem confirmar perde a marca.
    const stillPending: Pending = {
      goals: [],
      movements: [],
      phases: phasesRes.error ? p.merged.map((x) => x.id) : [],
      photos: photosRes.error ? f.merged.map((x) => x.id) : [],
    }
    const conflitoIds: string[] = [...g.conflicts, ...m.conflicts, ...p.conflicts, ...f.conflicts]
    const goalsFinais = new Map(g.merged.map((x) => [x.id, x]))
    const movsFinais = new Map(m.merged.map((x) => [x.id, x]))
    const fasesFinais = new Map(p.merged.map((x) => [x.id, x]))
    const fotosFinais = new Map(f.merged.map((x) => [x.id, x]))

    for (const goal of g.toSync) {
      let res = await confirmedWrite('goals', goalToRow(user.id, goal), user.id, {
        antesDe: goal.updated_at,
      })
      if (res.estado === 'erro') {
        // Colunas novas ainda por criar: grava a linha antiga, mas os
        // detalhes novos ficam pendentes (sem fingir confirmação total).
        const legacy = await confirmedWrite('goals', goalToLegacyRow(user.id, goal), user.id, {
          antesDe: goal.updated_at,
        })
        if (legacy.estado === 'ok') {
          schemaPending = true
          stillPending.goals.push(goal.id)
          continue
        }
        res = legacy
      }
      if (res.estado === 'ok') goalsFinais.set(goal.id, { ...goal, ...rowToGoal(res.linha) })
      else if (res.estado === 'conflito') { conflitoIds.push(goal.id); goalsFinais.set(goal.id, rowToGoal(res.linha)) }
      else if (res.estado === 'apagado') { conflitoIds.push(goal.id); goalsFinais.delete(goal.id) }
      else stillPending.goals.push(goal.id)
    }
    for (const mov of m.toSync) {
      if (!goalsFinais.has(mov.goal_id)) continue // objetivo apagado: movimento não ressuscita
      let res = await confirmedWrite('goal_movements', movementToRow(user.id, mov), user.id, {
        antesDe: mov.updated_at,
      })
      if (res.estado === 'erro') {
        const legacy = await confirmedWrite('goal_movements', movementToLegacyRow(user.id, mov), user.id, {
          antesDe: mov.updated_at,
        })
        if (legacy.estado === 'ok') {
          schemaPending = true
          stillPending.movements.push(mov.id)
          continue
        }
        res = legacy
      }
      if (res.estado === 'ok') movsFinais.set(mov.id, { ...mov, ...rowToMovement(res.linha) })
      else if (res.estado === 'conflito') { conflitoIds.push(mov.id); movsFinais.set(mov.id, rowToMovement(res.linha)) }
      else if (res.estado === 'apagado') { conflitoIds.push(mov.id); movsFinais.delete(mov.id) }
      else stillPending.movements.push(mov.id)
    }
    if (!phasesRes.error) {
      for (const fase of p.toSync) {
        if (!goalsFinais.has(fase.goal_id)) continue
        const res = await confirmedWrite('goal_phases', phaseToRow(user.id, fase), user.id, {
          antesDe: fase.updated_at,
        })
        if (res.estado === 'ok') fasesFinais.set(fase.id, { ...fase, ...rowToPhase(res.linha) })
        else if (res.estado === 'conflito') { conflitoIds.push(fase.id); fasesFinais.set(fase.id, rowToPhase(res.linha)) }
        else if (res.estado === 'apagado') { conflitoIds.push(fase.id); fasesFinais.delete(fase.id) }
        else stillPending.phases.push(fase.id)
      }
    }
    if (!photosRes.error) {
      for (const foto of f.toSync) {
        if (!goalsFinais.has(foto.goal_id)) continue
        const res = await confirmedWrite('goal_photos', photoToRow(user.id, foto), user.id, {
          antesDe: foto.created_at,
        })
        if (res.estado === 'ok') fotosFinais.set(foto.id, rowToPhoto(res.linha))
        else if (res.estado === 'conflito') { conflitoIds.push(foto.id); fotosFinais.set(foto.id, rowToPhoto(res.linha)) }
        else if (res.estado === 'apagado') { conflitoIds.push(foto.id); fotosFinais.delete(foto.id) }
        else stillPending.photos.push(foto.id)
      }
    }
    writePending(user.id, stillPending)

    const goalIdsFinais = new Set(goalsFinais.keys())
    const merged: LocalData = {
      goals: byCreated([...goalsFinais.values()]),
      movements: byCreated([...movsFinais.values()].filter((x) => goalIdsFinais.has(x.goal_id))),
      phases: byCreated([...fasesFinais.values()].filter((x) => goalIdsFinais.has(x.goal_id))),
      photos: byCreated([...fotosFinais.values()].filter((x) => goalIdsFinais.has(x.goal_id))),
    }
    // Servidor antigo sem colunas novas: os detalhes que só existem
    // neste dispositivo não são apagados pelos valores por omissão
    // da leitura antiga — ficam pendentes até o SQL ser executado.
    if (schemaPending) {
      const locais = new Map(localFiltrado.goals.map((x) => [x.id, x]))
      merged.goals = merged.goals.map((goal) => {
        const loc = locais.get(goal.id)
        if (!loc) return goal
        return {
          ...goal, categoria: loc.categoria, tipo: loc.tipo, prioridade: loc.prioridade,
          descricao: loc.descricao, notas: loc.notas, conta: loc.conta,
          data_inicio: loc.data_inicio, foto_base64: loc.foto_base64, estado: loc.estado,
          lembrete_dias: loc.lembrete_dias, recorrencia: loc.recorrencia,
        }
      })
      const movLocais = new Map(localFiltrado.movements.map((x) => [x.id, x]))
      merged.movements = merged.movements.map((mov) => {
        const loc = movLocais.get(mov.id)
        return loc ? { ...mov, tipo: loc.tipo, autor: loc.autor } : mov
      })
    }
    writeLocal(user.id, merged)
    return {
      ...merged,
      localOnly:
        !schemaPending &&
        stillPending.goals.length + stillPending.movements.length +
          stillPending.phases.length + stillPending.photos.length >
          0,
      schemaPending,
      conflito:
        conflitoIds.length > 0
          ? 'Uma alteração deste dispositivo foi substituída por uma versão mais recente de outro dispositivo.'
          : undefined,
    }
  } catch {
    return { ...localFiltrado, localOnly: true, schemaPending: false }
  }
}

function withConcluido(data: LocalData): LocalData {
  return {
    ...data,
    goals: data.goals.map((g) => ({ ...g, concluido: isConcluido(g, data.movements, data.phases) })),
  }
}

interface PushOutcome {
  ok: boolean
  conflito?: string
  /** Dados corrigidos pela versão do servidor (conflito/apagado). */
  data?: LocalData
}

/**
 * Grava um objetivo com confirmação do Supabase e controlo de
 * conflitos: editar a partir de cópia antiga não sobrescreve edição
 * mais recente de outro dispositivo; objetivo apagado entretanto não
 * ressuscita. Sem confirmação total fica pendente (localOnly).
 */
async function pushGoal(
  user: User,
  goal: Goal,
  base: Goal | undefined,
  data: LocalData,
): Promise<PushOutcome> {
  const eraPendente = readPending(user.id).goals.includes(goal.id)
  const opcoes = base && !eraPendente
    ? { baseUpdatedAt: base.updated_at }
    : base
      ? { antesDe: goal.updated_at }
      : {}
  let res: WriteResult = await confirmedWrite('goals', goalToRow(user.id, goal), user.id, opcoes)
  if (res.estado === 'erro') {
    const legacy = await confirmedWrite('goals', goalToLegacyRow(user.id, goal), user.id, opcoes)
    if (legacy.estado === 'ok') {
      // Linha antiga gravada, detalhes novos por confirmar: pendente.
      markPending(user.id, 'goals', [goal.id], true)
      return { ok: false }
    }
    res = legacy
  }
  if (res.estado === 'ok') {
    markPending(user.id, 'goals', [goal.id], false)
    return { ok: true }
  }
  if (res.estado === 'conflito') {
    markPending(user.id, 'goals', [goal.id], false)
    const doServidor = rowToGoal(res.linha)
    return {
      ok: true,
      conflito:
        'Este objetivo foi alterado noutro dispositivo entretanto. Ficou a versão mais recente; a tua alteração não foi guardada.',
      data: { ...data, goals: data.goals.map((g) => (g.id === goal.id ? doServidor : g)) },
    }
  }
  if (res.estado === 'apagado') {
    markPending(user.id, 'goals', [goal.id], false)
    return {
      ok: true,
      conflito: 'Este objetivo foi apagado noutro dispositivo. A eliminação ficou.',
      data: {
        goals: data.goals.filter((g) => g.id !== goal.id),
        movements: data.movements.filter((m) => m.goal_id !== goal.id),
        phases: data.phases.filter((x) => x.goal_id !== goal.id),
        photos: data.photos.filter((x) => x.goal_id !== goal.id),
      },
    }
  }
  markPending(user.id, 'goals', [goal.id], true)
  return { ok: false }
}

async function pushMovement(
  user: User,
  m: GoalMovement,
  base: GoalMovement | undefined,
  data: LocalData,
): Promise<PushOutcome> {
  const eraPendente = readPending(user.id).movements.includes(m.id)
  const opcoes = base && !eraPendente
    ? { baseUpdatedAt: base.updated_at }
    : base
      ? { antesDe: m.updated_at }
      : {}
  let res: WriteResult = await confirmedWrite('goal_movements', movementToRow(user.id, m), user.id, opcoes)
  if (res.estado === 'erro') {
    const legacy = await confirmedWrite('goal_movements', movementToLegacyRow(user.id, m), user.id, opcoes)
    if (legacy.estado === 'ok') {
      markPending(user.id, 'movements', [m.id], true)
      return { ok: false }
    }
    res = legacy
  }
  if (res.estado === 'ok') {
    markPending(user.id, 'movements', [m.id], false)
    return { ok: true }
  }
  if (res.estado === 'conflito') {
    markPending(user.id, 'movements', [m.id], false)
    const doServidor = rowToMovement(res.linha)
    return {
      ok: true,
      conflito:
        'Este movimento foi alterado noutro dispositivo entretanto. Ficou a versão mais recente; a tua alteração não foi guardada.',
      data: { ...data, movements: data.movements.map((x) => (x.id === m.id ? doServidor : x)) },
    }
  }
  if (res.estado === 'apagado') {
    markPending(user.id, 'movements', [m.id], false)
    return {
      ok: true,
      conflito: 'Este movimento foi apagado noutro dispositivo. A eliminação ficou.',
      data: { ...data, movements: data.movements.filter((x) => x.id !== m.id) },
    }
  }
  markPending(user.id, 'movements', [m.id], true)
  return { ok: false }
}

/** Guarda o estado localmente e só dá como guardado com confirmação do Supabase. */
async function persist(
  user: User,
  data: LocalData,
  sync: (schemaPending: { value: boolean }) => Promise<PushOutcome>,
  previous: GoalsState,
): Promise<GoalsState> {
  const ordenarTudo = (d: LocalData): LocalData =>
    withConcluido({
      goals: byCreated(d.goals),
      movements: byCreated(d.movements),
      phases: byCreated(d.phases),
      photos: byCreated(d.photos),
    })
  const final = ordenarTudo(data)
  writeLocal(user.id, final)
  const schemaPending = { value: previous.schemaPending }
  try {
    const outcome = await sync(schemaPending)
    const corrigido = outcome.data ? ordenarTudo(outcome.data) : final
    if (outcome.data) writeLocal(user.id, corrigido)
    return {
      ...corrigido,
      localOnly: !outcome.ok,
      schemaPending: schemaPending.value,
      conflito: outcome.conflito,
    }
  } catch {
    return { ...final, localOnly: true, schemaPending: schemaPending.value }
  }
}

export async function saveGoal(
  user: User,
  goal: Goal,
  state: GoalsState,
  extras?: { movimento?: GoalMovement | null; fasesNovas?: GoalPhase[] },
): Promise<GoalsState> {
  const now = new Date().toISOString()
  const goalFinal = { ...goal, updated_at: now }
  const base = state.goals.find((g) => g.id === goal.id)
  // Pendente até o servidor confirmar; se a gravação falhar (offline),
  // é esta marca que o faz subir na próxima sincronização.
  markPending(user.id, 'goals', [goal.id], true)
  if (extras?.movimento) markPending(user.id, 'movements', [extras.movimento.id], true)
  if (extras?.fasesNovas?.length) markPending(user.id, 'phases', extras.fasesNovas.map((p) => p.id), true)
  const movements = extras?.movimento
    ? [...state.movements.filter((m) => m.id !== extras.movimento!.id), extras.movimento]
    : state.movements
  const phases = extras?.fasesNovas?.length
    ? [...state.phases, ...extras.fasesNovas]
    : state.phases
  const data: LocalData = {
    goals: [...state.goals.filter((g) => g.id !== goal.id), goalFinal],
    movements,
    phases,
    photos: state.photos,
  }
  return persist(user, data, async (sp) => {
    const final = withConcluido(data).goals.find((g) => g.id === goal.id)!
    const outcome = await pushGoal(user, final, base, data)
    let dados = outcome.data ?? data
    let ok = outcome.ok
    // Objetivo apagado noutro dispositivo: extras não ressuscitam nada.
    const apagado = !dados.goals.some((g) => g.id === goal.id)
    if (!apagado && extras?.movimento) {
      const movOutcome = await pushMovement(user, extras.movimento, undefined, dados)
      ok = movOutcome.ok && ok
      if (movOutcome.data) dados = movOutcome.data
      if (movOutcome.conflito && !outcome.conflito) outcome.conflito = movOutcome.conflito
    }
    if (!apagado && extras?.fasesNovas?.length) {
      for (const fase of extras.fasesNovas) {
        const res = await confirmedWrite('goal_phases', phaseToRow(user.id, fase), user.id)
        markPending(user.id, 'phases', [fase.id], res.estado === 'erro')
        if (res.estado === 'erro') { sp.value = true; ok = false }
      }
    }
    return { ok, conflito: outcome.conflito, data: dados }
  }, state)
}

export async function addMovement(user: User, movimento: GoalMovement, state: GoalsState): Promise<GoalsState> {
  return saveMovement(user, movimento, state)
}

export async function saveMovement(user: User, movimento: GoalMovement, state: GoalsState): Promise<GoalsState> {
  const mFinal = { ...movimento, updated_at: new Date().toISOString() }
  const base = state.movements.find((m) => m.id === mFinal.id)
  markPending(user.id, 'movements', [mFinal.id], true)
  const data: LocalData = {
    goals: state.goals,
    movements: [...state.movements.filter((m) => m.id !== mFinal.id), mFinal],
    phases: state.phases,
    photos: state.photos,
  }
  // Nota: não se regrava o objetivo aqui — o «concluído» é derivado
  // dos movimentos e regravar uma cópia antiga do objetivo podia
  // sobrescrever uma edição feita noutro dispositivo (regra 2/6).
  return persist(user, data, () => pushMovement(user, mFinal, base, data), state)
}

export async function deleteMovement(user: User, id: string, state: GoalsState): Promise<GoalsState> {
  markPending(user.id, 'movements', [id], false)
  const data: LocalData = { ...state, movements: state.movements.filter((m) => m.id !== id) }
  return persist(user, data, async () => {
    const confirmado = await confirmedDelete('goal_movements', id, user.id)
    if (!confirmado) {
      const tomb = readTombstones(user.id)
      writeTombstones(user.id, { ...tomb, movements: [...new Set([...tomb.movements, id])] })
    }
    return { ok: confirmado }
  }, state)
}

export async function savePhase(user: User, phase: GoalPhase, state: GoalsState): Promise<GoalsState> {
  const pFinal = { ...phase, updated_at: new Date().toISOString() }
  const base = state.phases.find((p) => p.id === pFinal.id)
  const eraPendente = readPending(user.id).phases.includes(pFinal.id)
  markPending(user.id, 'phases', [pFinal.id], true)
  const data: LocalData = {
    goals: state.goals,
    movements: state.movements,
    phases: [...state.phases.filter((p) => p.id !== pFinal.id), pFinal],
    photos: state.photos,
  }
  return persist(user, data, async (sp) => {
    const opcoes = base && !eraPendente
      ? { baseUpdatedAt: base.updated_at }
      : base
        ? { antesDe: pFinal.updated_at }
        : {}
    const res = await confirmedWrite('goal_phases', phaseToRow(user.id, pFinal), user.id, opcoes)
    if (res.estado === 'ok') {
      markPending(user.id, 'phases', [pFinal.id], false)
      return { ok: true }
    }
    if (res.estado === 'conflito') {
      markPending(user.id, 'phases', [pFinal.id], false)
      const doServidor = rowToPhase(res.linha)
      return {
        ok: true,
        conflito:
          'Esta etapa foi alterada noutro dispositivo entretanto. Ficou a versão mais recente; a tua alteração não foi guardada.',
        data: { ...data, phases: data.phases.map((x) => (x.id === pFinal.id ? doServidor : x)) },
      }
    }
    if (res.estado === 'apagado') {
      markPending(user.id, 'phases', [pFinal.id], false)
      return {
        ok: true,
        conflito: 'Esta etapa foi apagada noutro dispositivo. A eliminação ficou.',
        data: { ...data, phases: data.phases.filter((x) => x.id !== pFinal.id) },
      }
    }
    sp.value = true
    return { ok: false } // fica pendente neste dispositivo até o servidor confirmar
  }, state)
}

export async function deletePhase(user: User, id: string, state: GoalsState): Promise<GoalsState> {
  markPending(user.id, 'phases', [id], false)
  const data: LocalData = { ...state, phases: state.phases.filter((p) => p.id !== id) }
  return persist(user, data, async (sp) => {
    const confirmado = await confirmedDelete('goal_phases', id, user.id)
    if (!confirmado) {
      sp.value = true
      const tomb = readTombstones(user.id)
      writeTombstones(user.id, { ...tomb, phases: [...new Set([...tomb.phases, id])] })
    }
    return { ok: confirmado }
  }, state)
}

export async function addPhoto(user: User, photo: GoalPhoto, state: GoalsState): Promise<GoalsState> {
  markPending(user.id, 'photos', [photo.id], true)
  const data: LocalData = { ...state, photos: [...state.photos, photo] }
  return persist(user, data, async (sp) => {
    const res = await confirmedWrite('goal_photos', photoToRow(user.id, photo), user.id)
    if (res.estado === 'ok' || res.estado === 'conflito') {
      markPending(user.id, 'photos', [photo.id], false)
      return { ok: true }
    }
    sp.value = true
    return { ok: false }
  }, state)
}

export async function deletePhoto(user: User, id: string, state: GoalsState): Promise<GoalsState> {
  markPending(user.id, 'photos', [id], false)
  const data: LocalData = { ...state, photos: state.photos.filter((p) => p.id !== id) }
  return persist(user, data, async (sp) => {
    const confirmado = await confirmedDelete('goal_photos', id, user.id)
    if (!confirmado) {
      sp.value = true
      const tomb = readTombstones(user.id)
      writeTombstones(user.id, { ...tomb, photos: [...new Set([...tomb.photos, id])] })
    }
    return { ok: confirmado }
  }, state)
}

export async function deleteGoal(user: User, id: string, state: GoalsState): Promise<GoalsState> {
  // Apagar é definitivo: perde qualquer marca de pendente (dele e dos
  // filhos) para nada voltar a subir; no servidor, o cascade apaga
  // movimentos/fases/fotos e os outros dispositivos limpam a cache
  // na próxima sincronização.
  markPending(user.id, 'goals', [id], false)
  markPending(user.id, 'movements', state.movements.filter((m) => m.goal_id === id).map((m) => m.id), false)
  markPending(user.id, 'phases', state.phases.filter((p) => p.goal_id === id).map((p) => p.id), false)
  markPending(user.id, 'photos', state.photos.filter((p) => p.goal_id === id).map((p) => p.id), false)
  const data: LocalData = {
    goals: state.goals.filter((g) => g.id !== id),
    movements: state.movements.filter((m) => m.goal_id !== id),
    phases: state.phases.filter((p) => p.goal_id !== id),
    photos: state.photos.filter((p) => p.goal_id !== id),
  }
  return persist(user, data, async () => {
    const confirmado = await confirmedDelete('goals', id, user.id)
    if (!confirmado) {
      const tomb = readTombstones(user.id)
      writeTombstones(user.id, { ...tomb, goals: [...new Set([...tomb.goals, id])] })
    }
    return { ok: confirmado }
  }, state)
}

export function novoMovimento(
  goalId: string,
  valorCents: number,
  nota: string,
  tipo: MovementTipo = valorCents >= 0 ? 'deposito' : 'levantamento',
  autor = '',
): GoalMovement {
  const now = new Date().toISOString()
  return {
    id: novoId(), goal_id: goalId, valor_cents: valorCents, nota: nota.trim(),
    created_at: now, tipo, autor, updated_at: now,
  }
}

export function novaFase(goalId: string, titulo: string, ordem: number): GoalPhase {
  const now = new Date().toISOString()
  return {
    id: novoId(), goal_id: goalId, titulo, descricao: '', estado: 'por_iniciar',
    prazo: null, valor_cents: null, ordem, created_at: now, updated_at: now,
  }
}

export function novoObjetivo(parcial: Partial<Goal> & { nome: string }): Goal {
  const now = new Date().toISOString()
  return normalizeGoal({
    id: novoId(), created_at: now, updated_at: now,
    data_inicio: now.slice(0, 10), ...parcial,
  })
}
