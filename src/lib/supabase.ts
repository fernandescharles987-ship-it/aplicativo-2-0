import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Projeto Supabase novo do Aplicativo 2.0 («financas-2-0»).
 * A chave publishable é pública por desenho (vai no browser, sob RLS);
 * nunca colocar aqui a chave secreta/service_role.
 * As variáveis VITE_ permitem trocar de projeto sem mexer no código.
 */
const FALLBACK_URL = 'https://cgadhugdqjzcgatbznyq.supabase.co'
const FALLBACK_PUBLISHABLE_KEY = 'sb_publishable_tKcSVf8m4aGcUkaV-2SwCA_1VtB3Dgq'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || FALLBACK_URL
const publishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  FALLBACK_PUBLISHABLE_KEY

export const supabaseConfigured = Boolean(url && publishableKey)

export const supabase: SupabaseClient = createClient(url, publishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

/** URL de regresso após Google/confirmação de email/recuperação (respeita a subpasta do GitHub Pages). */
function redirectUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL
}

/** Traduz os erros do Supabase Auth para pt-PT claro. */
export function authErrorMessage(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials'))
    return 'Email ou palavra-passe incorretos. Verifica e tenta outra vez.'
  if (m.includes('email not confirmed'))
    return 'Ainda não confirmaste o email. Abre a mensagem que te enviámos e toca no link de confirmação; depois entra.'
  if (m.includes('user already registered') || m.includes('already been registered'))
    return 'Já existe uma conta com este email. Entra com a tua palavra-passe ou recupera-a.'
  if (m.includes('password should be') || m.includes('password is too weak'))
    return 'A palavra-passe é demasiado fraca. Usa pelo menos 8 caracteres, com letras e números.'
  if (m.includes('unable to validate email') || m.includes('invalid email'))
    return 'Email inválido. Verifica o endereço e tenta outra vez.'
  if (m.includes('rate limit') || m.includes('too many requests'))
    return 'Demasiadas tentativas seguidas. Espera um minuto e tenta outra vez.'
  if (
    m.includes('provider is not enabled') ||
    m.includes('unsupported provider') ||
    m.includes('provider not enabled')
  )
    return 'O início de sessão com o Google ainda não está ativo neste projeto. Entra com e-mail por agora.'
  if (m.includes('access_denied') || m.includes('access denied'))
    return 'Início de sessão com o Google cancelado. Tenta outra vez ou entra com e-mail.'
  if (m.includes('redirect') && m.includes('not allowed'))
    return 'O regresso do Google não está autorizado neste projeto. Entra com e-mail por agora.'
  if (m.includes('signups not allowed') || m.includes('signup is disabled'))
    return 'A criação de contas está desativada de momento.'
  if (m.includes('failed to fetch') || m.includes('network'))
    return 'Sem ligação ao servidor. Verifica a internet e tenta outra vez.'
  return 'Algo correu mal. Tenta outra vez.'
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(authErrorMessage(error.message))
}

export async function signInWithGoogle(): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: redirectUrl(),
      // Deixar sempre escolher a conta Google (cada pessoa entra
      // com a sua; nada fica preso à conta anterior do navegador).
      queryParams: { prompt: 'select_account' },
    },
  })
  fail(error)
}

/**
 * Erro devolvido no regresso do Google (ex.: utilizador cancelou,
 * fornecedor desativado): o Supabase redireciona de volta com
 * `error`/`error_description` no hash ou na query, sem sessão.
 * Devolve a mensagem em pt-PT, ou '' se não houver erro.
 * Função pura (testável); quem chama limpa o URL.
 */
export function oauthReturnError(hash: string, search: string): string {
  const fromHash = new URLSearchParams(hash.replace(/^#/, ''))
  const fromSearch = new URLSearchParams(search.replace(/^\?/, ''))
  const error = fromHash.get('error') || fromSearch.get('error')
  if (!error) return ''
  const description =
    fromHash.get('error_description') || fromSearch.get('error_description') || ''
  return authErrorMessage(`${error} ${description}`)
}

/**
 * Lê (e limpa do URL) um eventual erro do regresso do Google,
 * para o ecrã de login o mostrar em vez de ficar em silêncio.
 * Não mexe no hash de sucesso (access_token), que o Supabase trata.
 */
export function consumeOAuthReturnError(): string {
  const message = oauthReturnError(window.location.hash, window.location.search)
  if (message) {
    window.history.replaceState(null, '', window.location.pathname)
  }
  return message
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  })
  fail(error)
}

/** Devolve true se a conta precisa de confirmação por email antes de entrar. */
export async function signUp(email: string, password: string, name: string): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      data: { display_name: name.trim() },
      emailRedirectTo: redirectUrl(),
    },
  })
  fail(error)
  return !data.session
}

export async function resetPassword(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: redirectUrl(),
  })
  fail(error)
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut()
  fail(error)
}
