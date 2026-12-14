import { chaveDia, type CalEvent } from './calendar'

/**
 * Ligação ao Google Calendar de CADA utilizador (multiutilizador).
 *
 * - Google Identity Services (GIS) no navegador, OAuth 2.0 token client,
 *   scope `calendar.events` (ler + criar/editar/apagar eventos do
 *   calendário principal da conta Google que a pessoa escolher).
 * - Cada utilizador da app liga o SEU Google Calendar: o token fica só
 *   na sessão deste dispositivo, chaveado pelo id do utilizador da app,
 *   e expira em ~1 hora. Nunca vai para o Supabase nem para o código.
 *   Nenhuma conta está embutida — no consentimento, cada pessoa escolhe
 *   a sua conta Google.
 * - O Client ID é público por desenho (vai no browser). NUNCA colocar
 *   aqui nem no repositório o Client Secret.
 *
 * Para ativar: preencher VITE_GOOGLE_CLIENT_ID no .env (ver .env.example)
 * ou FALLBACK_GOOGLE_CLIENT_ID abaixo, e recompilar/publicar. Sem Client
 * ID, a app mostra honestamente «Ligação Google por configurar».
 * Passos no Google Cloud: ver README («Google Calendar»).
 */
const FALLBACK_GOOGLE_CLIENT_ID =
  '1061416213757-hb1c0itvjs9mi8ap16mkfjbf33ntkabr.apps.googleusercontent.com'

export const GOOGLE_CLIENT_ID =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ||
  FALLBACK_GOOGLE_CLIENT_ID

export const googleConfigured = GOOGLE_CLIENT_ID.length > 0

export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/calendar.events'

/** Cor própria dos eventos vindos do Google (marca «Google» na UI). */
export const COR_GOOGLE = '#f9ab00'

const API_BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

/* ================= Token por utilizador (sessão do dispositivo) ================= */

interface StoredToken {
  accessToken: string
  /** epoch ms */
  expiresAt: number
}

function tokenKey(userId: string): string {
  return `aplicativo-2-0:google-token:${userId}`
}
function connectedKey(userId: string): string {
  return `aplicativo-2-0:google-ligado:${userId}`
}

/** Token ainda válido deste utilizador, ou null. */
export function getStoredGoogleToken(userId: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(tokenKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredToken
    // Margem de 60s para não usar um token prestes a expirar.
    if (!parsed.accessToken || parsed.expiresAt <= Date.now() + 60_000) return null
    return parsed.accessToken
  } catch {
    return null
  }
}

function storeToken(userId: string, accessToken: string, expiresInSeconds: number): void {
  try {
    const stored: StoredToken = {
      accessToken,
      expiresAt: Date.now() + Math.max(60, expiresInSeconds) * 1000,
    }
    window.sessionStorage.setItem(tokenKey(userId), JSON.stringify(stored))
    window.localStorage.setItem(connectedKey(userId), '1')
  } catch {
    /* sem armazenamento: a ligação vale só enquanto a página viver */
  }
}

function clearToken(userId: string, forgetConnection: boolean): void {
  try {
    window.sessionStorage.removeItem(tokenKey(userId))
    if (forgetConnection) window.localStorage.removeItem(connectedKey(userId))
  } catch {
    /* ignora */
  }
}

/** Este utilizador já ligou o Google neste dispositivo (para renovar em silêncio)? */
export function wasGoogleConnected(userId: string): boolean {
  try {
    return window.localStorage.getItem(connectedKey(userId)) === '1'
  } catch {
    return false
  }
}

/* ================= Google Identity Services ================= */

interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

interface TokenClient {
  requestAccessToken: (overrides?: { prompt?: string }) => void
}

interface GoogleAccounts {
  oauth2: {
    initTokenClient: (config: {
      client_id: string
      scope: string
      callback: (resp: TokenResponse) => void
      error_callback?: (err: { type?: string; message?: string }) => void
    }) => TokenClient
    revoke: (token: string, done?: () => void) => void
  }
}

declare global {
  interface Window {
    google?: { accounts: GoogleAccounts }
  }
}

let gisPromise: Promise<GoogleAccounts> | null = null

function loadGis(): Promise<GoogleAccounts> {
  if (window.google?.accounts) return Promise.resolve(window.google.accounts)
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.onload = () => {
        if (window.google?.accounts) resolve(window.google.accounts)
        else reject(new Error('Não foi possível carregar o início de sessão do Google.'))
      }
      script.onerror = () => {
        gisPromise = null
        reject(new Error('Não foi possível carregar o início de sessão do Google. Verifica a internet.'))
      }
      document.head.appendChild(script)
    })
  }
  return gisPromise
}

function tokenErrorMessage(resp: TokenResponse): string {
  const code = resp.error ?? ''
  if (code === 'access_denied')
    return 'Não autorizaste o acesso ao Google Calendar. Sem essa autorização, os teus eventos do Google não aparecem aqui.'
  if (code === 'popup_closed' || code === 'popup_failed_to_open')
    return 'A janela do Google foi fechada antes de terminar. Tenta outra vez.'
  if (code === 'immediate_failed' || code === 'interaction_required')
    return 'A sessão do Google expirou. Toca em «Ligar Google Calendar» para ligares outra vez.'
  return resp.error_description
    ? `O Google recusou a ligação: ${resp.error_description}`
    : 'O Google recusou a ligação. Tenta outra vez.'
}

/**
 * Pede um token ao Google para este utilizador.
 * - interativo=true: mostra o consentimento e deixa escolher a conta
 *   Google (cada pessoa liga a sua).
 * - interativo=false: renovação silenciosa (só funciona se já houve
 *   consentimento nesta conta/dispositivo).
 */
export async function connectGoogleCalendar(
  userId: string,
  interativo: boolean,
): Promise<string> {
  if (!googleConfigured) throw new Error('Ligação Google por configurar.')
  const accounts = await loadGis()
  return new Promise<string>((resolve, reject) => {
    const client = accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: GOOGLE_SCOPE,
      callback: (resp) => {
        if (resp.access_token) {
          storeToken(userId, resp.access_token, resp.expires_in ?? 3600)
          resolve(resp.access_token)
        } else {
          reject(new Error(tokenErrorMessage(resp)))
        }
      },
      error_callback: (err) => {
        if (err.type === 'popup_closed')
          reject(new Error('A janela do Google foi fechada antes de terminar. Tenta outra vez.'))
        else if (err.type === 'popup_failed_to_open')
          reject(new Error('O navegador bloqueou a janela do Google. Permite janelas pop-up para este site e tenta outra vez.'))
        else reject(new Error('Não foi possível ligar ao Google. Tenta outra vez.'))
      },
    })
    client.requestAccessToken({ prompt: interativo ? 'select_account' : '' })
  })
}

/** Desliga: revoga o token no Google (quando possível) e limpa o dispositivo. */
export async function disconnectGoogleCalendar(userId: string): Promise<void> {
  const token = getStoredGoogleToken(userId)
  clearToken(userId, true)
  if (!token) return
  try {
    const accounts = await loadGis()
    await new Promise<void>((resolve) => {
      accounts.oauth2.revoke(token, () => resolve())
      // Não ficar à espera para sempre da revogação.
      setTimeout(resolve, 2500)
    })
  } catch {
    /* o token expira sozinho em ~1 hora */
  }
}

/* ================= API do Google Calendar ================= */

export class GoogleApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** O evento já não existe no Google (apagado lá, ex.: app do telefone). */
export function isGoogleDeletedError(err: unknown): boolean {
  return err instanceof GoogleApiError && (err.status === 404 || err.status === 410)
}

async function googleFetch(
  userId: string,
  token: string,
  path: string,
  init?: RequestInit,
): Promise<Record<string, unknown>> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      // Nunca servir da cache do navegador: alterações feitas na app
      // Google Calendar do telefone têm de aparecer logo na próxima busca.
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    })
  } catch {
    throw new GoogleApiError('Sem ligação ao Google. Verifica a internet e tenta outra vez.', 0)
  }
  if (res.status === 204) return {}
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (res.ok) return body

  const apiError = (body.error ?? {}) as { message?: string; status?: string }
  const detail = apiError.message ?? ''
  if (res.status === 401) {
    clearToken(userId, false)
    throw new GoogleApiError(
      'A sessão do Google expirou. Toca em «Ligar Google Calendar» para ligares outra vez.',
      401,
    )
  }
  if (res.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(detail)) {
    throw new GoogleApiError(
      'A API do Google Calendar ainda não está ativada no projeto Google Cloud. Ativa-a (ver README) e tenta outra vez.',
      403,
    )
  }
  if (res.status === 403) {
    throw new GoogleApiError(
      'O Google não deu permissão para isto. Confirma que autorizaste o acesso ao calendário e tenta outra vez.',
      403,
    )
  }
  if (res.status === 404 || res.status === 410) {
    // 410 «Resource has been deleted»: já foi apagado no Google
    // (ex.: na app do telefone). Quem chama trata como já apagado.
    throw new GoogleApiError('Esse evento já foi apagado no Google Calendar.', res.status)
  }
  throw new GoogleApiError(
    detail ? `O Google devolveu um erro: ${detail}` : 'O Google devolveu um erro. Tenta outra vez.',
    res.status,
  )
}

interface GoogleEventResource {
  id?: string
  summary?: string
  description?: string
  location?: string
  htmlLink?: string
  status?: string
  start?: { dateTime?: string; date?: string }
  end?: { dateTime?: string; date?: string }
}

function googleToCalEvent(g: GoogleEventResource): CalEvent | null {
  if (!g.id || g.status === 'cancelled') return null
  const todoDia = Boolean(g.start?.date && !g.start?.dateTime)
  const inicio = todoDia
    ? new Date(`${g.start!.date}T00:00:00`)
    : new Date(g.start?.dateTime ?? Date.now())
  const fim = todoDia
    ? new Date(`${g.end?.date ?? g.start!.date}T00:00:00`)
    : new Date(g.end?.dateTime ?? inicio.getTime() + 60 * 60 * 1000)
  const detalhes = [g.location, g.description].filter(Boolean).join(' · ')
  return {
    id: `google:${g.id}`,
    tipo: 'evento',
    titulo: g.summary?.trim() || '(sem título)',
    detalhes,
    data_inicio: inicio.toISOString(),
    data_fim: (fim > inicio ? fim : new Date(inicio.getTime() + 24 * 60 * 60 * 1000)).toISOString(),
    todo_dia: todoDia,
    cor: COR_GOOGLE,
    notificacao_minutos: null,
    concluida: false,
    google_event_id: g.id,
    origem: 'google',
    html_link: g.htmlLink ?? null,
  }
}

/**
 * Eventos do calendário principal da conta Google ligada, entre duas
 * datas (recorrentes já expandidos). Só leitura nesta fase.
 */
export async function fetchGoogleEvents(
  userId: string,
  token: string,
  timeMin: Date,
  timeMax: Date,
): Promise<CalEvent[]> {
  const out: CalEvent[] = []
  let pageToken = ''
  do {
    const params = new URLSearchParams({
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: 'true',
      // Apagados no Google não voltam: desaparecem também aqui.
      showDeleted: 'false',
      orderBy: 'startTime',
      maxResults: '2500',
    })
    if (pageToken) params.set('pageToken', pageToken)
    const body = await googleFetch(userId, token, `?${params.toString()}`)
    const items = (body.items ?? []) as GoogleEventResource[]
    for (const item of items) {
      const ev = googleToCalEvent(item)
      if (ev) out.push(ev)
    }
    pageToken = typeof body.nextPageToken === 'string' ? body.nextPageToken : ''
  } while (pageToken)
  return out.sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
}

/** Corpo de evento para a API do Google a partir de um evento da app. */
function calEventToGoogle(ev: CalEvent): Record<string, unknown> {
  const inicio = new Date(ev.data_inicio)
  const fim = new Date(ev.data_fim)
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const body: Record<string, unknown> = {
    summary: ev.tipo === 'aniversario' ? `🎂 ${ev.titulo}` : ev.titulo,
    description: ev.detalhes || undefined,
  }
  if (ev.todo_dia || ev.tipo === 'aniversario') {
    // No Google, o fim de todo o dia é exclusivo (dia seguinte).
    let fimDia = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate())
    const inicioDia = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate())
    if (fimDia <= inicioDia) fimDia = new Date(inicioDia.getTime() + 24 * 60 * 60 * 1000)
    body.start = { date: chaveDia(inicioDia) }
    body.end = { date: chaveDia(fimDia) }
    if (ev.tipo === 'aniversario') body.recurrence = ['RRULE:FREQ=YEARLY']
  } else {
    body.start = { dateTime: inicio.toISOString(), timeZone }
    body.end = { dateTime: fim.toISOString(), timeZone }
  }
  if (ev.notificacao_minutos !== null) {
    body.reminders = {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: ev.notificacao_minutos }],
    }
  }
  return body
}

/** Cria o evento no Google Calendar e devolve o id lá. */
export async function createGoogleEvent(
  userId: string,
  token: string,
  ev: CalEvent,
): Promise<string> {
  const body = await googleFetch(userId, token, '', {
    method: 'POST',
    body: JSON.stringify(calEventToGoogle(ev)),
  })
  if (typeof body.id !== 'string') throw new GoogleApiError('O Google não confirmou a criação do evento.', 0)
  return body.id
}

/** Atualiza no Google um evento criado/sincronizado a partir da app. */
export async function updateGoogleEvent(
  userId: string,
  token: string,
  googleEventId: string,
  ev: CalEvent,
): Promise<void> {
  await googleFetch(userId, token, `/${encodeURIComponent(googleEventId)}`, {
    method: 'PUT',
    body: JSON.stringify(calEventToGoogle(ev)),
  })
}

/** Apaga no Google um evento criado/sincronizado a partir da app. */
export async function deleteGoogleEvent(
  userId: string,
  token: string,
  googleEventId: string,
): Promise<void> {
  try {
    await googleFetch(userId, token, `/${encodeURIComponent(googleEventId)}`, { method: 'DELETE' })
  } catch (err) {
    // Já não existir no Google (404) ou já ter sido apagado lá (410
    // «Resource has been deleted») conta como apagado: sucesso silencioso.
    if (err instanceof GoogleApiError && (err.status === 404 || err.status === 410)) return
    throw err
  }
}
