import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { confirmedWrite } from './confirmedWrite'

export type Genero = 'feminino' | 'masculino' | 'outro' | 'prefiro_nao_dizer'

export interface ProfileData {
  nome: string
  data_nascimento: string
  genero: Genero | ''
  foto_url: string | null
  foto_base64: string | null
  perfil_completo: boolean
  /** Versão no servidor (controlo de conflitos entre dispositivos). */
  updated_at?: string
}

export interface ProfileLookup {
  profile: ProfileData | null
  /** true quando há alteração ainda não confirmada pelo Supabase. */
  localOnly: boolean
  /** Aviso de conflito: edição deste dispositivo perdeu para outra mais recente. */
  conflito?: string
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
function pendingKey(userId: string): string {
  return `aplicativo-2-0:perfil-pendente:${userId}`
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

/**
 * Pendente: perfil criado/editado neste dispositivo que o Supabase
 * ainda não confirmou. Só com esta marca a cópia local pode subir;
 * cache antiga sem marca nunca substitui o servidor (regra 2).
 */
function readPending(userId: string): boolean {
  try {
    return window.localStorage.getItem(pendingKey(userId)) === '1'
  } catch {
    return false
  }
}
function writePending(userId: string, on: boolean): void {
  try {
    if (on) window.localStorage.setItem(pendingKey(userId), '1')
    else window.localStorage.removeItem(pendingKey(userId))
  } catch {
    /* ignora */
  }
}

function metadataName(user: User): string {
  const meta = user.user_metadata ?? {}
  const value = meta.display_name ?? meta.full_name ?? meta.name
  return typeof value === 'string' ? value : ''
}

function rowToProfile(row: Record<string, unknown>): ProfileData {
  return {
    nome: String(row.nome ?? ''),
    data_nascimento: row.data_nascimento ? String(row.data_nascimento).slice(0, 10) : '',
    genero: (row.genero as Genero | null) ?? '',
    foto_url: row.foto_url ? String(row.foto_url) : null,
    foto_base64: row.foto_base64 ? String(row.foto_base64) : null,
    perfil_completo: Boolean(row.perfil_completo),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  }
}

function profileToRow(userId: string, profile: ProfileData): Record<string, unknown> {
  return {
    id: userId,
    nome: profile.nome.trim(),
    data_nascimento: profile.data_nascimento || null,
    genero: profile.genero || null,
    foto_url: profile.foto_url,
    foto_base64: profile.foto_base64,
    perfil_completo: true,
    updated_at: profile.updated_at ?? new Date().toISOString(),
  }
}

/**
 * Procura o perfil do utilizador. O Supabase é a fonte oficial:
 * - havendo linha no servidor, é essa que vale (alterações de outro
 *   dispositivo são recebidas), salvo edição local pendente mais
 *   recente, que sobe com escrita condicional;
 * - edição local pendente mais antiga do que o servidor perde, com
 *   aviso de conflito;
 * - sem linha no servidor, a cópia local só sobe se estiver marcada
 *   pendente (criada/editada offline). Cache antiga sem marca nunca
 *   é enviada automaticamente nem substitui o servidor.
 */
export async function fetchProfile(user: User): Promise<ProfileLookup> {
  const local = readLocal(user.id)
  const pendente = readPending(user.id)
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('nome, data_nascimento, genero, foto_url, foto_base64, perfil_completo, updated_at')
      .eq('id', user.id)
      .maybeSingle()

    if (error) return { profile: local, localOnly: pendente || Boolean(local?.perfil_completo) }

    if (data) {
      const servidor = rowToProfile(data as Record<string, unknown>)
      if (pendente && local?.perfil_completo) {
        const carimboLocal = local.updated_at ?? ''
        const carimboServidor = servidor.updated_at ?? ''
        if (carimboLocal > carimboServidor) {
          const res = await confirmedWrite('profiles', profileToRow(user.id, local), user.id, {
            antesDe: carimboLocal,
            ownerColumn: 'id',
          })
          if (res.estado === 'ok') {
            writePending(user.id, false)
            const confirmado = rowToProfile(res.linha)
            writeLocal(user.id, confirmado)
            return { profile: confirmado, localOnly: false }
          }
          if (res.estado === 'conflito') {
            writePending(user.id, false)
            const atual = rowToProfile(res.linha)
            writeLocal(user.id, atual)
            return {
              profile: atual,
              localOnly: false,
              conflito:
                'O perfil foi alterado noutro dispositivo entretanto. Ficou a versão mais recente.',
            }
          }
          return { profile: local, localOnly: true }
        }
        // Pendente mais antigo do que o servidor: perde, com aviso.
        writePending(user.id, false)
        writeLocal(user.id, servidor)
        return {
          profile: servidor,
          localOnly: false,
          conflito:
            'O perfil foi alterado noutro dispositivo entretanto. Ficou a versão mais recente; a alteração deste dispositivo não foi guardada.',
        }
      }
      writeLocal(user.id, servidor)
      return { profile: servidor, localOnly: false }
    }

    // Sem linha no servidor.
    if (pendente && local?.perfil_completo) {
      const res = await confirmedWrite('profiles', profileToRow(user.id, local), user.id, {
        ownerColumn: 'id',
      })
      if (res.estado === 'ok') {
        writePending(user.id, false)
        const confirmado = rowToProfile(res.linha)
        writeLocal(user.id, confirmado)
        return { profile: confirmado, localOnly: false }
      }
      if (res.estado === 'conflito') {
        writePending(user.id, false)
        const atual = rowToProfile(res.linha)
        writeLocal(user.id, atual)
        return { profile: atual, localOnly: false }
      }
      return { profile: local, localOnly: true }
    }
    // Cópia local sem marca de pendente e sem linha no servidor: não
    // sobe sozinha (pode ser cache antiga). Mostra-se como pendente
    // de confirmação; guardar explicitamente é que a envia.
    return { profile: local, localOnly: Boolean(local?.perfil_completo) }
  } catch {
    return { profile: local, localOnly: pendente || Boolean(local?.perfil_completo) }
  }
}

/**
 * Guarda o perfil com confirmação do Supabase e controlo de
 * conflitos (versão base = updated_at que o utilizador estava a
 * ver). Sem confirmação, fica marcado pendente e localOnly=true —
 * a interface avisa e a próxima sincronização tenta outra vez.
 */
export async function saveProfile(
  user: User,
  profile: ProfileData,
): Promise<{ localOnly: boolean; conflito?: string; profile: ProfileData }> {
  const base = profile.updated_at
  const eraPendente = readPending(user.id)
  const complete: ProfileData = {
    ...profile,
    perfil_completo: true,
    updated_at: new Date().toISOString(),
  }
  writeLocal(user.id, complete)
  writePending(user.id, true)
  const opcoes = base && !eraPendente
    ? { baseUpdatedAt: base, ownerColumn: 'id' }
    : base
      ? { antesDe: complete.updated_at, ownerColumn: 'id' }
      : { ownerColumn: 'id' }
  const res = await confirmedWrite('profiles', profileToRow(user.id, complete), user.id, opcoes)
  if (res.estado === 'ok') {
    writePending(user.id, false)
    const confirmado = rowToProfile(res.linha)
    writeLocal(user.id, confirmado)
    return { localOnly: false, profile: confirmado }
  }
  if (res.estado === 'conflito') {
    writePending(user.id, false)
    const atual = rowToProfile(res.linha)
    writeLocal(user.id, atual)
    return {
      localOnly: false,
      profile: atual,
      conflito:
        'O perfil foi alterado noutro dispositivo entretanto. Ficou a versão mais recente; a tua alteração não foi guardada.',
    }
  }
  if (res.estado === 'apagado') {
    // Linha apagada no servidor entretanto: recriar é decisão
    // explícita de guardar, feita agora pelo utilizador.
    const retry = await confirmedWrite('profiles', profileToRow(user.id, complete), user.id, {
      ownerColumn: 'id',
    })
    if (retry.estado === 'ok') {
      writePending(user.id, false)
      const confirmado = rowToProfile(retry.linha)
      writeLocal(user.id, confirmado)
      return { localOnly: false, profile: confirmado }
    }
  }
  return { localOnly: true, profile: complete }
}

function metadataPhoto(user: User): string | null {
  const meta = user.user_metadata ?? {}
  const value = meta.avatar_url ?? meta.picture
  return typeof value === 'string' && value.startsWith('https://') ? value : null
}

/**
 * Dados iniciais sugeridos a partir da conta (criar conta / Google):
 * nome e foto vêm da conta Google quando existem; a página única de
 * primeiros dados continua a pedir o resto e deixa trocar a foto.
 */
export function initialProfile(user: User, existing: ProfileData | null): ProfileData {
  if (existing) {
    if (!existing.nome && !existing.foto_url && !existing.foto_base64) {
      return { ...existing, nome: metadataName(user), foto_url: metadataPhoto(user) }
    }
    return existing
  }
  return { ...EMPTY, nome: metadataName(user), foto_url: metadataPhoto(user) }
}
