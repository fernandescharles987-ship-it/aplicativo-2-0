import type { CalEvent } from './calendar'
import { semDuplicadosParaMapa } from './maps'
import {
  diasAte,
  goalStatus,
  isAtRisk,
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
    semDuplicadosParaMapa(eventos).filter(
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
  const limpos = semDuplicadosParaMapa(eventos).filter(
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
