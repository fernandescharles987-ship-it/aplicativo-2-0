import { supabase } from './supabase'

/**
 * Escrita confirmada com controlo de conflitos (regras oficiais de
 * sincronização, 2026-12-14):
 *
 * - Uma alteração só está guardada quando o Supabase a confirma
 *   (a linha gravada é lida de volta com .select()).
 * - Editar a partir de uma cópia antiga nunca sobrescreve uma edição
 *   mais recente feita noutro dispositivo: a atualização é condicional
 *   à versão base que o utilizador estava a ver (`baseUpdatedAt`).
 *   Se a versão no servidor já mudou, devolve 'conflito' com a linha
 *   atual do servidor — quem chama mostra a versão do servidor e avisa.
 * - Se o registo foi apagado noutro dispositivo entretanto, devolve
 *   'apagado': a eliminação confirmada ganha e nada ressuscita.
 * - Registos novos (sem base) são inseridos; se o id já existir no
 *   servidor, é conflito, não sobrescrita silenciosa.
 * - Pendentes offline já reconciliados por updated_at sobem com
 *   condição `updated_at < carimbo local` (`antesDe`), para uma
 *   edição concorrente que chegue entre a leitura e a escrita também
 *   não ser sobrescrita.
 */

export type WriteResult =
  | { estado: 'ok'; linha: Record<string, unknown> }
  | { estado: 'conflito'; linha: Record<string, unknown> }
  | { estado: 'apagado' }
  | { estado: 'erro'; erro: unknown }

export interface WriteOptions {
  /** Versão (updated_at) que o utilizador estava a ver ao editar. */
  baseUpdatedAt?: string | null
  /** Pendente reconciliado: só grava se o servidor for mais antigo. */
  antesDe?: string | null
  /** Coluna do dono (profiles usa `id`, as outras `user_id`). */
  ownerColumn?: string
}

async function lerLinha(
  table: string,
  id: string,
  userId: string,
  ownerColumn: string,
): Promise<Record<string, unknown> | null> {
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('id', id)
    .eq(ownerColumn, userId)
    .maybeSingle()
  if (error) throw error
  return (data as Record<string, unknown> | null) ?? null
}

export async function confirmedWrite(
  table: string,
  row: Record<string, unknown>,
  userId: string,
  options: WriteOptions = {},
): Promise<WriteResult> {
  const ownerColumn = options.ownerColumn ?? 'user_id'
  const id = String(row.id)
  try {
    if (options.baseUpdatedAt || options.antesDe) {
      let query = supabase
        .from(table)
        .update(row)
        .eq('id', id)
        .eq(ownerColumn, userId)
      query = options.baseUpdatedAt
        ? query.eq('updated_at', options.baseUpdatedAt)
        : query.lt('updated_at', options.antesDe as string)
      const { data, error } = await query.select('*')
      if (error) return { estado: 'erro', erro: error }
      if (data && data.length > 0) {
        return { estado: 'ok', linha: data[0] as Record<string, unknown> }
      }
      // Nenhuma linha atualizada: ou foi apagado, ou a versão mudou,
      // ou ainda nunca chegou ao servidor (criado offline).
      const atual = await lerLinha(table, id, userId, ownerColumn)
      if (atual) {
        // Existe com outra versão: edição concorrente, o servidor ganha.
        // (Quem chama só passa `baseUpdatedAt` para registos já
        // confirmados pelo servidor; pendentes offline usam `antesDe`.)
        return { estado: 'conflito', linha: atual }
      }
      if (options.baseUpdatedAt) {
        // Tinha versão base conhecida e sumiu: foi apagado noutro
        // dispositivo. A eliminação ganha; não recriar.
        return { estado: 'apagado' }
      }
      // Pendente que nunca chegou ao servidor: inserir agora.
    }
    const { data, error } = await supabase.from(table).insert(row).select('*')
    if (error) {
      // Id já existe (criado noutro dispositivo/sincronização antiga):
      // conflito, nunca sobrescrever às cegas.
      const atual = await lerLinha(table, id, userId, ownerColumn).catch(() => null)
      if (atual) return { estado: 'conflito', linha: atual }
      return { estado: 'erro', erro: error }
    }
    return { estado: 'ok', linha: (data?.[0] ?? row) as Record<string, unknown> }
  } catch (erro) {
    return { estado: 'erro', erro }
  }
}

/**
 * Eliminação confirmada: só está apagado quando o Supabase responde
 * sem erro. Apagar o que já foi apagado noutro dispositivo também é
 * confirmação (0 linhas, sem erro) — a eliminação mantém-se.
 */
export async function confirmedDelete(
  table: string,
  id: string,
  userId: string,
  ownerColumn = 'user_id',
): Promise<boolean> {
  try {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq('id', id)
      .eq(ownerColumn, userId)
      .select('id')
    return !error
  } catch {
    return false
  }
}
