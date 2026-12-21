// Guarda contra publicar o build errado: o index.html tem de apontar
// para os assets com a base esperada ('/' no domínio oficial,
// '/aplicativo-2-0/' no GitHub Pages). Sem isto, o JS dá 404 e a
// página fica vazia — foi o que aconteceu em 2026-12-21.
import { readFileSync } from 'node:fs'

const expected = process.argv[2]
if (!expected) {
  console.error('Uso: node scripts/check-base.mjs <base-esperada>')
  process.exit(1)
}
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')
const refs = [...html.matchAll(/(?:src|href)="([^"]*assets\/[^"]*)"/g)].map((m) => m[1])
if (refs.length === 0) {
  console.error('check-base: nenhum asset encontrado em dist/index.html')
  process.exit(1)
}
const bad = refs.filter((r) => !r.startsWith(`${expected}assets/`))
if (bad.length > 0) {
  console.error(`check-base: base errada. Esperado "${expected}assets/...", encontrado: ${bad.join(', ')}`)
  process.exit(1)
}
console.log(`check-base OK: ${refs.join(', ')}`)
