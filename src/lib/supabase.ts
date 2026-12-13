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
    options: { redirectTo: redirectUrl() },
  })
  fail(error)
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
