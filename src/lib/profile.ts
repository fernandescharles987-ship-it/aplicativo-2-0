import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type Genero = 'feminino' | 'masculino' | 'outro' | 'prefiro_nao_dizer'

export interface ProfileData {
  nome: string
  data_nascimento: string
  genero: Genero | ''
  foto_url: string | null
  foto_base64: string | null
  perfil_completo: boolean
}

export interface ProfileLookup {
  profile: ProfileData | null
  /** true quando os dados vieram/foram guardados só neste dispositivo. */
  localOnly: boolean
}

const EMPTY: ProfileData = {
  nome: '',
  data_nascimento: '',
  genero: '',
  foto_url: null,
  foto_base64: null,
  perfil_completo: false,
}

function localKey(userId: string): string {
  return `aplicativo-2-0:perfil:${userId}`
}

function readLocal(userId: string): ProfileData | null {
  try {
    const raw = window.localStorage.getItem(localKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ProfileData>
    return { ...EMPTY, ...parsed }
  } catch {
    return null
  }
}

function writeLocal(userId: string, profile: ProfileData): void {
  try {
    window.localStorage.setItem(localKey(userId), JSON.stringify(profile))
  } catch {
    // Sem espaço/permissão no dispositivo: a gravação no servidor continua a valer.
  }
}

function metadataName(user: User): string {
  const meta = user.user_metadata ?? {}
  const value = meta.display_name ?? meta.full_name ?? meta.name
  return typeof value === 'string' ? value : ''
}

/**
 * Procura o perfil do utilizador.
 * Servidor primeiro; se a tabela `profiles` ainda não existir (SQL por
 * executar no painel Supabase) ou não houver ligação, usa a cópia local
 * deste dispositivo — sem fingir que veio do servidor.
 */
export async function fetchProfile(user: User): Promise<ProfileLookup> {
  const local = readLocal(user.id)
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('nome, data_nascimento, genero, foto_url, foto_base64, perfil_completo')
      .eq('id', user.id)
      .maybeSingle()

    if (error) return { profile: local, localOnly: true }

    if (data) {
      const profile: ProfileData = {
        nome: data.nome ?? '',
        data_nascimento: data.data_nascimento ?? '',
        genero: (data.genero as Genero | null) ?? '',
        foto_url: data.foto_url ?? null,
        foto_base64: data.foto_base64 ?? null,
        perfil_completo: Boolean(data.perfil_completo),
      }
      writeLocal(user.id, profile)
      return { profile, localOnly: false }
    }

    // Sem linha no servidor: se já completou neste dispositivo (fallback
    // anterior), tenta sincronizar agora que a tabela pode já existir.
    if (local?.perfil_completo) {
      const saved = await saveProfile(user, local)
      return { profile: local, localOnly: saved.localOnly }
    }
    return { profile: local, localOnly: false }
  } catch {
    return { profile: local, localOnly: true }
  }
}

/**
 * Guarda o perfil. Tenta o servidor; se falhar (tabela por criar, sem
 * ligação…), guarda neste dispositivo e devolve localOnly=true para a
 * interface poder ser honesta sobre onde ficou guardado.
 */
export async function saveProfile(
  user: User,
  profile: ProfileData,
): Promise<{ localOnly: boolean }> {
  const complete: ProfileData = { ...profile, perfil_completo: true }
  writeLocal(user.id, complete)
  try {
    const { error } = await supabase.from('profiles').upsert(
      {
        id: user.id,
        nome: complete.nome.trim(),
        data_nascimento: complete.data_nascimento || null,
        genero: complete.genero || null,
        foto_url: complete.foto_url,
        foto_base64: complete.foto_base64,
        perfil_completo: true,
      },
      { onConflict: 'id' },
    )
    return { localOnly: Boolean(error) }
  } catch {
    return { localOnly: true }
  }
}

/** Nome inicial sugerido a partir da conta (criar conta / Google). */
export function initialProfile(user: User, existing: ProfileData | null): ProfileData {
  if (existing) return existing
  return { ...EMPTY, nome: metadataName(user) }
}
