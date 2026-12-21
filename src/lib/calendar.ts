import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { reconcile } from './syncMerge'
import { confirmedDelete, confirmedWrite } from './confirmedWrite'

export type CalTipo = 'evento' | 'tarefa' | 'aniversario'

export interface CalEvent {
  id: string
  tipo: CalTipo
  titulo: string
  detalhes: string
  /** Local do evento (só leitura: vem do Google; na app vive nos detalhes, linha «Local: …»). */
  local?: string
  /** ISO com hora (início). Em todo o dia/aniversário, meia-noite local. */
  data_inicio: string
  /** ISO com hora (fim). */
  data_fim: string
  todo_dia: boolean
  cor: string
  /** Minutos antes do início; null = sem notificação. */
  notificacao_minutos: number | null
  concluida: boolean
  /** Id da cópia sincronizada no Google Calendar do próprio utilizador. */
  google_event_id?: string | null
  /** 'google' = veio do Google Calendar (só leitura); omisso = da app. */
  origem?: 'app' | 'google'
  /** Link para abrir no Google Calendar (só eventos de origem Google). */
  html_link?: string | null
  /** Última alteração (resolve edições concorrentes entre dispositivos). */
  updated_at?: string
  created_at?: string
}

export interface Feriado {
  /** YYYY-MM-DD local */
  data: string
  nome: string
}

export const CORES: { nome: string; valor: string }[] = [
  { nome: 'Azul', valor: '#a8c3e8' },
  { nome: 'Verde-água', valor: '#8fd0c2' },
  { nome: 'Verde', valor: '#a9d6a5' },
  { nome: 'Amarelo', valor: '#ecd28a' },
  { nome: 'Laranja', valor: '#f0b27a' },
  { nome: 'Vermelho', valor: '#eda49e' },
  { nome: 'Rosa', valor: '#eec3d4' },
  { nome: 'Roxo', valor: '#c9b8e8' },
]

export const COR_PADRAO: Record<CalTipo, string> = {
  evento: '#c3d4ee',
  tarefa: '#b5ddd2',
  aniversario: '#ecd9ae',
}

export const COR_FERIADO = '#8fd0c2'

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
function pendingKey(userId: string): string {
  return `aplicativo-2-0:calendario-pendentes:${userId}`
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

/**
 * Pendentes: eventos criados/editados neste dispositivo que o servidor
 * ainda não confirmou. Só estes podem subir numa sincronização; cache
 * antiga sem esta marca nunca ressuscita eventos apagados noutro
 * dispositivo (o servidor é a fonte de verdade).
 */
function readPending(userId: string): string[] {
  try {
    const raw = window.localStorage.getItem(pendingKey(userId))
    const parsed = raw ? (JSON.parse(raw) as string[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}
function writePending(userId: string, ids: string[]): void {
  try {
    window.localStorage.setItem(pendingKey(userId), JSON.stringify(ids))
  } catch {
    /* ignora */
  }
}
function markPending(userId: string, id: string, on: boolean): void {
  const set = new Set(readPending(userId))
  if (on) set.add(id)
  else set.delete(id)
  writePending(userId, [...set])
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
    google_event_id:
      row.google_event_id === null || row.google_event_id === undefined
        ? null
        : String(row.google_event_id),
    origem: 'app',
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
    created_at: row.created_at ? String(row.created_at) : undefined,
  }
}

function eventToRow(
  userId: string,
  ev: CalEvent,
  comGoogleId = true,
): Record<string, unknown> {
  const row: Record<string, unknown> = {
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
  // Enquanto a coluna google_event_id não existir no Supabase, grava-se
  // sem ela (o id fica só no dispositivo) em vez de falhar tudo.
  if (comGoogleId) row.google_event_id = ev.google_event_id ?? null
  if (ev.updated_at) row.updated_at = ev.updated_at
  return row
}

function faltaColunaGoogle(error: { message?: string } | null): boolean {
  return Boolean(error?.message && /google_event_id/i.test(error.message))
}

export interface EventsLookup {
  events: CalEvent[]
  /** true quando os dados estão só neste dispositivo (tabela por criar/sem ligação). */
  localOnly: boolean
  /** Aviso de conflito: edição deste dispositivo perdeu para outra mais recente. */
  conflito?: string
}

/**
 * Lê os eventos do utilizador. O servidor é a fonte de verdade: cache
 * local ausente do servidor e sem marca de pendente foi apagada noutro
 * dispositivo e desaparece daqui, sem voltar a subir. Só eventos
 * pendentes (criados/editados offline) sincronizam por upsert, e
 * apagamentos pendentes são aplicados. Sem fingir servidor.
 */
export async function fetchEvents(user: User): Promise<EventsLookup> {
  const local = readLocal(user.id)
  const tombstones = readTombstones(user.id)
  try {
    const colunas =
      'id, tipo, titulo, detalhes, data_inicio, data_fim, todo_dia, cor, notificacao_minutos, concluida, created_at, updated_at'
    const primeira = await supabase
      .from('calendar_events')
      .select(`${colunas}, google_event_id`)
      .eq('user_id', user.id)
      .order('data_inicio', { ascending: true })
    let data = primeira.data as Record<string, unknown>[] | null
    let error = primeira.error
    if (faltaColunaGoogle(error)) {
      // Coluna google_event_id ainda por criar: lê sem ela e junta os
      // ids guardados neste dispositivo, para não duplicar com o Google.
      const retry = await supabase
        .from('calendar_events')
        .select(colunas)
        .eq('user_id', user.id)
        .order('data_inicio', { ascending: true })
      data = retry.data as Record<string, unknown>[] | null
      error = retry.error
      if (data) {
        const idsLocais = new Map(local.map((e) => [e.id, e.google_event_id ?? null]))
        data = data.map((row) => ({
          ...row,
          google_event_id: idsLocais.get(String(row.id)) ?? null,
        }))
      }
    }
    if (error || !data) {
      return { events: ordenar(local.filter((e) => !tombstones.includes(e.id))), localOnly: true }
    }

    const server = data.map(rowToEvent)
    const serverIds = new Set(server.map((e) => e.id))

    // google_event_id guardado só neste dispositivo (antes de a coluna
    // existir): junta ao evento do servidor e grava-o lá quando der.
    const idsLocais = new Map(local.map((e) => [e.id, e.google_event_id ?? null]))
    const porGravar: CalEvent[] = []
    for (const ev of server) {
      if (!ev.google_event_id && idsLocais.get(ev.id)) {
        ev.google_event_id = idsLocais.get(ev.id)
        porGravar.push(ev)
      }
    }
    // Só a coluna google_event_id, e só onde ainda está vazia: nunca
    // sobrescrever o evento inteiro com uma cópia antiga (regra 2/6).
    for (const ev of porGravar) {
      await supabase
        .from('calendar_events')
        .update({ google_event_id: ev.google_event_id })
        .eq('id', ev.id)
        .eq('user_id', user.id)
        .is('google_event_id', null)
    }

    // Apagamentos feitos offline: aplicar agora no servidor. Se o
    // apagamento falhar, a marca fica para a próxima sincronização.
    const pendingDeletes = tombstones.filter((id) => serverIds.has(id))
    let remainingTombstones: string[] = []
    if (pendingDeletes.length > 0) {
      const { error: deleteError } = await supabase
        .from('calendar_events')
        .delete()
        .in('id', pendingDeletes)
        .eq('user_id', user.id)
        .select('id')
      if (deleteError) remainingTombstones = pendingDeletes
    }
    writeTombstones(user.id, remainingTombstones)

    // Servidor = fonte de verdade: evento local ausente do servidor e
    // sem marca de pendente foi apagado noutro dispositivo — sai da
    // cache e nunca volta a subir. Só pendentes (criados/editados
    // offline) sincronizam; edição concorrente: última escrita ganha.
    const { merged: reconciliados, toPush, conflicts } = reconcile(
      server,
      local,
      readPending(user.id),
      tombstones,
      (serverEv, localEv, winner) =>
        winner === 'local'
          ? { ...serverEv, ...localEv }
          : { ...localEv, ...serverEv, google_event_id: serverEv.google_event_id ?? localEv.google_event_id ?? null },
    )
    // Pendentes sobem um a um com escrita confirmada e condicional:
    // se outro dispositivo editou/apagou entretanto, o servidor ganha
    // e a cópia local é corrigida já (sem ressuscitar apagados).
    const stillPending: string[] = []
    const conflitoIds = [...conflicts]
    const finais = new Map(reconciliados.map((e) => [e.id, e]))
    for (const ev of toPush) {
      let res = await confirmedWrite('calendar_events', eventToRow(user.id, ev), user.id, {
        antesDe: ev.updated_at ?? new Date().toISOString(),
      })
      if (res.estado === 'erro' && faltaColunaGoogle(res.erro as { message?: string })) {
        res = await confirmedWrite('calendar_events', eventToRow(user.id, ev, false), user.id, {
          antesDe: ev.updated_at ?? new Date().toISOString(),
        })
      }
      if (res.estado === 'ok') {
        finais.set(ev.id, { ...ev, ...rowToEvent(res.linha), google_event_id: ev.google_event_id ?? null })
      } else if (res.estado === 'conflito') {
        conflitoIds.push(ev.id)
        finais.set(ev.id, rowToEvent(res.linha))
      } else if (res.estado === 'apagado') {
        conflitoIds.push(ev.id)
        finais.delete(ev.id)
      } else {
        stillPending.push(ev.id)
      }
    }
    writePending(user.id, stillPending)

    const merged = ordenar([...finais.values()])
    writeLocal(user.id, merged)
    return {
      events: merged,
      localOnly: stillPending.length > 0,
      conflito:
        conflitoIds.length > 0
          ? 'Uma alteração deste dispositivo foi substituída por uma versão mais recente de outro dispositivo.'
          : undefined,
    }
  } catch {
    return { events: ordenar(local.filter((e) => !tombstones.includes(e.id))), localOnly: true }
  }
}

/**
 * Guarda (cria ou atualiza) um evento com escrita confirmada pelo
 * Supabase e controlo de conflitos: editar a partir de uma cópia
 * antiga não sobrescreve uma edição mais recente de outro
 * dispositivo (devolve a versão do servidor + aviso de conflito), e
 * um evento apagado entretanto não ressuscita. Sem confirmação do
 * servidor, fica marcado pendente e localOnly=true — nunca finge
 * que guardou.
 */
export async function saveEvent(
  user: User,
  ev: CalEvent,
  current: CalEvent[],
): Promise<{ events: CalEvent[]; localOnly: boolean; conflito?: string }> {
  const stamped: CalEvent = { ...ev, updated_at: new Date().toISOString() }
  const base = current.find((e) => e.id === ev.id)
  const eraPendente = readPending(user.id).includes(ev.id)
  const next = ordenar([...current.filter((e) => e.id !== ev.id), stamped])
  writeLocal(user.id, next)
  // Pendente até o servidor confirmar; se falhar (offline), é esta
  // marca que o faz subir na próxima sincronização — e só a ele.
  markPending(user.id, ev.id, true)
  const opcoes = base && !eraPendente && base.updated_at
    ? { baseUpdatedAt: base.updated_at }
    : base
      ? { antesDe: stamped.updated_at }
      : {}
  let res = await confirmedWrite('calendar_events', eventToRow(user.id, stamped), user.id, opcoes)
  if (res.estado === 'erro' && faltaColunaGoogle(res.erro as { message?: string })) {
    res = await confirmedWrite('calendar_events', eventToRow(user.id, stamped, false), user.id, opcoes)
  }
  if (res.estado === 'ok') {
    markPending(user.id, ev.id, false)
    const confirmado = { ...stamped, ...rowToEvent(res.linha), google_event_id: stamped.google_event_id ?? null }
    const events = ordenar([...current.filter((e) => e.id !== ev.id), confirmado])
    writeLocal(user.id, events)
    return { events, localOnly: false }
  }
  if (res.estado === 'conflito') {
    markPending(user.id, ev.id, false)
    const doServidor = rowToEvent(res.linha)
    const events = ordenar([...current.filter((e) => e.id !== ev.id), doServidor])
    writeLocal(user.id, events)
    return {
      events,
      localOnly: false,
      conflito:
        'Este evento foi alterado noutro dispositivo entretanto. Ficou a versão mais recente; a tua alteração não foi guardada.',
    }
  }
  if (res.estado === 'apagado') {
    markPending(user.id, ev.id, false)
    const events = current.filter((e) => e.id !== ev.id)
    writeLocal(user.id, events)
    return {
      events,
      localOnly: false,
      conflito: 'Este evento foi apagado noutro dispositivo. A eliminação ficou.',
    }
  }
  return { events: next, localOnly: true }
}

/** Apaga um evento; só está apagado com confirmação do Supabase. */
export async function deleteEvent(
  user: User,
  id: string,
  current: CalEvent[],
): Promise<{ events: CalEvent[]; localOnly: boolean }> {
  markPending(user.id, id, false)
  const next = current.filter((e) => e.id !== id)
  writeLocal(user.id, next)
  const confirmado = await confirmedDelete('calendar_events', id, user.id)
  if (!confirmado) {
    // Sem confirmação: marca de apagamento pendente, aplicado na
    // próxima sincronização; a interface avisa (localOnly).
    writeTombstones(user.id, [...new Set([...readTombstones(user.id), id])])
    return { events: next, localOnly: true }
  }
  return { events: next, localOnly: false }
}

/* ===== Confirmação de realização (home, pedido 2026-12-21) =====
   Confirmar que uma atividade já foi realizada usa a coluna
   `concluida` que já existe (sem schema novo): grava no servidor
   com a mesma escrita condicional/confirmada de sempre. A hora
   da confirmação vive numa linha «Confirmado: <ISO>» dos
   detalhes (como o «Local: …»), escondida na interface e nunca
   enviada ao Google Calendar. */

const LINHA_CONFIRMADO = /^\s*confirmado\s*:\s*(\S+)\s*$/im

/** Hora ISO da confirmação guardada nos detalhes, ou null. */
export function confirmadoEm(ev: CalEvent): string | null {
  const m = ev.detalhes.match(LINHA_CONFIRMADO)
  return m && !Number.isNaN(Date.parse(m[1])) ? m[1] : null
}

/** Detalhes sem a linha «Confirmado: …» (para mostrar/editar). */
export function detalhesSemConfirmacao(detalhes: string): string {
  return detalhes.replace(LINHA_CONFIRMADO, '').replace(/\n{3,}/g, '\n\n').trim()
}

/** Junta (ou remove, com null) a linha de confirmação aos detalhes. */
export function detalhesComConfirmacao(detalhes: string, iso: string | null): string {
  const resto = detalhesSemConfirmacao(detalhes)
  if (!iso) return resto
  return resto ? `${resto}\nConfirmado: ${iso}` : `Confirmado: ${iso}`
}

export function novoId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}
