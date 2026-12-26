import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { novoId } from './calendar'
import { confirmedWrite } from './confirmedWrite'

/* ================= Tipos ================= */

/** Linha editável da folha (nome + valor mensal em cêntimos). */
export interface BudgetLine {
  id: string
  nome: string
  valor_cents: number
}

/** Objetivo dentro da folha: total pretendido e já guardado. */
export interface BudgetGoal {
  id: string
  nome: string
  total_cents: number
  guardado_cents: number
  nota: string
}

/**
 * Folha de gestão (pedida por Fernandes em 2026-12-26): escreve-se um
 * «mês normal» e os 12 meses de 2027 preenchem-se automaticamente a
 * partir dele. Valores em cêntimos, como no resto do aplicativo.
 */
export interface BudgetSheet {
  versao: 1
  /** Salário líquido mensal. */
  salario_cents: number
  /** Dias trabalhados no mês (para o cartão de refeição). */
  dias_cartao: number
  /** Valor do cartão de refeição por dia trabalhado. */
  cartao_dia_cents: number
  outros_rendimentos: BudgetLine[]
  renda_cents: number
  /** Ginásio: valor quinzenal (o mensal é calculado). */
  ginasio_quinzenal_cents: number
  outras_fixas: BudgetLine[]
  variaveis: BudgetLine[]
  objetivos: BudgetGoal[]
}

export interface BudgetState {
  sheet: BudgetSheet
  /** Versão confirmada pelo servidor (null = ainda nunca guardou lá). */
  serverUpdatedAt: string | null
  /** true quando os dados estão só neste dispositivo (tabela por criar/sem ligação/pendente). */
  localOnly: boolean
  /** true quando a tabela ainda não existe/está exposta no Supabase. */
  schemaPending: boolean
  /** Aviso de conflito: edição deste dispositivo perdeu para outra mais recente. */
  conflito?: string
}

/**
 * Números iniciais de Fernandes (2026-12-26), editáveis na aba.
 * Só aparecem enquanto a folha nunca foi guardada; não são dados
 * inventados nem sobem sozinhos para o servidor — só sobem quando
 * ele tocar em «Guardar».
 */
export function folhaInicial(): BudgetSheet {
  return {
    versao: 1,
    salario_cents: 90000,
    dias_cartao: 0,
    cartao_dia_cents: 950,
    outros_rendimentos: [],
    renda_cents: 39000,
    ginasio_quinzenal_cents: 798,
    outras_fixas: [],
    variaveis: [
      { id: novoId(), nome: 'Comida', valor_cents: 0 },
      { id: novoId(), nome: 'Transportes', valor_cents: 0 },
      { id: novoId(), nome: 'Telemóvel e internet', valor_cents: 0 },
      { id: novoId(), nome: 'Lazer', valor_cents: 0 },
    ],
    objetivos: [
      {
        id: novoId(),
        nome: 'Escola de condução',
        total_cents: 44800,
        guardado_cents: 35200,
        nota: '418 € da escola + 30 € do IMT',
      },
      {
        id: novoId(),
        nome: 'Curso de soldador',
        total_cents: 80000,
        guardado_cents: 0,
        nota: 'Sem data limite',
      },
      {
        id: novoId(),
        nome: 'Poupança com a namorada',
        total_cents: 130000,
        guardado_cents: 130000,
        nota: 'Emergência ou entrada do carro em Angola — decisão por tomar',
      },
    ],
  }
}

export function novaLinha(nome = ''): BudgetLine {
  return { id: novoId(), nome, valor_cents: 0 }
}

/* ================= Cálculos (puros, testáveis) ================= */

const somaLinhas = (linhas: BudgetLine[]): number =>
  linhas.reduce((soma, l) => soma + l.valor_cents, 0)

/** Cartão de refeição do mês: dias trabalhados × valor por dia. */
export function cartaoRefeicaoCents(sheet: BudgetSheet): number {
  return Math.max(0, Math.round(sheet.dias_cartao)) * sheet.cartao_dia_cents
}

/** Ginásio quinzenal → equivalente mensal (26 quinzenas / 12 meses). */
export function ginasioMensalCents(sheet: BudgetSheet): number {
  return Math.round((sheet.ginasio_quinzenal_cents * 26) / 12)
}

export function rendimentosCents(sheet: BudgetSheet): number {
  return sheet.salario_cents + cartaoRefeicaoCents(sheet) + somaLinhas(sheet.outros_rendimentos)
}

export function despesasFixasCents(sheet: BudgetSheet): number {
  return sheet.renda_cents + ginasioMensalCents(sheet) + somaLinhas(sheet.outras_fixas)
}

export function despesasVariaveisCents(sheet: BudgetSheet): number {
  return somaLinhas(sheet.variaveis)
}

export function despesasCents(sheet: BudgetSheet): number {
  return despesasFixasCents(sheet) + despesasVariaveisCents(sheet)
}

/** Sobra do mês normal: rendimentos − despesas. */
export function sobraMesCents(sheet: BudgetSheet): number {
  return rendimentosCents(sheet) - despesasCents(sheet)
}

export const MESES_2027 = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]

export interface MesAno {
  nome: string
  rendimentos_cents: number
  despesas_cents: number
  sobra_cents: number
  acumulado_cents: number
}

/** Os 12 meses de 2027, preenchidos a partir do mês normal. */
export function ano2027(sheet: BudgetSheet): MesAno[] {
  const rendimentos = rendimentosCents(sheet)
  const despesas = despesasCents(sheet)
  const sobra = rendimentos - despesas
  let acumulado = 0
  return MESES_2027.map((nome) => {
    acumulado += sobra
    return {
      nome,
      rendimentos_cents: rendimentos,
      despesas_cents: despesas,
      sobra_cents: sobra,
      acumulado_cents: acumulado,
    }
  })
}

export function faltaObjetivoCents(goal: BudgetGoal): number {
  return Math.max(0, goal.total_cents - goal.guardado_cents)
}

/** Percentagem feita do objetivo (0–100). */
export function percentagemObjetivo(goal: BudgetGoal): number {
  if (goal.total_cents <= 0) return goal.guardado_cents > 0 ? 100 : 0
  return Math.min(100, Math.max(0, Math.round((goal.guardado_cents / goal.total_cents) * 100)))
}

/* ================= Normalização ================= */

function cents(valor: unknown): number {
  const n = Number(valor ?? 0)
  return Number.isFinite(n) ? Math.round(n) : 0
}

function normalizeLine(l: Partial<BudgetLine>): BudgetLine {
  return {
    id: typeof l.id === 'string' && l.id ? l.id : novoId(),
    nome: String(l.nome ?? ''),
    valor_cents: cents(l.valor_cents),
  }
}

function normalizeGoal(g: Partial<BudgetGoal>): BudgetGoal {
  return {
    id: typeof g.id === 'string' && g.id ? g.id : novoId(),
    nome: String(g.nome ?? ''),
    total_cents: cents(g.total_cents),
    guardado_cents: cents(g.guardado_cents),
    nota: String(g.nota ?? ''),
  }
}

export function normalizeSheet(raw: unknown): BudgetSheet {
  const base = folhaInicial()
  if (!raw || typeof raw !== 'object') return base
  const s = raw as Partial<BudgetSheet>
  const linhas = (valor: unknown, omissao: BudgetLine[]): BudgetLine[] =>
    Array.isArray(valor) ? valor.map((l) => normalizeLine(l as Partial<BudgetLine>)) : omissao
  return {
    versao: 1,
    salario_cents: cents(s.salario_cents ?? base.salario_cents),
    dias_cartao: Math.max(0, Math.min(31, Math.round(Number(s.dias_cartao ?? 0)) || 0)),
    cartao_dia_cents: cents(s.cartao_dia_cents ?? base.cartao_dia_cents),
    outros_rendimentos: linhas(s.outros_rendimentos, []),
    renda_cents: cents(s.renda_cents ?? base.renda_cents),
    ginasio_quinzenal_cents: cents(s.ginasio_quinzenal_cents ?? base.ginasio_quinzenal_cents),
    outras_fixas: linhas(s.outras_fixas, []),
    variaveis: linhas(s.variaveis, base.variaveis),
    objetivos: Array.isArray(s.objetivos)
      ? s.objetivos.map((g) => normalizeGoal(g as Partial<BudgetGoal>))
      : base.objetivos,
  }
}

/* ================= Persistência (Supabase + fallback local) =================
 *
 * Uma linha por utilizador na tabela `budget_sheets` (id = id do
 * utilizador, RLS «own»), com a folha inteira em JSON. Regras
 * oficiais de sincronização: o servidor é a fonte oficial, cada
 * gravação é confirmada e condicional à versão vista (conflito =
 * fica a versão mais recente do outro dispositivo, com aviso), e o
 * que não confirmar fica pendente neste dispositivo — nunca finge
 * que guardou. Enquanto a tabela não for criada/exposta no painel
 * do Supabase (SQL em supabase/schema.sql), guarda só no dispositivo
 * e diz a verdade à interface (localOnly/schemaPending), como nas
 * Contas antes do SQL.
 */

function localKey(userId: string): string {
  return `aplicativo-2-0:folha-gestao:${userId}`
}
function pendingKey(userId: string): string {
  return `aplicativo-2-0:folha-gestao-pendente:${userId}`
}

interface LocalData {
  sheet: BudgetSheet
  serverUpdatedAt: string | null
  /** Carimbo da edição local pendente (para reconciliar com o servidor). */
  editedAt: string
}

function readLocal(userId: string): LocalData | null {
  try {
    const raw = window.localStorage.getItem(localKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LocalData>
    return {
      sheet: normalizeSheet(parsed.sheet),
      serverUpdatedAt: parsed.serverUpdatedAt ?? null,
      editedAt: parsed.editedAt ?? '',
    }
  } catch {
    return null
  }
}

function writeLocal(userId: string, data: LocalData): void {
  try {
    window.localStorage.setItem(localKey(userId), JSON.stringify(data))
  } catch {
    // Sem espaço/permissão: a gravação no servidor continua a valer.
  }
}

function readPending(userId: string): boolean {
  try {
    return window.localStorage.getItem(pendingKey(userId)) === '1'
  } catch {
    return false
  }
}

function writePending(userId: string, pending: boolean): void {
  try {
    if (pending) window.localStorage.setItem(pendingKey(userId), '1')
    else window.localStorage.removeItem(pendingKey(userId))
  } catch {
    /* ignora */
  }
}

function faltaTabela(error: unknown): boolean {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : ''
  return /budget_sheets|relation|schema cache|does not exist|PGRST205/i.test(message)
}

function rowToState(row: Record<string, unknown>): BudgetState {
  return {
    sheet: normalizeSheet(row.dados),
    serverUpdatedAt: row.updated_at ? String(row.updated_at) : null,
    localOnly: false,
    schemaPending: false,
  }
}

/**
 * Lê a folha. O servidor ganha sempre, exceto uma edição pendente
 * deste dispositivo mais recente do que a versão do servidor, que
 * sobe agora com escrita confirmada e condicional. Sem linha no
 * servidor e sem pendente local, mostra a folha inicial (números de
 * Fernandes) ainda por guardar — ela não sobe sozinha.
 */
export async function fetchBudget(user: User): Promise<BudgetState> {
  const local = readLocal(user.id)
  const pending = readPending(user.id)
  try {
    const { data, error } = await supabase
      .from('budget_sheets')
      .select('id, dados, created_at, updated_at')
      .eq('user_id', user.id)
      .maybeSingle()
    if (error) {
      return {
        sheet: local?.sheet ?? folhaInicial(),
        serverUpdatedAt: local?.serverUpdatedAt ?? null,
        localOnly: true,
        schemaPending: faltaTabela(error),
      }
    }
    if (!data) {
      // Nunca guardou no servidor (ou foi apagada noutro dispositivo).
      if (local && pending) {
        // Edição local por confirmar: tenta subir agora.
        return saveBudget(user, local.sheet, {
          sheet: local.sheet,
          serverUpdatedAt: null,
          localOnly: true,
          schemaPending: false,
        })
      }
      if (local && local.serverUpdatedAt) {
        // Já esteve no servidor e sumiu: foi apagada. Não ressuscita.
        writeLocal(user.id, { sheet: folhaInicial(), serverUpdatedAt: null, editedAt: '' })
        return {
          sheet: folhaInicial(),
          serverUpdatedAt: null,
          localOnly: false,
          schemaPending: false,
          conflito: 'A folha foi apagada noutro dispositivo. Começou uma nova, ainda por guardar.',
        }
      }
      return {
        sheet: local?.sheet ?? folhaInicial(),
        serverUpdatedAt: null,
        localOnly: false,
        schemaPending: false,
      }
    }

    const server = rowToState(data as Record<string, unknown>)
    if (local && pending) {
      if (local.editedAt > (server.serverUpdatedAt ?? '')) {
        // Edição pendente mais recente: sobe com condição na versão vista.
        return saveBudget(user, local.sheet, server)
      }
      // Edição pendente antiga perde para o servidor, com aviso.
      writePending(user.id, false)
      writeLocal(user.id, {
        sheet: server.sheet,
        serverUpdatedAt: server.serverUpdatedAt,
        editedAt: '',
      })
      return {
        ...server,
        conflito:
          'Uma alteração deste dispositivo foi substituída por uma versão mais recente de outro dispositivo.',
      }
    }
    writeLocal(user.id, {
      sheet: server.sheet,
      serverUpdatedAt: server.serverUpdatedAt,
      editedAt: '',
    })
    return server
  } catch {
    return {
      sheet: local?.sheet ?? folhaInicial(),
      serverUpdatedAt: local?.serverUpdatedAt ?? null,
      localOnly: true,
      schemaPending: false,
    }
  }
}

/**
 * Guarda a folha com confirmação do Supabase e controlo de conflitos:
 * guardar a partir de uma cópia antiga não sobrescreve edição mais
 * recente de outro dispositivo. Sem confirmação fica pendente neste
 * dispositivo (localOnly), nunca finge que guardou.
 */
export async function saveBudget(
  user: User,
  sheet: BudgetSheet,
  base: BudgetState,
): Promise<BudgetState> {
  const editedAt = new Date().toISOString()
  writePending(user.id, true)
  writeLocal(user.id, { sheet, serverUpdatedAt: base.serverUpdatedAt, editedAt })

  const row: Record<string, unknown> = {
    id: user.id,
    user_id: user.id,
    dados: sheet,
    updated_at: editedAt,
  }
  const res = await confirmedWrite(
    'budget_sheets',
    row,
    user.id,
    base.serverUpdatedAt ? { baseUpdatedAt: base.serverUpdatedAt } : {},
  )

  if (res.estado === 'ok') {
    writePending(user.id, false)
    const confirmada = rowToState(res.linha)
    writeLocal(user.id, {
      sheet: confirmada.sheet,
      serverUpdatedAt: confirmada.serverUpdatedAt,
      editedAt: '',
    })
    return confirmada
  }
  if (res.estado === 'conflito') {
    writePending(user.id, false)
    const doServidor = rowToState(res.linha)
    writeLocal(user.id, {
      sheet: doServidor.sheet,
      serverUpdatedAt: doServidor.serverUpdatedAt,
      editedAt: '',
    })
    return {
      ...doServidor,
      conflito:
        'A folha foi alterada noutro dispositivo entretanto. Ficou a versão mais recente; a tua alteração não foi guardada.',
    }
  }
  if (res.estado === 'apagado') {
    writePending(user.id, false)
    writeLocal(user.id, { sheet: folhaInicial(), serverUpdatedAt: null, editedAt: '' })
    return {
      sheet: folhaInicial(),
      serverUpdatedAt: null,
      localOnly: false,
      schemaPending: false,
      conflito: 'A folha foi apagada noutro dispositivo. A eliminação ficou.',
    }
  }
  return {
    sheet,
    serverUpdatedAt: base.serverUpdatedAt,
    localOnly: true,
    schemaPending: faltaTabela(res.erro),
  }
}
