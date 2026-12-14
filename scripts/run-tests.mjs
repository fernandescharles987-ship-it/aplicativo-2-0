// Compila os testes TypeScript com o esbuild (já vem com o Vite) e corre-os.
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = join(mkdtempSync(join(tmpdir(), 'app2-tests-')), 'logic.test.mjs')
await build({
  entryPoints: ['tests/logic.test.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: out,
  define: {
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""',
    'import.meta.env.BASE_URL': '"/"',
    'import.meta.env.DEV': 'false',
    'import.meta.env.PROD': 'true',
  },
  logLevel: 'silent',
})
execFileSync(process.execPath, [out], { stdio: 'inherit' })
