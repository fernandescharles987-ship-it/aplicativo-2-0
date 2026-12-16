/**
 * Rótulos honestos da página de perfil, derivados apenas dos
 * metadados reais da conta Supabase. Sem inventar método de
 * entrada nem data de adesão quando a conta não os expõe.
 */

export interface ContaParaPerfil {
  created_at?: string | null
  app_metadata?: {
    provider?: unknown
    providers?: unknown
  } | null
  identities?: Array<{ provider?: unknown }> | null
}

function providersDaConta(user: ContaParaPerfil): string[] {
  const encontrados = new Set<string>()
  for (const identity of user.identities ?? []) {
    if (typeof identity.provider === 'string' && identity.provider) {
      encontrados.add(identity.provider.toLowerCase())
    }
  }
  const providers = user.app_metadata?.providers
  if (Array.isArray(providers)) {
    for (const provider of providers) {
      if (typeof provider === 'string' && provider) encontrados.add(provider.toLowerCase())
    }
  }
  const provider = user.app_metadata?.provider
  if (typeof provider === 'string' && provider) encontrados.add(provider.toLowerCase())
  return [...encontrados]
}

/** «Google», «Email e palavra-passe», ambos, ou null se desconhecido. */
export function metodoEntrada(user: ContaParaPerfil): string | null {
  const providers = providersDaConta(user)
  const google = providers.includes('google')
  const email = providers.includes('email')
  if (google && email) return 'Google e email'
  if (google) return 'Google'
  if (email) return 'Email e palavra-passe'
  return null
}

/** Data de criação da conta, ou null se ausente/inválida. */
export function membroDesde(user: ContaParaPerfil): Date | null {
  if (!user.created_at) return null
  const data = new Date(user.created_at)
  return Number.isNaN(data.getTime()) ? null : data
}
