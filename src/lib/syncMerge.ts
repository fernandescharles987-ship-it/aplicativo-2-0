/**
 * Reconciliação servidor ↔ cache local (multi-dispositivo).
 *
 * Regra central, aprendida com um bug real (2026-12-14): o servidor é a
 * fonte de verdade. Um registo que existe na cache local mas já não
 * existe no servidor foi APAGADO (neste ou noutro dispositivo) e tem de
 * desaparecer também da cache — nunca ser reenviado para o servidor.
 * Só volta a subir quem estiver marcado como PENDENTE: criado/editado
 * neste dispositivo e ainda nunca confirmado pelo servidor (offline,
 * falha de rede, tabela por criar…).
 *
 * Edições concorrentes ao mesmo registo: última escrita ganha, por
 * updated_at. Uma edição local pendente mais antiga do que a versão do
 * servidor perde e deixa de estar pendente, sem ressuscitar nada.
 */

export interface SyncItem {
  id: string
  updated_at?: string
  created_at?: string
}

export interface ReconcileResult<T> {
  /** Estado final a mostrar e a guardar na cache local. */
  merged: T[]
  /** Registos locais pendentes que têm de subir para o servidor. */
  toPush: T[]
  /** Ids locais descartados por já não existirem no servidor (apagados). */
  droppedLocal: string[]
  /**
   * Ids de edições locais pendentes que perderam para uma versão mais
   * recente do servidor (outro dispositivo editou entretanto). Quem
   * chama avisa o utilizador; a versão do servidor é a que fica.
   */
  conflicts: string[]
}

function stamp(item: SyncItem): string {
  return item.updated_at ?? item.created_at ?? ''
}

/**
 * Junta a lista do servidor com a cache local.
 *
 * - `pendingIds`: ids criados/editados aqui e ainda não confirmados.
 * - `tombstoneIds`: ids apagados aqui à espera de o servidor confirmar
 *   o apagamento (ficam escondidos e nunca voltam a subir).
 * - `combine`: como juntar campos quando o mesmo registo existe dos
 *   dois lados (ex.: preservar extras locais que o servidor antigo
 *   ainda não conhece). Por omissão, quem ganha sobrescreve.
 */
export function reconcile<T extends SyncItem>(
  server: T[],
  local: T[],
  pendingIds: Iterable<string>,
  tombstoneIds: Iterable<string> = [],
  combine?: (serverItem: T, localItem: T, winner: 'server' | 'local') => T,
): ReconcileResult<T> {
  const pending = new Set(pendingIds)
  const tomb = new Set(tombstoneIds)
  const map = new Map<string, T>()
  for (const item of server) {
    if (!tomb.has(item.id)) map.set(item.id, item)
  }
  const toPush: T[] = []
  const droppedLocal: string[] = []
  const conflicts: string[] = []
  for (const item of local) {
    if (tomb.has(item.id)) continue
    const existing = map.get(item.id)
    if (!existing) {
      if (pending.has(item.id)) {
        // Criado/editado aqui e nunca confirmado: sobe agora.
        map.set(item.id, item)
        toPush.push(item)
      } else {
        // Já esteve sincronizado e sumiu do servidor: foi apagado.
        // Sai da cache e NÃO é reenviado (era isto que ressuscitava
        // objetivos/eventos apagados noutro dispositivo).
        droppedLocal.push(item.id)
      }
      continue
    }
    if (pending.has(item.id) && stamp(item) > stamp(existing)) {
      map.set(item.id, combine ? combine(existing, item, 'local') : item)
      toPush.push(item)
    } else {
      // Servidor ganha (inclui edição pendente local mais antiga).
      if (pending.has(item.id)) conflicts.push(item.id)
      map.set(item.id, combine ? combine(existing, item, 'server') : existing)
    }
  }
  return { merged: [...map.values()], toPush, droppedLocal, conflicts }
}
