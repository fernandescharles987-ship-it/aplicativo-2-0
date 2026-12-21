import type { CalEvent } from './calendar'
import { localDoEvento, pontuarLocal } from './maps'
import {
  diasAte,
  goalStatus,
  isAtRisk,
  neededPerPeriod,
  remainingCents,
  savedCents,
  type Goal,
  type GoalsState,
} from './goals'

/**
 * Lógica da página inicial (modelo pedido por Fernandes,
 * 2026-12-16): saudação, eventos de hoje, objetivos em destaque
 * e próximos dias — sempre com dados reais, sem números
 * inventados. Só lê; não altera dados nem sincronização.
 */

/** «Bom dia/Boa tarde/Boa noite, <primeiro nome>» conforme a hora. */
export function saudacao(agora: Date, nome: string): string {
  const hora = agora.getHours()
  const periodo = hora < 12 ? 'Bom dia' : hora < 19 ? 'Boa tarde' : 'Boa noite'
  const primeiro = nome.trim().split(/\s+/).filter(Boolean)[0]
  return primeiro ? `${periodo}, ${primeiro}` : periodo
}

function inicioDia(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** O evento cai neste dia? Aniversários repetem todos os anos. */
export function eventoNoDiaHome(ev: CalEvent, dia: Date): boolean {
  const ini = new Date(ev.data_inicio)
  if (ev.tipo === 'aniversario') {
    return (
      dia.getFullYear() >= ini.getFullYear() &&
      dia.getMonth() === ini.getMonth() &&
      dia.getDate() === ini.getDate()
    )
  }
  const fim = new Date(ev.data_fim)
  const d0 = inicioDia(dia).getTime()
  const d1 = d0 + 24 * 60 * 60 * 1000 - 1
  return ini.getTime() <= d1 && fim.getTime() >= d0
}

function ordenarEventos(evs: CalEvent[]): CalEvent[] {
  return [...evs].sort((a, b) => {
    const aDia = a.todo_dia || a.tipo === 'aniversario' ? 0 : 1
    const bDia = b.todo_dia || b.tipo === 'aniversario' ? 0 : 1
    if (aDia !== bDia) return aDia - bDia
    return a.data_inicio.localeCompare(b.data_inicio) || a.titulo.localeCompare(b.titulo)
  })
}

/**
 * Eventos de um dia, sem a cópia duplicada app/Google do mesmo
 * compromisso (fica a que tem local) e sem tarefas já concluídas.
 */
export function eventosDoDia(eventos: CalEvent[], dia: Date): CalEvent[] {
  return ordenarEventos(
    semDuplicadosHome(eventos).filter(
      (ev) => eventoNoDiaHome(ev, dia) && !(ev.tipo === 'tarefa' && ev.concluida),
    ),
  )
}

export interface EventoProximo {
  ev: CalEvent
  /** Dia em que acontece (para aniversários, a ocorrência anual). */
  data: Date
}

/**
 * Próximos eventos depois de hoje, até `dias` dias à frente,
 * resumidos (limite) e ordenados. Aniversários entram na
 * ocorrência anual dentro da janela.
 */
export function proximosEventos(
  eventos: CalEvent[],
  agora: Date,
  dias = 7,
  limite = 6,
): EventoProximo[] {
  const hoje = inicioDia(agora)
  const resultado: EventoProximo[] = []
  const limpos = semDuplicadosHome(eventos).filter(
    (ev) => !(ev.tipo === 'tarefa' && ev.concluida),
  )
  for (let i = 1; i <= dias; i++) {
    const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i)
    for (const ev of limpos) {
      if (eventoNoDiaHome(ev, dia)) resultado.push({ ev, data: dia })
    }
  }
  resultado.sort((a, b) => {
    const porDia = a.data.getTime() - b.data.getTime()
    if (porDia !== 0) return porDia
    const aDia = a.ev.todo_dia || a.ev.tipo === 'aniversario' ? 0 : 1
    const bDia = b.ev.todo_dia || b.ev.tipo === 'aniversario' ? 0 : 1
    if (aDia !== bDia) return aDia - bDia
    return a.ev.data_inicio.localeCompare(b.ev.data_inicio)
  })
  return resultado.slice(0, limite)
}

/**
 * Objetivos em destaque: só ativos, primeiro os em risco, depois
 * os de prazo mais próximo (sem prazo vão para o fim).
 */
export function objetivosEmDestaque(
  state: GoalsState,
  agora = new Date(),
  limite = 3,
): Goal[] {
  const ativos = state.goals.filter(
    (g) => goalStatus(g, state.movements, state.phases) === 'ativo',
  )
  const risco = (g: Goal) => (isAtRisk(g, state.movements, state.phases) ? 0 : 1)
  const prazo = (g: Goal) => (g.data_alvo ? diasAte(g.data_alvo, agora) : Number.POSITIVE_INFINITY)
  return [...ativos]
    .sort((a, b) => risco(a) - risco(b) || prazo(a) - prazo(b) || a.nome.localeCompare(b.nome))
    .slice(0, limite)
}

/* ===== Ferramentas da home (2026-12-16): resumo, próximo evento,
   tarefas de hoje, mini-calendário e totais dos objetivos.
   Tudo calculado dos dados reais; nada inventado. ===== */

/** Eventos (sem tarefas) de um dia, sem duplicado app/Google. */
export function eventosSemTarefasDoDia(eventos: CalEvent[], dia: Date): CalEvent[] {
  return eventosDoDia(eventos, dia).filter((ev) => ev.tipo !== 'tarefa')
}

/**
 * Tarefas da app de um dia (por concluir primeiro, depois as
 * concluídas, para dar para desfazer). Tarefas só existem na app:
 * as do Google são eventos de só leitura e não entram.
 */
export function tarefasDoDia(eventos: CalEvent[], dia: Date): CalEvent[] {
  return semDuplicadosHome(eventos)
    .filter((ev) => ev.tipo === 'tarefa' && ev.origem !== 'google' && eventoNoDiaHome(ev, dia))
    .sort((a, b) => {
      if (a.concluida !== b.concluida) return a.concluida ? 1 : -1
      return a.data_inicio.localeCompare(b.data_inicio) || a.titulo.localeCompare(b.titulo)
    })
}

export interface ResumoHome {
  /** Eventos (sem tarefas) hoje. */
  eventosHoje: number
  /** Tarefas de hoje ainda por concluir. */
  tarefasPorFazer: number
  /** Eventos (sem tarefas concluídas) de hoje até daqui a 7 dias. */
  proximos7Dias: number
}

/** Contagens reais para a faixa de resumo da home. */
export function resumoHome(eventos: CalEvent[], agora: Date): ResumoHome {
  const hoje = inicioDia(agora)
  const limpos = semDuplicadosHome(eventos).filter(
    (ev) => !(ev.tipo === 'tarefa' && ev.concluida),
  )
  let proximos7Dias = 0
  for (let i = 0; i <= 7; i++) {
    const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i)
    proximos7Dias += limpos.filter((ev) => ev.tipo !== 'tarefa' && eventoNoDiaHome(ev, dia)).length
  }
  return {
    eventosHoje: eventosSemTarefasDoDia(eventos, agora).length,
    tarefasPorFazer: tarefasDoDia(eventos, agora).filter((ev) => !ev.concluida).length,
    proximos7Dias,
  }
}

export interface ProximoEvento {
  ev: CalEvent
  inicio: Date
  /** true quando já começou e ainda não acabou. */
  aDecorrer: boolean
}

/**
 * Próximo compromisso com hora (evento ou tarefa por concluir) que
 * ainda não acabou — a decorrer conta. Todo o dia/aniversários não
 * têm contagem, por isso ficam fora. null sem nada à frente.
 */
export function proximoEvento(eventos: CalEvent[], agora: Date): ProximoEvento | null {
  const candidatos = semDuplicadosHome(eventos)
    .filter(
      (ev) =>
        !ev.todo_dia &&
        ev.tipo !== 'aniversario' &&
        !(ev.tipo === 'tarefa' && ev.concluida) &&
        new Date(ev.data_fim).getTime() > agora.getTime(),
    )
    .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
  const ev = candidatos[0]
  if (!ev) return null
  const inicio = new Date(ev.data_inicio)
  return { ev, inicio, aDecorrer: inicio.getTime() <= agora.getTime() }
}

/** «daqui a 25 min», «daqui a 2h 30min», «daqui a 3 dias», «agora». */
export function rotuloContagem(inicio: Date, agora: Date): string {
  const diffMs = inicio.getTime() - agora.getTime()
  if (diffMs <= 60_000) return 'agora'
  const minutos = Math.round(diffMs / 60_000)
  if (minutos < 60) return minutos === 1 ? 'daqui a 1 min' : `daqui a ${minutos} min`
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  if (horas < 24) return resto === 0 ? `daqui a ${horas}h` : `daqui a ${horas}h ${resto}min`
  const dias = Math.round(horas / 24)
  return dias === 1 ? 'daqui a 1 dia' : `daqui a ${dias} dias`
}

export interface DiaMiniCalendario {
  data: Date
  noMes: boolean
  hoje: boolean
  /** Nº de eventos/tarefas por concluir nesse dia (sem duplicados). */
  nEventos: number
}

/**
 * Grelha do mês atual (semanas a começar à segunda, como em
 * Portugal), com os dias com eventos marcados. Só dias do mês
 * têm contagem; os de fora são preenchimento da grelha.
 */
export function miniCalendario(eventos: CalEvent[], agora: Date): DiaMiniCalendario[] {
  const ano = agora.getFullYear()
  const mes = agora.getMonth()
  const primeiro = new Date(ano, mes, 1)
  // getDay(): 0=domingo. Recuar até à segunda-feira da 1.ª semana.
  const recuo = (primeiro.getDay() + 6) % 7
  const inicio = new Date(ano, mes, 1 - recuo)
  const diasNoMes = new Date(ano, mes + 1, 0).getDate()
  const totalCelulas = Math.ceil((recuo + diasNoMes) / 7) * 7
  const limpos = semDuplicadosHome(eventos).filter(
    (ev) => !(ev.tipo === 'tarefa' && ev.concluida),
  )
  const hoje = inicioDia(agora)
  const celulas: DiaMiniCalendario[] = []
  for (let i = 0; i < totalCelulas; i++) {
    const data = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i)
    const noMes = data.getMonth() === mes
    celulas.push({
      data,
      noMes,
      hoje: data.getTime() === hoje.getTime(),
      nEventos: noMes ? limpos.filter((ev) => eventoNoDiaHome(ev, data)).length : 0,
    })
  }
  return celulas
}

export interface ResumoObjetivosHome {
  /** Objetivos ativos (com ou sem meta financeira). */
  ativos: number
  /** Reserva atual somada dos ativos com meta financeira. */
  totalGuardadoCents: number
  /** Quanto falta somado para as metas dos ativos. */
  totalFaltaCents: number
  /** Objetivo mais urgente com meta por atingir (risco/prazo). */
  urgente: Goal | null
  /** Poupança necessária do urgente, pelo cálculo do planeamento. */
  necessario: { mensalCents: number; semanalCents: number } | null
}

/** Totais reais dos objetivos ativos para o painel da home. */
export function resumoObjetivosHome(state: GoalsState, agora = new Date()): ResumoObjetivosHome {
  const ativos = state.goals.filter(
    (g) => goalStatus(g, state.movements, state.phases) === 'ativo',
  )
  const comMeta = ativos.filter((g) => g.valor_alvo_cents > 0)
  const urgente =
    objetivosEmDestaque(state, agora, ativos.length).find(
      (g) => g.valor_alvo_cents > 0 && remainingCents(g, state.movements) > 0,
    ) ?? null
  const necessario = urgente ? neededPerPeriod(urgente, state.movements, agora) : null
  return {
    ativos: ativos.length,
    totalGuardadoCents: comMeta.reduce((s, g) => s + savedCents(g.id, state.movements), 0),
    totalFaltaCents: comMeta.reduce((s, g) => s + remainingCents(g, state.movements), 0),
    urgente,
    necessario: necessario
      ? { mensalCents: necessario.mensalCents, semanalCents: necessario.semanalCents }
      : null,
  }
}

/** Rótulo curto do prazo de um objetivo, ou '' sem data-limite. */
export function rotuloPrazo(goal: Goal, agora = new Date()): string {
  if (!goal.data_alvo) return ''
  const dias = diasAte(goal.data_alvo, agora)
  if (dias < 0) return dias === -1 ? 'prazo passou ontem' : `prazo passou há ${-dias} dias`
  if (dias === 0) return 'prazo hoje'
  if (dias === 1) return 'falta 1 dia'
  if (dias < 60) return `faltam ${dias} dias`
  const meses = Math.round(dias / 30.44)
  return meses <= 1 ? 'falta cerca de 1 mês' : `faltam cerca de ${meses} meses`
}

export interface DiaSemanaHome {
  data: Date
  hoje: boolean
  /** Afazeres por confirmar nesse dia (eventos + tarefas abertas, sem duplicados). */
  nAfazeres: number
  /** Afazeres desse dia já confirmados (eventos + tarefas). */
  nFeitas: number
}

/**
 * Semana atual (segunda a domingo) para a faixa em círculos da
 * home, no estilo do vídeo Pillora que Fernandes aprovou
 * (2026-12-21): hoje em destaque, toque num dia mostra os
 * afazeres desse dia. Contagens dos dados reais, sem duplicado
 * app/Google; tarefas confirmadas não contam como por fazer.
 */
export function semanaAtual(eventos: CalEvent[], agora: Date): DiaSemanaHome[] {
  const hoje = inicioDia(agora)
  const recuo = (hoje.getDay() + 6) % 7 // segunda = 0
  const segunda = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - recuo)
  const limpos = semDuplicadosHome(eventos)
  return Array.from({ length: 14 }, (_, i) => {
    const data = new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + i)
    const doDia = limpos.filter((ev) => eventoNoDiaHome(ev, data))
    return {
      data,
      hoje: data.getTime() === hoje.getTime(),
      nAfazeres: doDia.filter((ev) => ev.tipo !== 'aniversario' && !ev.concluida).length,
      nFeitas: doDia.filter((ev) => ev.tipo !== 'aniversario' && ev.concluida).length,
    }
  })
}

/**
 * O mesmo compromisso pode existir na app e no Google (ex.: aulas
 * verdes). Na home fica a cópia da APP — é nela que a confirmação
 * de realização se guarda no servidor — aproveitando o local da
 * cópia do Google quando é mais completo. Eventos só do Google
 * ficam (só leitura). Não toca nos dados.
 */
export function semDuplicadosHome(eventos: CalEvent[]): CalEvent[] {
  const grupos = new Map<string, CalEvent[]>()
  for (const ev of eventos) {
    const chave = `${ev.data_inicio}|${ev.data_fim}`
    const grupo = grupos.get(chave)
    if (grupo) grupo.push(ev)
    else grupos.set(chave, [ev])
  }
  const resultado: CalEvent[] = []
  for (const grupo of grupos.values()) {
    const daApp = grupo.filter((ev) => ev.origem !== 'google')
    const doGoogle = grupo.filter((ev) => ev.origem === 'google')
    if (daApp.length === 0 || doGoogle.length === 0) {
      resultado.push(...grupo)
      continue
    }
    const melhorLocalGoogle = [...doGoogle].sort(
      (a, b) => pontuarLocal(localDoEvento(b)) - pontuarLocal(localDoEvento(a)),
    )[0]
    for (const ev of daApp) {
      resultado.push(
        pontuarLocal(localDoEvento(melhorLocalGoogle)) > pontuarLocal(localDoEvento(ev))
          ? { ...ev, local: localDoEvento(melhorLocalGoogle) }
          : ev,
      )
    }
  }
  return resultado.sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
}

export type EstadoConfirmacao =
  | 'confirmado'
  | 'perguntar'
  | 'a-decorrer'
  | 'antes'
  | 'google'
  | 'nao-aplicavel'

/**
 * Estado de confirmação de um afazer na home (clarificação de
 * Fernandes, 2026-12-21): atividades com hora de início e fim
 * (ex.: escola de condução 19h00–20h00) só pedem confirmação
 * DEPOIS da hora de terminar — aí a home pergunta «Já
 * realizaste?»; antes mostra o estado, sem confirmar cedo
 * demais. Tarefas confirmam-se a qualquer hora, como antes.
 * Aniversários repetem todos os anos: não se confirmam. Eventos
 * só do Google são de só leitura e não têm onde guardar a
 * confirmação na app: estado honesto, sem botão a fingir.
 */
export function estadoConfirmacao(ev: CalEvent, agora: Date): EstadoConfirmacao {
  if (ev.tipo === 'aniversario') return 'nao-aplicavel'
  if (ev.concluida) return 'confirmado'
  if (ev.origem === 'google') return 'google'
  if (ev.tipo === 'tarefa') return 'perguntar'
  const inicio = new Date(ev.data_inicio).getTime()
  const fim = new Date(ev.data_fim).getTime()
  if (agora.getTime() >= fim) return 'perguntar'
  if (agora.getTime() >= inicio) return 'a-decorrer'
  return 'antes'
}
