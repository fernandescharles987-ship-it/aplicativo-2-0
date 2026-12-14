/**
 * Pesquisa global: normalização e ordenação puras (testáveis).
 * Ignora acentos e maiúsculas; prefixos e inícios de palavra sobem.
 */

export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

/** Pontuação de relevância; -1 = sem correspondência. */
export function searchScore(query: string, ...fields: string[]): number {
  const q = normalizeSearch(query)
  if (!q) return 0
  const terms = q.split(' ')
  let total = 0
  for (const term of terms) {
    let best = -1
    for (const field of fields) {
      const f = normalizeSearch(field)
      if (!f) continue
      if (f === term) best = Math.max(best, 100)
      else if (f.startsWith(term)) best = Math.max(best, 80)
      else if (f.split(' ').some((w) => w.startsWith(term))) best = Math.max(best, 60)
      else if (f.includes(term)) best = Math.max(best, 40)
    }
    if (best < 0) return -1
    total += best
  }
  return total
}

export interface Searchable<T> {
  item: T
  fields: string[]
}

/** Filtra e ordena por relevância; sem consulta devolve a ordem original. */
export function rankSearch<T>(query: string, entries: Searchable<T>[], limit = 12): T[] {
  if (!normalizeSearch(query)) return entries.slice(0, limit).map((e) => e.item)
  return entries
    .map((e, i) => ({ item: e.item, score: searchScore(query, ...e.fields), i }))
    .filter((e) => e.score >= 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((e) => e.item)
}
