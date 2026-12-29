export interface SimulatorPrefs {
  rendimento_cents: number
  horas_semana: number
  dias_semana: number
  preco_cents: number
  meses_meta: number
}

export const SIMULATOR_DEFAULTS: SimulatorPrefs = {
  rendimento_cents: 90000,
  horas_semana: 30,
  dias_semana: 5,
  preco_cents: 10000,
  meses_meta: 6,
}

export interface SimulatorResult {
  horas_mes: number
  valor_hora_cents: number
  horas_necessarias: number
  dias_necessarios: number
  meses_rendimento: number
  percentagem_sobra: number | null
  sobra_depois_cents: number
  meses_sobra: number | null
  poupanca_mensal_cents: number
}

const positivo = (n: number, fallback: number) =>
  Number.isFinite(n) && n > 0 ? n : fallback

export function normalizeSimulatorPrefs(raw: unknown): SimulatorPrefs {
  const p = (raw ?? {}) as Partial<SimulatorPrefs>
  return {
    rendimento_cents: Math.max(0, Math.round(Number(p.rendimento_cents ?? SIMULATOR_DEFAULTS.rendimento_cents) || 0)),
    horas_semana: Math.min(80, positivo(Number(p.horas_semana), SIMULATOR_DEFAULTS.horas_semana)),
    dias_semana: Math.min(7, Math.max(1, Math.round(positivo(Number(p.dias_semana), SIMULATOR_DEFAULTS.dias_semana)))),
    preco_cents: Math.max(0, Math.round(Number(p.preco_cents ?? SIMULATOR_DEFAULTS.preco_cents) || 0)),
    meses_meta: Math.min(60, Math.max(1, Math.round(positivo(Number(p.meses_meta), SIMULATOR_DEFAULTS.meses_meta)))),
  }
}

export function simulateWorkCost(prefs: SimulatorPrefs, sobraCents: number): SimulatorResult {
  const p = normalizeSimulatorPrefs(prefs)
  const horasMes = (p.horas_semana * 52) / 12
  const valorHora = horasMes > 0 ? p.rendimento_cents / horasMes : 0
  const horasNecessarias = valorHora > 0 ? p.preco_cents / valorHora : 0
  const horasDia = p.horas_semana / p.dias_semana
  return {
    horas_mes: horasMes,
    valor_hora_cents: valorHora,
    horas_necessarias: horasNecessarias,
    dias_necessarios: horasDia > 0 ? horasNecessarias / horasDia : 0,
    meses_rendimento: p.rendimento_cents > 0 ? p.preco_cents / p.rendimento_cents : 0,
    percentagem_sobra: sobraCents > 0 ? (p.preco_cents / sobraCents) * 100 : null,
    sobra_depois_cents: sobraCents - p.preco_cents,
    meses_sobra: sobraCents > 0 ? p.preco_cents / sobraCents : null,
    poupanca_mensal_cents: Math.ceil(p.preco_cents / p.meses_meta),
  }
}

const key = (userId: string) => `aplicativo-2-0:simulador-horas:${userId}`

export function loadSimulatorPrefs(userId: string): SimulatorPrefs {
  try {
    const raw = window.localStorage.getItem(key(userId))
    return normalizeSimulatorPrefs(raw ? JSON.parse(raw) : null)
  } catch {
    return { ...SIMULATOR_DEFAULTS }
  }
}

export function saveSimulatorPrefs(userId: string, prefs: SimulatorPrefs): void {
  try {
    window.localStorage.setItem(key(userId), JSON.stringify(normalizeSimulatorPrefs(prefs)))
  } catch {
    /* preferência local opcional */
  }
}
