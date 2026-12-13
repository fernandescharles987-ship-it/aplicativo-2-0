import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** true quando as variáveis do Supabase estão preenchidas no .env */
export const supabaseConfigured = Boolean(url && publishableKey)

/**
 * Cliente Supabase (só chave publicável, sob RLS).
 * Sem variáveis, fica null e o login mostra aviso honesto em vez de fingir.
 */
export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url!, publishableKey!)
  : null

const NOT_CONFIGURED =
  'O login ainda não está ligado neste projeto 2.0 (faltam as variáveis do Supabase no .env).'

export async function signInWithGoogle(): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED)
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })
  if (error) throw new Error(error.message)
}

export async function signIn(email: string, password: string): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED)
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new Error(error.message)
}

export async function signUp(email: string, password: string, name: string): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED)
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: name } },
  })
  if (error) throw new Error(error.message)
}

export async function resetPassword(email: string): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED)
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin,
  })
  if (error) throw new Error(error.message)
}
