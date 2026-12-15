import assert from 'node:assert/strict'
import { reconcile } from '../src/lib/syncMerge'
import { feriadosDoAno, chaveDia } from '../src/lib/calendar'
import {
  parseEur, formatEur, centsToInput, savedCents, spentCents, achievedCents,
  remainingCents, goalProgress, isConcluido, monthsToFinish, novoObjetivo,
  type GoalMovement,
} from '../src/lib/goals'

let passed = 0
function check(nome: string, fn: () => void) {
  fn(); passed++; console.log(`ok - ${nome}`)
}

/* Sincronização: as regras oficiais */
check('eliminação confirmada não ressuscita de cache antiga', () => {
  const r = reconcile([], [{ id: 'a', updated_at: '2026-12-14T10:00:00Z' }], [])
  assert.equal(r.merged.length, 0)
  assert.deepEqual(r.droppedLocal, ['a'])
  assert.equal(r.toPush.length, 0)
})
check('pendente offline sobe para o servidor', () => {
  const r = reconcile([], [{ id: 'b', updated_at: '2026-12-14T10:00:00Z' }], ['b'])
  assert.equal(r.merged.length, 1)
  assert.equal(r.toPush.length, 1)
})
check('tombstone esconde e nunca reenvia', () => {
  const r = reconcile([{ id: 'c' }], [{ id: 'c' }], ['c'], ['c'])
  assert.equal(r.merged.length, 0)
  assert.equal(r.toPush.length, 0)
})
check('edição pendente mais recente ganha', () => {
  const r = reconcile(
    [{ id: 'd', updated_at: '2026-12-14T10:00:00Z', v: 1 }],
    [{ id: 'd', updated_at: '2026-12-14T11:00:00Z', v: 2 }],
    ['d'],
  )
  assert.equal((r.merged[0] as { v: number }).v, 2)
  assert.equal(r.toPush.length, 1)
})
check('edição pendente antiga perde com conflito assinalado', () => {
  const r = reconcile(
    [{ id: 'e', updated_at: '2026-12-14T12:00:00Z', v: 3 }],
    [{ id: 'e', updated_at: '2026-12-14T11:00:00Z', v: 2 }],
    ['e'],
  )
  assert.equal((r.merged[0] as { v: number }).v, 3)
  assert.deepEqual(r.conflicts, ['e'])
  assert.equal(r.toPush.length, 0)
})
check('criação noutro dispositivo aparece', () => {
  const r = reconcile([{ id: 'f' }], [], [])
  assert.equal(r.merged.length, 1)
})

/* Euros pt-PT */
check('parseEur aceita formatos pt-PT', () => {
  assert.equal(parseEur('1 234,56'), 123456)
  assert.equal(parseEur('500 €'), 50000)
  assert.equal(parseEur('1234.56'), 123456)
  assert.equal(parseEur('abc'), null)
  assert.equal(parseEur(''), null)
})
check('formatEur e centsToInput', () => {
  assert.ok(formatEur(123456).includes('1'))
  assert.equal(centsToInput(123456), '1234,56')
  assert.equal(centsToInput(0), '')
})

/* Objetivos: reservado vs gasto */
const goal = novoObjetivo({ nome: 'Teste', valor_alvo_cents: 68700 })
const movs: GoalMovement[] = [
  { id: 'm1', goal_id: goal.id, valor_cents: 26200, nota: '', created_at: '2026-12-01', tipo: 'deposito', autor: '', updated_at: '' },
  { id: 'm2', goal_id: goal.id, valor_cents: -10000, nota: 'inscrição', created_at: '2026-12-02', tipo: 'gasto', autor: '', updated_at: '' },
]
check('gasto sai da reserva mas conta para a meta', () => {
  assert.equal(savedCents(goal.id, movs), 16200)
  assert.equal(spentCents(goal.id, movs), 10000)
  assert.equal(achievedCents(goal.id, movs), 26200)
  assert.equal(remainingCents(goal, movs), 42500)
  assert.equal(Math.round(goalProgress(goal, movs)), 38)
  assert.equal(isConcluido(goal, movs), false)
})
check('simulador de meses', () => {
  assert.equal(monthsToFinish(380000, 10000), 38)
  assert.equal(monthsToFinish(0, 10000), 0)
  assert.equal(monthsToFinish(10000, 0), null)
})

/* Feriados de Portugal */
check('feriados fixos e móveis', () => {
  const f2026 = feriadosDoAno(2026).map((f) => f.data)
  assert.ok(f2026.includes('2026-01-01'))
  assert.ok(f2026.includes('2026-12-25'))
  assert.ok(f2026.includes('2026-04-03')) // Sexta-feira Santa 2026
  assert.ok(f2026.includes('2026-06-04')) // Corpo de Deus 2026
  assert.equal(chaveDia(new Date(2026, 11, 14)), '2026-12-14')
})


/* Login Google: erro no regresso do OAuth */
{
  const { oauthReturnError } = await import('../src/lib/supabase')
  check('oauth cancelado (hash)', () => {
    const msg = oauthReturnError('#error=access_denied&error_description=User+cancelled', '')
    assert.ok(msg.includes('cancelado'))
  })
  check('oauth fornecedor desativado (query)', () => {
    const msg = oauthReturnError('', '?error=server_error&error_description=provider+is+not+enabled')
    assert.ok(msg.includes('ainda não está ativo'))
  })
  check('oauth sucesso não inventa erro', () => {
    assert.equal(oauthReturnError('#access_token=abc&token_type=bearer', ''), '')
    assert.equal(oauthReturnError('', ''), '')
  })
}

/* Sessão por inatividade (10 min) */
{
  const {
    SESSION_INACTIVITY_MS, parseActivityRecord, effectiveLastActivity, isSessionExpired,
  } = await import('../src/lib/sessionActivity')
  const t0 = Date.parse('2026-12-15T18:00:00Z')
  check('sessão: 10 minutos é o limite', () => {
    assert.equal(SESSION_INACTIVITY_MS, 600_000)
    assert.equal(isSessionExpired(t0, t0 + 9 * 60_000), false)
    assert.equal(isSessionExpired(t0, t0 + 10 * 60_000), true)
    assert.equal(isSessionExpired(t0, t0 + 11 * 60_000), true)
  })
  check('sessão: atividade renova o prazo', () => {
    // Toque aos 9 min: o prazo passa a contar desse instante.
    const ultimoToque = t0 + 9 * 60_000
    assert.equal(isSessionExpired(ultimoToque, t0 + 18 * 60_000), false)
    assert.equal(isSessionExpired(ultimoToque, t0 + 19 * 60_000), true)
  })
  check('sessão: regresso após ausência longa expira', () => {
    const record = parseActivityRecord(JSON.stringify({ userId: 'u1', lastActivity: t0 }))
    const last = effectiveLastActivity(record, 'u1', '2026-12-15T17:00:00Z')
    assert.equal(last, t0)
    assert.equal(isSessionExpired(last as number, t0 + 25 * 60_000), true)
  })
  check('sessão: entrada nova não expira por registo antigo', () => {
    const record = { userId: 'u1', lastActivity: t0 }
    // Login (email/Google) posterior ao registo conta como atividade.
    const last = effectiveLastActivity(record, 'u1', '2026-12-15T18:30:00Z')
    assert.equal(last, Date.parse('2026-12-15T18:30:00Z'))
    assert.equal(isSessionExpired(last as number, Date.parse('2026-12-15T18:35:00Z')), false)
  })
  check('sessão: registo de outra conta ou inválido não conta', () => {
    assert.equal(effectiveLastActivity({ userId: 'outro', lastActivity: t0 }, 'u1', null), null)
    assert.equal(effectiveLastActivity(null, 'u1', null), null)
    assert.equal(parseActivityRecord('não é json'), null)
    assert.equal(parseActivityRecord('{"userId":"u1"}'), null)
    assert.equal(parseActivityRecord(null), null)
  })
}

console.log(`\n${passed} testes passaram.`)
