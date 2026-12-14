import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type CalTipo = 'evento' | 'tarefa' | 'aniversario'

export interface CalEvent {
  id: string
  tipo: CalTipo
  titulo: string
  detalhes: string
  /** ISO com hora (início). Em todo o dia/aniversário, meia-noite local. */
  data_inicio: string
  /** ISO com hora (fim). */
  data_fim: string
  todo_dia: boolean
  cor: string
  /** Minutos antes do início; null = sem notificação. */
  notificacao_minutos: number | null
  concluida: boolean
}

export interface Feriado {
  /** YYYY-MM-DD local */
  data: string
  nome: string
}

export const CORES: { nome: string; valor: string }[] = [
  { nome: 'Azul', valor: '#7aa5f8' },
  { nome: 'Verde-água', valor: '#5fb8a6' },
  { nome: 'Verde', valor: '#7fc97f' },
  { nome: 'Amarelo', valor: '#f2c94c' },
  { nome: 'Laranja', valor: '#f2994a' },
  { nome: 'Vermelho', valor: '#eb5757' },
  { nome: 'Rosa', valor: '#f2a7c3' },
  { nome: 'Roxo', valor: '#bb8ff2' },
]

export const COR_PADRAO: Record<CalTipo, string> = {
  evento: '#7aa5f8',
  tarefa: '#7aa5f8',
  aniversario: '#7fc97f',
}

export const COR_FERIADO = '#5fb8a6'

/* ================= Feriados de Portugal ================= */

/** Domingo de Páscoa (algoritmo gregoriano anónimo/Computus). */
function pascoa(ano: number): Date {
  const a = ano % 19
  const b = Math.floor(ano / 100)
  const c = ano % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31) // 3=março, 4=abril
  const dia = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(ano, mes - 1, dia)
}

export function chaveDia(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function somarDias(d: Date, dias: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dias)
}

/** Feriados nacionais de Portugal (fixos + móveis) de um ano. */
export function feriadosDoAno(ano: number): Feriado[] {
  const fixos: [number, number, string][] = [
    [0, 1, 'Ano Novo'],
    [3, 25, 'Dia da Liberdade'],
    [4, 1, 'Dia do Trabalhador'],
    [5, 10, 'Dia de Portugal'],
    [7, 15, 'Assunção de Nossa Senhora'],
    [9, 5, 'Implantação da República'],
    [10, 1, 'Dia de Todos os Santos'],
    [11, 1, 'Restauração da Independência'],
    [11, 8, 'Imaculada Conceição'],
    [11, 24, 'Véspera de Natal'],
    [11, 25, 'Natal'],
    [11, 31, 'Véspera de Ano Novo'],
  ]
  const lista: Feriado[] = fixos.map(([mes, dia, nome]) => ({
    data: chaveDia(new Date(ano, mes, dia)),
    nome,
  }))
  const p = pascoa(ano)
  lista.push(
    { data: chaveDia(somarDias(p, -47)), nome: 'Carnaval (Entrudo)' },
    { data: chaveDia(somarDias(p, -2)), nome: 'Sexta-Feira Santa' },
    { data: chaveDia(p), nome: 'Páscoa' },
    { data: chaveDia(somarDias(p, 60)), nome: 'Corpo de Deus' },
  )
  return lista.sort((x, y) => x.data.localeCompare(y.data))
}

/** Feriados entre duas datas (inclusive), cobrindo os anos necessários. */
export function feriadosEntre(inicio: Date, fim: Date): Feriado[] {
  const out: Feriado[] = []
  for (let ano = inicio.getFullYear(); ano <= fim.getFullYear(); ano++) {
    for (const f of feriadosDoAno(ano)) {
      if (f.data >= chaveDia(inicio) && f.data <= chaveDia(fim)) out.push(f)
    }
  }
  return out
}

/* ================= Persistência (Supabase + fallback local) ================= */

function localKey(userId: string): string {
  return `aplicativo-2-0:calendario:${userId}`
}
function tombKey(userId: string): string {
  return `aplicativo-2-0:calendario-apagados:${userId}`
}

function readLocal(userId: string): CalEvent[] {
  try {
    const raw = window.localStorage.getItem(localKey(userId))
    if (!raw) return []
    const parsed = JSON.parse(raw) as CalEvent[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocal(userId: string, events: CalEvent[]): void {
  try {
    window.localStorage.setItem(localKey(userId), JSON.stringify(events))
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

function ordenar(events: CalEvent[]): CalEvent[] {
  return [...events].sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
}

function rowToEvent(row: Record<string, unknown>): CalEvent {
  return {
    id: String(row.id),
    tipo: (row.tipo as CalTipo) ?? 'evento',
    titulo: String(row.titulo ?? ''),
    detalhes: String(row.detalhes ?? ''),
    data_inicio: String(row.data_inicio),
    data_fim: String(row.data_fim ?? row.data_inicio),
    todo_dia: Boolean(row.todo_dia),
    cor: String(row.cor ?? COR_PADRAO.evento),
    notificacao_minutos:
      row.notificacao_minutos === null || row.notificacao_minutos === undefined
        ? null
        : Number(row.notificacao_minutos),
    concluida: Boolean(row.concluida),
  }
}

function eventToRow(userId: string, ev: CalEvent): Record<string, unknown> {
  return {
    id: ev.id,
    user_id: userId,
    tipo: ev.tipo,
    titulo: ev.titulo,
    detalhes: ev.detalhes,
    data_inicio: ev.data_inicio,
    data_fim: ev.data_fim,
    todo_dia: ev.todo_dia,
    cor: ev.cor,
    notificacao_minutos: ev.notificacao_minutos,
    concluida: ev.concluida,
  }
}

export interface EventsLookup {
  events: CalEvent[]
  /** true quando os dados estão só neste dispositivo (tabela por criar/sem ligação). */
  localOnly: boolean
}

/**
 * Lê os eventos do utilizador. Servidor primeiro; eventos criados offline
 * (fallback local) são sincronizados por upsert quando a tabela passa a
 * existir, e apagamentos pendentes são aplicados. Sem fingir servidor.
 */
export async function fetchEvents(user: User): Promise<EventsLookup> {
  const local = readLocal(user.id)
  const tombstones = readTombstones(user.id)
  try {
    const { data, error } = await supabase
      .from('calendar_events')
      .select(
        'id, tipo, titulo, detalhes, data_inicio, data_fim, todo_dia, cor, notificacao_minutos, concluida',
      )
      .eq('user_id', user.id)
      .order('data_inicio', { ascending: true })
    if (error || !data) {
      return { events: ordenar(local.filter((e) => !tombstones.includes(e.id))), localOnly: true }
    }

    const server = (data as Record<string, unknown>[]).map(rowToEvent)
    const serverIds = new Set(server.map((e) => e.id))

    // Apagamentos feitos offline: aplicar agora no servidor.
    const pendingDeletes = tombstones.filter((id) => serverIds.has(id))
    if (pendingDeletes.length > 0) {
      await supabase.from('calendar_events').delete().in('id', pendingDeletes).eq('user_id', user.id)
    }
    writeTombstones(user.id, [])

    // Eventos só locais (criados antes da tabela existir): sincronizar.
    const onlyLocal = local.filter((e) => !serverIds.has(e.id) && !tombstones.includes(e.id))
    if (onlyLocal.length > 0) {
      await supabase
        .from('calendar_events')
        .upsert(onlyLocal.map((e) => eventToRow(user.id, e)), { onConflict: 'id' })
    }

    const merged = ordenar([
      ...server.filter((e) => !tombstones.includes(e.id)),
      ...onlyLocal,
    ])
    writeLocal(user.id, merged)
    return { events: merged, localOnly: false }
  } catch {
    return { events: ordenar(local.filter((e) => !tombstones.includes(e.id))), localOnly: true }
  }
}

/** Guarda (cria ou atualiza) um evento. Devolve localOnly se só ficou no dispositivo. */
export async function saveEvent(
  user: User,
  ev: CalEvent,
  current: CalEvent[],
): Promise<{ events: CalEvent[]; localOnly: boolean }> {
  const next = ordenar([...current.filter((e) => e.id !== ev.id), ev])
  writeLocal(user.id, next)
  try {
    const { error } = await supabase
      .from('calendar_events')
      .upsert(eventToRow(user.id, ev), { onConflict: 'id' })
    return { events: next, localOnly: Boolean(error) }
  } catch {
    return { events: next, localOnly: true }
  }
}

/** Apaga um evento (com registo pendente se o servidor não responder). */
export async function deleteEvent(
  user: User,
  id: string,
  current: CalEvent[],
): Promise<{ events: CalEvent[]; localOnly: boolean }> {
  const next = current.filter((e) => e.id !== id)
  writeLocal(user.id, next)
  try {
    const { error } = await supabase
      .from('calendar_events')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)
    if (error) {
      writeTombstones(user.id, [...readTombstones(user.id), id])
      return { events: next, localOnly: true }
    }
    return { events: next, localOnly: false }
  } catch {
    writeTombstones(user.id, [...readTombstones(user.id), id])
    return { events: next, localOnly: true }
  }
}

export function novoId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}
