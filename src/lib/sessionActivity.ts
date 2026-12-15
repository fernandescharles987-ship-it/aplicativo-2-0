/**
 * Sessão por inatividade: após 10 minutos sem atividade do
 * utilizador (toques, teclas, navegação), a sessão termina neste
 * dispositivo. O instante da última atividade fica guardado no
 * dispositivo para o tempo com a página escondida/fechada também
 * contar — ao voltar, se já passaram os 10 minutos, a sessão
 * termina logo em vez de mostrar dados.
 *
 * O registo é por utilizador: um registo de outra conta nunca
 * faz expirar (nem mantém) a sessão de quem acabou de entrar.
 * Um início de sessão novo (email ou Google) também conta como
 * atividade: se `last_sign_in_at` for posterior ao registo, é
 * esse o instante que vale — entrar outra vez nunca expira de
 * imediato por causa de um registo antigo.
 */

export const SESSION_INACTIVITY_MS = 10 * 60_000

export const SESSION_EXPIRED_MESSAGE =
  'A sessão terminou por inatividade. Inicia sessão outra vez.'

const ACTIVITY_KEY = 'aplicativo-2-0:ultima-atividade'

export interface ActivityRecord {
  userId: string
  lastActivity: number
}

/** Lê o registo guardado; null se não existir ou estiver inválido. */
export function parseActivityRecord(raw: string | null): ActivityRecord | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<ActivityRecord>
    if (typeof parsed.userId !== 'string' || !parsed.userId) return null
    if (typeof parsed.lastActivity !== 'number' || !Number.isFinite(parsed.lastActivity))
      return null
    return { userId: parsed.userId, lastActivity: parsed.lastActivity }
  } catch {
    return null
  }
}

/**
 * Instante da última atividade que conta para este utilizador, ou
 * null quando não há registo válido dele (sessão nova/acabada de
 * iniciar — quem chama regista o instante atual).
 */
export function effectiveLastActivity(
  record: ActivityRecord | null,
  userId: string,
  lastSignInAt: string | null | undefined,
): number | null {
  if (!record || record.userId !== userId) return null
  const signIn = lastSignInAt ? Date.parse(lastSignInAt) : NaN
  if (Number.isFinite(signIn) && signIn > record.lastActivity) return signIn
  return record.lastActivity
}

/** True quando já passaram os 10 minutos desde a última atividade. */
export function isSessionExpired(
  lastActivity: number,
  now: number,
  limitMs: number = SESSION_INACTIVITY_MS,
): boolean {
  return now - lastActivity >= limitMs
}

export function readActivityRecord(): ActivityRecord | null {
  try {
    return parseActivityRecord(window.localStorage.getItem(ACTIVITY_KEY))
  } catch {
    return null
  }
}

export function writeActivity(userId: string, now: number = Date.now()): void {
  try {
    const record: ActivityRecord = { userId, lastActivity: now }
    window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(record))
  } catch {
    /* sem armazenamento local: o temporizador em memória continua a valer */
  }
}

/** Limpa o registo, mas só se for deste utilizador. */
export function clearActivity(userId: string): void {
  try {
    const record = readActivityRecord()
    if (record && record.userId === userId) window.localStorage.removeItem(ACTIVITY_KEY)
  } catch {
    /* ignora */
  }
}
