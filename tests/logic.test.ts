import assert from 'node:assert/strict'
import { reconcile } from '../src/lib/syncMerge'
import {
  feriadosDoAno, chaveDia, confirmadoEm, detalhesComConfirmacao,
  detalhesSemConfirmacao, type CalEvent,
} from '../src/lib/calendar'
import {
  distanciaMetros, formatarDistancia, rotuloProximidade,
  localDoEvento, localDosDetalhes, detalhesComLocal, detalhesSemLocal,
  urlAppleMaps, urlGoogleMaps, semDuplicadosParaMapa, variantesGeocodificacao,
  urlRotaOsrm, interpretarRespostaRota, formatarDuracao,
  interpretarRespostaNominatim, interpretarRespostaPhoton, limparCacheAntiga, pontuarLocal,
} from '../src/lib/maps'
import {
  parseEur, formatEur, centsToInput, savedCents, spentCents, achievedCents,
  remainingCents, goalProgress, isConcluido, monthsToFinish, novoObjetivo,
  type GoalMovement, type GoalsState,
} from '../src/lib/goals'
import {
  saudacao, eventosDoDia, proximosEventos, objetivosEmDestaque, rotuloPrazo,
  tarefasDoDia, resumoHome, proximoEvento, rotuloContagem, miniCalendario,
  resumoObjetivosHome, semanaAtual, estadoConfirmacao, semDuplicadosHome,
} from '../src/lib/home'
import { membroDesde, metodoEntrada } from '../src/lib/profileSummary'
import {
  ajusteParaSaldoCents, extratoRecente, novaConta, novoMovimentoConta,
  saldoContaCents, saldoTotalCents, type AccountMovement,
} from '../src/lib/accounts'

import {
  ano2027, cartaoRefeicaoCents, despesasCents, faltaObjetivoCents,
  folhaInicial, ginasioMensalCents, normalizeSheet, percentagemObjetivo,
  rendimentosCents, sobraMesCents,
} from '../src/lib/budget'
import { normalizeSimulatorPrefs, simulateWorkCost, SIMULATOR_DEFAULTS } from '../src/lib/simulator'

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


/* Mapas: local do evento, distância e como chegar */
function evMapa(parcial: Partial<CalEvent>): CalEvent {
  return {
    id: 'x', tipo: 'evento', titulo: 'Aula', detalhes: '',
    data_inicio: '2026-12-17T19:00:00Z', data_fim: '2026-12-17T20:00:00Z',
    todo_dia: false, cor: '#fff', notificacao_minutos: null, concluida: false,
    ...parcial,
  }
}
check('local vem do campo do Google', () => {
  assert.equal(localDoEvento(evMapa({ local: 'EcoDrive, Casal de Cambra' })), 'EcoDrive, Casal de Cambra')
})
check('local vem da linha Local: nos detalhes', () => {
  assert.equal(localDosDetalhes('Local: Barreiro\nLevar luvas'), 'Barreiro')
  assert.equal(localDoEvento(evMapa({ detalhes: 'Local: Barreiro\nLevar luvas' })), 'Barreiro')
})
check('detalhes curtos antigos são tentados como local; notas longas não', () => {
  assert.equal(localDoEvento(evMapa({ detalhes: 'EcoDrive, Casal de Cambra' })), 'EcoDrive, Casal de Cambra')
  assert.equal(localDoEvento(evMapa({ detalhes: 'a'.repeat(120) })), '')
  assert.equal(localDoEvento(evMapa({ detalhes: '' })), '')
})
check('guardar local nos detalhes sem perder notas', () => {
  const d = detalhesComLocal('Levar luvas', 'Barreiro')
  assert.equal(d, 'Local: Barreiro\nLevar luvas')
  assert.equal(detalhesSemLocal(d), 'Levar luvas')
  assert.equal(detalhesComLocal(d, ''), 'Levar luvas')
})
check('distância em linha reta e formato pt-PT', () => {
  const canecas = { lat: 38.8019, lng: -9.2306 }
  const lisboa = { lat: 38.7223, lng: -9.1393 }
  const d = distanciaMetros(canecas, lisboa)
  assert.ok(d > 10000 && d < 14000, `distância inesperada: ${d}`)
  assert.equal(distanciaMetros(canecas, canecas), 0)
  assert.equal(formatarDistancia(350), '350 m')
  assert.equal(formatarDistancia(1234), '1,2 km')
  assert.equal(formatarDistancia(12345), '12 km')
  assert.equal(rotuloProximidade(300), 'muito perto')
  assert.equal(rotuloProximidade(1500), 'perto')
  assert.equal(rotuloProximidade(20000), 'longe')
})
check('como chegar aponta para o destino', () => {
  const destino = { lat: 38.8, lng: -9.23 }
  assert.ok(urlAppleMaps(destino, 'EcoDrive').includes('maps.apple.com'))
  assert.ok(decodeURIComponent(urlAppleMaps(destino, 'EcoDrive')).includes('38.8,-9.23'))
  assert.ok(decodeURIComponent(urlGoogleMaps(destino)).includes('38.8,-9.23'))
})

check('mapa junta cópia da app e do Google no mesmo horário, fica a com local', () => {
  const daApp = evMapa({ id: 'app1', origem: 'app', detalhes: 'Levar Licença de Aprendizagem e documento de identificação. Tolerância de atraso: 10 minutos.' })
  const doGoogle = evMapa({ id: 'g1', origem: 'google', local: 'EcoDrive, Avenida de Lisboa 127, Casal de Cambra' })
  const outra = evMapa({ id: 'app2', origem: 'app', data_inicio: '2026-12-18T19:00:00Z', data_fim: '2026-12-18T20:00:00Z' })
  const resultado = semDuplicadosParaMapa([daApp, doGoogle, outra])
  assert.deepEqual(resultado.map((ev) => ev.id), ['g1', 'app2'])
  // Dois eventos distintos da mesma origem no mesmo horário ficam os dois.
  const gemeo = evMapa({ id: 'app3', origem: 'app' })
  assert.equal(semDuplicadosParaMapa([daApp, gemeo]).length, 2)
})
check('variantes de geocodificação: morada com número vem primeiro', () => {
  // A morada é a variante que o Nominatim encontra; tentá-la
  // primeiro poupa um pedido vazio (e o espaçamento de 1 s).
  assert.deepEqual(
    variantesGeocodificacao('EcoDrive, Avenida de Lisboa 127, 2605-033 Casal de Cambra'),
    ['Avenida de Lisboa 127, 2605-033 Casal de Cambra', 'EcoDrive, Avenida de Lisboa 127, 2605-033 Casal de Cambra'],
  )
  // Sem morada com número, não se inventa outro sítio (nada de centro da vila).
  assert.deepEqual(
    variantesGeocodificacao('EcoDrive, Casal de Cambra'),
    ['EcoDrive, Casal de Cambra', 'EcoDrive, Casal de Cambra, Portugal'],
  )
  assert.deepEqual(variantesGeocodificacao('  '), [])
})
check('mapa: entre cópias fica a morada mais completa, não a primeira', () => {
  // Cenário real das aulas verdes: cópia da app com local curto,
  // cópia do Google com morada completa. Ficar a da app deixava o
  // evento sem pino, porque o nome do negócio não se encontra.
  const daApp = evMapa({ id: 'app1', origem: 'app', detalhes: 'Local: EcoDrive, Casal de Cambra\nLevar Licença de Aprendizagem' })
  const doGoogle = evMapa({ id: 'g1', origem: 'google', local: 'EcoDrive, Avenida de Lisboa 127, 2605-033 Casal de Cambra' })
  assert.deepEqual(semDuplicadosParaMapa([daApp, doGoogle]).map((ev) => ev.id), ['g1'])
  assert.ok(pontuarLocal('EcoDrive, Avenida de Lisboa 127, 2605-033 Casal de Cambra') > pontuarLocal('EcoDrive, Casal de Cambra'))
  assert.equal(pontuarLocal(''), 0)
})
check('mapa: descrição curta do Google não é local; detalhes curtos da app são', () => {
  assert.equal(
    localDoEvento(evMapa({ origem: 'google', detalhes: 'Levar documentos' })),
    '',
  )
  assert.equal(
    localDoEvento(evMapa({ origem: 'app', detalhes: 'EcoDrive, Casal de Cambra' })),
    'EcoDrive, Casal de Cambra',
  )
})
check('geocodificação alternativa (Photon): interpreta GeoJSON sem inventar', () => {
  assert.deepEqual(
    interpretarRespostaPhoton(true, {
      features: [{ geometry: { coordinates: [-9.2286495, 38.7968792] } }],
    }),
    { tipo: 'encontrado', coords: { lat: 38.7968792, lng: -9.2286495 } },
  )
  assert.deepEqual(interpretarRespostaPhoton(true, { features: [] }), { tipo: 'nao-encontrado' })
  assert.deepEqual(interpretarRespostaPhoton(false, null), { tipo: 'erro' })
  assert.deepEqual(interpretarRespostaPhoton(true, null), { tipo: 'erro' })
})
check('geocodificação: distingue encontrado, não encontrado e erro passageiro', () => {
  // Resposta real do Nominatim para a morada da EcoDrive (2026-12-17).
  assert.deepEqual(
    interpretarRespostaNominatim(true, [{ lat: '38.7968792', lon: '-9.2286495' }]),
    { tipo: 'encontrado', coords: { lat: 38.7968792, lng: -9.2286495 } },
  )
  // Nome de negócio desconhecido: resposta vazia é definitivo.
  assert.deepEqual(interpretarRespostaNominatim(true, []), { tipo: 'nao-encontrado' })
  // Serviço ocupado/limite de pedidos e respostas partidas: erro
  // passageiro, que não fica em cache nem condena o local.
  assert.deepEqual(interpretarRespostaNominatim(false, []), { tipo: 'erro' })
  assert.deepEqual(interpretarRespostaNominatim(true, null), { tipo: 'erro' })
  assert.deepEqual(interpretarRespostaNominatim(true, [{ lat: 'x', lon: 'y' }]), { tipo: 'erro' })
})
check('geocodificação: cache antiga só aproveita coordenadas encontradas', () => {
  assert.deepEqual(
    limparCacheAntiga({
      'ecodrive, avenida de lisboa 127': { lat: 38.7968792, lng: -9.2286495 },
      'local que falhou na rede': null,
    }),
    { 'ecodrive, avenida de lisboa 127': { lat: 38.7968792, lng: -9.2286495 } },
  )
})
check('rota OSRM: URL a pé/carro com coordenadas lng,lat', () => {
  const origem = { lat: 38.7919, lng: -9.2186 }
  const destino = { lat: 38.7968792, lng: -9.2286495 } // EcoDrive, Av. de Lisboa 127
  const aPe = urlRotaOsrm(origem, destino, 'pe')
  assert.ok(aPe.startsWith('https://routing.openstreetmap.de/routed-foot/route/v1/driving/'))
  assert.ok(aPe.includes('-9.2186,38.7919;-9.2286495,38.7968792'))
  assert.ok(aPe.includes('geometries=geojson'))
  assert.ok(urlRotaOsrm(origem, destino, 'carro').includes('routed-car'))
})
check('rota OSRM: interpreta resposta válida e rejeita inválida sem inventar', () => {
  const rota = interpretarRespostaRota({
    code: 'Ok',
    routes: [{
      distance: 1451.9, duration: 1161.7,
      geometry: { coordinates: [[-9.218488, 38.791851], [-9.2286495, 38.7968792]] },
    }],
  })
  assert.ok(rota)
  assert.equal(rota.pontos.length, 2)
  assert.deepEqual(rota.pontos[1], { lat: 38.7968792, lng: -9.2286495 })
  assert.equal(Math.round(rota.distanciaM), 1452)
  assert.equal(interpretarRespostaRota({ code: 'NoRoute', routes: [] }), null)
  assert.equal(interpretarRespostaRota({ code: 'Ok', routes: [{ distance: 10, duration: 10, geometry: { coordinates: [[-9.2, 38.7]] } }] }), null)
  assert.equal(interpretarRespostaRota(null), null)
  assert.equal(interpretarRespostaRota('erro'), null)
  assert.equal(formatarDuracao(1161.7), '19 min')
  assert.equal(formatarDuracao(3600), '1 h')
  assert.equal(formatarDuracao(3900), '1 h 05 min')
})


/* Página inicial: saudação, hoje, próximos dias e destaque */
check('saudação conforme a hora, com primeiro nome', () => {
  assert.equal(saudacao(new Date(2026, 11, 16, 9), 'Charles Fernandes'), 'Bom dia, Charles')
  assert.equal(saudacao(new Date(2026, 11, 16, 15), 'Charles Fernandes'), 'Boa tarde, Charles')
  assert.equal(saudacao(new Date(2026, 11, 16, 21), 'Charles Fernandes'), 'Boa noite, Charles')
  assert.equal(saudacao(new Date(2026, 11, 16, 21), '  '), 'Boa noite')
})
check('eventos de hoje: sem duplicado app/Google e sem tarefa concluída', () => {
  const dia = new Date(2026, 11, 16)
  const aulaApp = evMapa({ id: 'a1', origem: 'app', data_inicio: '2026-12-16T19:00:00', data_fim: '2026-12-16T20:00:00' })
  const aulaGoogle = evMapa({ id: 'g1', origem: 'google', data_inicio: '2026-12-16T19:00:00', data_fim: '2026-12-16T20:00:00', local: 'EcoDrive, Avenida de Lisboa 127, Casal de Cambra' })
  const feita = evMapa({ id: 't1', tipo: 'tarefa', concluida: true, data_inicio: '2026-12-16T09:00:00', data_fim: '2026-12-16T10:00:00' })
  const amanha = evMapa({ id: 'a2', data_inicio: '2026-12-17T19:00:00', data_fim: '2026-12-17T20:00:00' })
  const aniversario = evMapa({ id: 'an1', tipo: 'aniversario', todo_dia: true, data_inicio: '2020-12-16T00:00:00', data_fim: '2020-12-16T23:59:00' })
  const hoje = eventosDoDia([aulaApp, aulaGoogle, feita, amanha, aniversario], dia)
  // Fica a cópia da app (confirmável na home), com o local do Google.
  assert.deepEqual(hoje.map((ev) => ev.id), ['an1', 'a1'])
  assert.equal(hoje[1].local, 'EcoDrive, Avenida de Lisboa 127, Casal de Cambra')
})
check('próximos dias: janela de 7 dias, ordenados e com limite', () => {
  const agora = new Date(2026, 11, 16, 18)
  const evs = [
    evMapa({ id: 'hoje', data_inicio: '2026-12-16T19:00:00', data_fim: '2026-12-16T20:00:00' }),
    evMapa({ id: 'd1', data_inicio: '2026-12-17T19:00:00', data_fim: '2026-12-17T20:00:00' }),
    evMapa({ id: 'd7', data_inicio: '2026-12-23T19:00:00', data_fim: '2026-12-23T20:00:00' }),
    evMapa({ id: 'd8', data_inicio: '2026-12-24T19:00:00', data_fim: '2026-12-24T20:00:00' }),
    evMapa({ id: 'an', tipo: 'aniversario', todo_dia: true, data_inicio: '2019-12-20T00:00:00', data_fim: '2019-12-20T23:59:00' }),
  ]
  const prox = proximosEventos(evs, agora)
  assert.deepEqual(prox.map((p) => p.ev.id), ['d1', 'an', 'd7'])
  assert.equal(prox[1].data.getDate(), 20)
})
check('objetivos em destaque: só ativos, risco e prazo mais próximo primeiro', () => {
  const agora = new Date(2026, 11, 16)
  const base = { localOnly: false, schemaPending: false, movements: [], phases: [], photos: [] }
  const longe = novoObjetivo({ id: 'longe', nome: 'Longe', valor_alvo_cents: 100000, data_alvo: '2027-12-01' })
  const perto = novoObjetivo({ id: 'perto', nome: 'Perto', valor_alvo_cents: 100000, data_alvo: '2027-02-01' })
  const semPrazo = novoObjetivo({ id: 'sem', nome: 'Sem prazo', valor_alvo_cents: 0, data_alvo: null })
  const pausado = novoObjetivo({ id: 'pausado', nome: 'Pausado', valor_alvo_cents: 100000, data_alvo: '2027-01-01', estado: 'pausado' })
  const estado: GoalsState = { ...base, goals: [longe, semPrazo, pausado, perto] }
  // «Perto» e «Longe» sem ritmo de poupança e com prazo = em risco;
  // entre eles ganha o prazo mais próximo. Sem prazo fica depois.
  assert.deepEqual(
    objetivosEmDestaque(estado, agora).map((g) => g.id),
    ['perto', 'longe', 'sem'],
  )
  assert.equal(rotuloPrazo(perto, agora), 'faltam 47 dias')
  assert.equal(rotuloPrazo(semPrazo, agora), '')
})

/* Página inicial com ferramentas: resumo, contagem, tarefas, mini-calendário, totais */
check('resumo da home: eventos hoje, tarefas por fazer e próximos 7 dias', () => {
  const agora = new Date(2026, 11, 16, 18)
  const evs = [
    evMapa({ id: 'hoje1', data_inicio: '2026-12-16T19:00:00', data_fim: '2026-12-16T20:00:00' }),
    evMapa({ id: 'hoje1g', origem: 'google', data_inicio: '2026-12-16T19:00:00', data_fim: '2026-12-16T20:00:00', local: 'EcoDrive, Avenida de Lisboa 127, Casal de Cambra' }),
    evMapa({ id: 't-aberta', tipo: 'tarefa', data_inicio: '2026-12-16T09:00:00', data_fim: '2026-12-16T10:00:00' }),
    evMapa({ id: 't-feita', tipo: 'tarefa', concluida: true, data_inicio: '2026-12-16T08:00:00', data_fim: '2026-12-16T08:30:00' }),
    evMapa({ id: 'd3', data_inicio: '2026-12-19T10:00:00', data_fim: '2026-12-19T11:00:00' }),
    evMapa({ id: 'd9', data_inicio: '2026-12-25T10:00:00', data_fim: '2026-12-25T11:00:00' }),
  ]
  assert.deepEqual(resumoHome(evs, agora), {
    eventosHoje: 1, tarefasPorFazer: 1, proximos7Dias: 2,
  })
  // Tarefas de hoje: por concluir primeiro, concluída fica para desfazer.
  assert.deepEqual(tarefasDoDia(evs, agora).map((t) => t.id), ['t-aberta', 't-feita'])
})
check('próximo evento e contagem', () => {
  const agora = new Date(2026, 11, 16, 18, 35)
  const evs = [
    evMapa({ id: 'passado', data_inicio: '2026-12-16T17:00:00', data_fim: '2026-12-16T18:00:00' }),
    evMapa({ id: 'aula', data_inicio: '2026-12-16T19:00:00', data_fim: '2026-12-16T20:00:00' }),
    evMapa({ id: 'amanha', data_inicio: '2026-12-17T19:00:00', data_fim: '2026-12-17T20:00:00' }),
    evMapa({ id: 'dia-todo', todo_dia: true, data_inicio: '2026-12-16T00:00:00', data_fim: '2026-12-16T23:59:00' }),
  ]
  const prox = proximoEvento(evs, agora)
  assert.equal(prox?.ev.id, 'aula')
  assert.equal(prox?.aDecorrer, false)
  assert.equal(rotuloContagem(prox!.inicio, agora), 'daqui a 25 min')
  const aDecorrer = proximoEvento(evs, new Date(2026, 11, 16, 19, 30))
  assert.equal(aDecorrer?.ev.id, 'aula')
  assert.equal(aDecorrer?.aDecorrer, true)
  assert.equal(proximoEvento([], agora), null)
  assert.equal(rotuloContagem(new Date(2026, 11, 16, 21, 5), agora), 'daqui a 2h 30min')
  assert.equal(rotuloContagem(new Date(2026, 11, 19, 18, 35), agora), 'daqui a 3 dias')
})
check('mini-calendário: mês atual, segunda primeiro, dias com eventos marcados', () => {
  const agora = new Date(2026, 11, 16, 18) // quarta-feira, 16 dez 2026
  const evs = [
    evMapa({ id: 'aula', data_inicio: '2026-12-16T19:00:00', data_fim: '2026-12-16T20:00:00' }),
    evMapa({ id: 'aula2', data_inicio: '2026-12-17T19:00:00', data_fim: '2026-12-17T20:00:00' }),
    evMapa({ id: 'feita', tipo: 'tarefa', concluida: true, data_inicio: '2026-12-18T09:00:00', data_fim: '2026-12-18T10:00:00' }),
  ]
  const mini = miniCalendario(evs, agora)
  assert.equal(mini.length % 7, 0)
  assert.equal(mini[0].data.getDay(), 1) // começa à segunda
  const dia16 = mini.find((c) => c.noMes && c.data.getDate() === 16)
  assert.equal(dia16?.hoje, true)
  assert.equal(dia16?.nEventos, 1)
  assert.equal(mini.find((c) => c.noMes && c.data.getDate() === 17)?.nEventos, 1)
  assert.equal(mini.find((c) => c.noMes && c.data.getDate() === 18)?.nEventos, 0)
  assert.ok(mini.every((c) => c.noMes || c.nEventos === 0))
})
check('resumo de objetivos: totais reais e poupança necessária do urgente', () => {
  const agora = new Date(2026, 11, 16)
  const base = { localOnly: false, schemaPending: false, phases: [], photos: [] }
  const carro = novoObjetivo({ id: 'carro', nome: 'Carro', valor_alvo_cents: 300000, data_alvo: '2027-02-28' })
  const carta = novoObjetivo({ id: 'carta', nome: 'Carta', valor_alvo_cents: 68700, data_alvo: null })
  const pausado = novoObjetivo({ id: 'p', nome: 'Pausado', valor_alvo_cents: 100000, estado: 'pausado' })
  const movements: GoalMovement[] = [
    { id: 'a', goal_id: 'carro', valor_cents: 100000, nota: '', created_at: '2026-12-01', tipo: 'deposito', autor: '', updated_at: '' },
    { id: 'b', goal_id: 'carta', valor_cents: 36800, nota: '', created_at: '2026-12-01', tipo: 'deposito', autor: '', updated_at: '' },
    { id: 'c', goal_id: 'p', valor_cents: 50000, nota: '', created_at: '2026-12-01', tipo: 'deposito', autor: '', updated_at: '' },
  ]
  const estado: GoalsState = { ...base, goals: [carta, pausado, carro], movements }
  const r = resumoObjetivosHome(estado, agora)
  assert.equal(r.ativos, 2)
  assert.equal(r.totalGuardadoCents, 136800)
  assert.equal(r.totalFaltaCents, 200000 + 31900)
  assert.equal(r.urgente?.id, 'carro') // prazo mais próximo (e em risco)
  assert.ok(r.necessario && r.necessario.mensalCents > 0 && r.necessario.semanalCents > 0)
  // 2000 € em falta até 28 fev 2027 (~2,4 meses): mensal à volta de 830 €.
  assert.ok(r.necessario!.mensalCents > 70000 && r.necessario!.mensalCents < 100000)
})

/* Perfil: método de entrada e membro desde sem inventar dados */
check('perfil: método de entrada vem das identidades reais', () => {
  assert.equal(metodoEntrada({ identities: [{ provider: 'google' }] }), 'Google')
  assert.equal(metodoEntrada({ app_metadata: { provider: 'email' } }), 'Email e palavra-passe')
  assert.equal(
    metodoEntrada({
      identities: [{ provider: 'email' }, { provider: 'google' }],
      app_metadata: { providers: ['email', 'google'] },
    }),
    'Google e email',
  )
  assert.equal(metodoEntrada({}), null)
  assert.equal(metodoEntrada({ app_metadata: { provider: 'desconhecido' } }), null)
})
check('perfil: membro desde só com data válida da conta', () => {
  assert.equal(membroDesde({ created_at: '2026-12-13T10:00:00Z' })?.toISOString(), '2026-12-13T10:00:00.000Z')
  assert.equal(membroDesde({ created_at: 'não é data' }), null)
  assert.equal(membroDesde({}), null)
})

/* Contas: saldo é a soma dos movimentos; extrato sem inventar */
{
  const ordem = novaConta({ nome: 'Conta à ordem', saldo_inicial_cents: 90000 })
  const poupanca = novaConta({ nome: 'Poupança', tipo: 'poupanca', saldo_inicial_cents: 100000 })
  const movs: AccountMovement[] = [
    { ...novoMovimentoConta(ordem.id, 90000, 'saldo_inicial'), created_at: '2026-12-18T00:00:00Z' },
    { ...novoMovimentoConta(poupanca.id, 100000, 'saldo_inicial'), created_at: '2026-12-18T00:01:00Z' },
    { ...novoMovimentoConta(ordem.id, -39000, 'ajuste'), created_at: '2026-12-18T00:02:00Z' },
    // Movimento de conta apagada não entra no total nem no extrato.
    { ...novoMovimentoConta('apagada', 50000, 'ajuste'), created_at: '2026-12-18T00:03:00Z' },
  ]
  const estado = { accounts: [ordem, poupanca], movements: movs }
  check('contas: saldo por conta e total real somado', () => {
    assert.equal(saldoContaCents(ordem.id, movs), 51000)
    assert.equal(saldoContaCents(poupanca.id, movs), 100000)
    assert.equal(saldoTotalCents(estado), 151000)
    assert.equal(saldoTotalCents({ accounts: [], movements: [] }), 0)
  })
  check('contas: extrato recente ordenado, com nome da conta e limite', () => {
    const extrato = extratoRecente(estado, 2)
    assert.deepEqual(extrato.map((x) => x.movimento.valor_cents), [-39000, 100000])
    assert.equal(extrato[0].contaNome, 'Conta à ordem')
    assert.equal(extratoRecente({ accounts: [], movements: [] }).length, 0)
  })
  check('contas: ajuste para o saldo pretendido', () => {
    assert.equal(ajusteParaSaldoCents(51000, 60000), 9000)
    assert.equal(ajusteParaSaldoCents(51000, 51000), 0)
    assert.equal(ajusteParaSaldoCents(51000, -1000), -52000)
  })
}


check('faixa de duas semanas: segunda a domingo x2, hoje marcado, afazeres contados', () => {
  const agora = new Date(2026, 11, 21, 9, 40) // segunda-feira, 21 dez 2026
  const evs = [
    evMapa({ id: 'aula', data_inicio: '2026-12-21T19:00:00', data_fim: '2026-12-21T20:00:00' }),
    evMapa({ id: 't-aberta', tipo: 'tarefa', data_inicio: '2026-12-21T09:00:00', data_fim: '2026-12-21T10:00:00' }),
    evMapa({ id: 't-feita', tipo: 'tarefa', concluida: true, data_inicio: '2026-12-21T08:00:00', data_fim: '2026-12-21T08:30:00' }),
    evMapa({ id: 'amanha', data_inicio: '2026-12-22T19:00:00', data_fim: '2026-12-22T20:00:00' }),
    evMapa({ id: 'fora', data_inicio: '2026-12-28T19:00:00', data_fim: '2026-12-28T20:00:00' }),
  ]
  const semana = semanaAtual(evs, agora)
  assert.equal(semana.length, 14)
  assert.equal(semana[0].data.getDay(), 1)
  assert.equal(semana[0].data.getDate(), 21)
  assert.equal(semana[0].hoje, true)
  assert.equal(semana[0].nAfazeres, 2)
  assert.equal(semana[0].nFeitas, 1)
  assert.equal(semana[1].nAfazeres, 1)
  assert.equal(semana[6].data.getDate(), 27)
  assert.equal(semana[6].nAfazeres, 0)
  assert.equal(semana[7].data.getDate(), 28)
  assert.equal(semana[7].nAfazeres, 1)
  assert.equal(semana[13].data.getDate(), 3)
  // Domingo pertence à semana que começou na segunda anterior.
  const domingo = semanaAtual(evs, new Date(2026, 11, 27, 10))
  assert.equal(domingo[0].data.getDate(), 21)
  assert.equal(domingo[6].hoje, true)
})


/* Confirmar atividades na home (2026-12-21): só depois da hora de fim */
check('confirmação de evento: antes, a decorrer, depois do fim', () => {
  const aula = evMapa({ id: 'aula', data_inicio: '2026-12-21T19:00:00', data_fim: '2026-12-21T20:00:00' })
  assert.equal(estadoConfirmacao(aula, new Date(2026, 11, 21, 18, 59)), 'antes')
  assert.equal(estadoConfirmacao(aula, new Date(2026, 11, 21, 19, 30)), 'a-decorrer')
  assert.equal(estadoConfirmacao(aula, new Date(2026, 11, 21, 20, 0)), 'perguntar')
  assert.equal(estadoConfirmacao(aula, new Date(2026, 11, 21, 21, 15)), 'perguntar')
  assert.equal(estadoConfirmacao({ ...aula, concluida: true }, new Date(2026, 11, 21, 21)), 'confirmado')
  // Dia passado por confirmar continua a perguntar; dia futuro não.
  assert.equal(estadoConfirmacao(aula, new Date(2026, 11, 22, 9)), 'perguntar')
  assert.equal(estadoConfirmacao(aula, new Date(2026, 11, 20, 9)), 'antes')
})
check('confirmação: tarefa a qualquer hora, todo o dia no fim, aniversário nunca, Google honesto', () => {
  const tarefa = evMapa({ id: 't', tipo: 'tarefa', data_inicio: '2026-12-21T09:00:00', data_fim: '2026-12-21T10:00:00' })
  assert.equal(estadoConfirmacao(tarefa, new Date(2026, 11, 21, 8)), 'perguntar')
  const diaTodo = evMapa({ id: 'd', todo_dia: true, data_inicio: '2026-12-21T00:00:00', data_fim: '2026-12-22T00:00:00' })
  assert.equal(estadoConfirmacao(diaTodo, new Date(2026, 11, 21, 15)), 'a-decorrer')
  assert.equal(estadoConfirmacao(diaTodo, new Date(2026, 11, 22, 9)), 'perguntar')
  const anos = evMapa({ id: 'a', tipo: 'aniversario', todo_dia: true, data_inicio: '2026-12-21T00:00:00', data_fim: '2026-12-22T00:00:00' })
  assert.equal(estadoConfirmacao(anos, new Date(2026, 11, 23, 9)), 'nao-aplicavel')
  const google = evMapa({ id: 'g', origem: 'google', data_inicio: '2026-12-21T19:00:00', data_fim: '2026-12-21T20:00:00' })
  assert.equal(estadoConfirmacao(google, new Date(2026, 11, 21, 21)), 'google')
})
check('marca de confirmação nos detalhes: entra, sai e não vira local', () => {
  const com = detalhesComConfirmacao('Local: EcoDrive', '2026-12-21T20:05:00.000Z')
  assert.equal(confirmadoEm(evMapa({ detalhes: com })), '2026-12-21T20:05:00.000Z')
  assert.equal(detalhesSemConfirmacao(com), 'Local: EcoDrive')
  assert.equal(detalhesComConfirmacao(com, null), 'Local: EcoDrive')
  assert.equal(confirmadoEm(evMapa({ detalhes: 'sem marca' })), null)
  // Só a marca: não é tratada como local do evento.
  assert.equal(localDoEvento(evMapa({ detalhes: 'Confirmado: 2026-12-21T20:05:00.000Z' })), '')
})
check('home: duplicado app/Google fica a cópia da app com o local do Google', () => {
  const app = evMapa({ id: 'app', data_inicio: '2026-12-21T19:00:00', data_fim: '2026-12-21T20:00:00', detalhes: 'Local: EcoDrive, Casal de Cambra' })
  const google = evMapa({ id: 'g', origem: 'google', data_inicio: '2026-12-21T19:00:00', data_fim: '2026-12-21T20:00:00', local: 'EcoDrive, Avenida de Lisboa 127, 2605-033 Casal de Cambra' })
  const limpos = semDuplicadosHome([google, app])
  assert.equal(limpos.length, 1)
  assert.equal(limpos[0].id, 'app')
  assert.equal(localDoEvento(limpos[0]), 'EcoDrive, Avenida de Lisboa 127, 2605-033 Casal de Cambra')
  // Evento confirmado conta como feito na faixa da semana.
  const semana = semanaAtual([{ ...app, concluida: true }], new Date(2026, 11, 21, 21))
  assert.equal(semana[0].nAfazeres, 0)
  assert.equal(semana[0].nFeitas, 1)
})

/* Folha de gestão: mês normal → 12 meses de 2027 */
check('folha inicial: números de Fernandes e sobra antes das variáveis', () => {
  const folha = folhaInicial()
  assert.equal(folha.salario_cents, 90000)
  assert.equal(folha.renda_cents, 39000)
  assert.equal(ginasioMensalCents(folha), 1729) // 7,98 quinzenal ≈ 17,29/mês
  assert.equal(cartaoRefeicaoCents(folha), 0) // dias por preencher
  assert.equal(rendimentosCents(folha), 90000)
  assert.equal(despesasCents(folha), 39000 + 1729)
  assert.equal(sobraMesCents(folha), 49271)
})
check('folha: cartão de refeição por dias trabalhados', () => {
  const folha = { ...folhaInicial(), dias_cartao: 20 }
  assert.equal(cartaoRefeicaoCents(folha), 20 * 950)
  assert.equal(sobraMesCents(folha), 49271 + 19000)
})
check('folha: 2027 repete o mês normal e acumula', () => {
  const meses = ano2027(folhaInicial())
  assert.equal(meses.length, 12)
  assert.equal(meses[0].nome, 'Janeiro')
  assert.equal(meses[11].nome, 'Dezembro')
  assert.equal(meses[0].acumulado_cents, 49271)
  assert.equal(meses[11].acumulado_cents, 49271 * 12)
  assert.ok(meses.every((m) => m.sobra_cents === 49271))
})
check('folha: objetivos escola/soldador/poupança', () => {
  const [escola, soldador, poupanca] = folhaInicial().objetivos
  assert.equal(faltaObjetivoCents(escola), 9600)
  assert.equal(percentagemObjetivo(escola), 79)
  assert.equal(faltaObjetivoCents(soldador), 80000)
  assert.equal(faltaObjetivoCents(poupanca), 0)
  assert.equal(percentagemObjetivo(poupanca), 100)
})
check('folha: normalização aguenta dados tortos sem inventar', () => {
  const folha = normalizeSheet({ salario_cents: 'abc', dias_cartao: 99, variaveis: 'não' })
  assert.equal(folha.salario_cents, 0)
  assert.equal(folha.dias_cartao, 31)
  assert.equal(folha.variaveis.length, 4)
  assert.equal(normalizeSheet(null).salario_cents, 90000)
})

/* Simulador custo em horas de trabalho */
check('simulador horas de trabalho com números de Fernandes', () => {
  const r = simulateWorkCost(SIMULATOR_DEFAULTS, 49271)
  assert.equal(Math.round(r.horas_mes), 130)
  assert.equal(Math.round(r.valor_hora_cents), 692)
  assert.equal(Math.round(r.horas_necessarias * 10) / 10, 14.4)
  assert.equal(Math.round(r.dias_necessarios * 10) / 10, 2.4)
  assert.equal(r.sobra_depois_cents, 39271)
  assert.equal(r.poupanca_mensal_cents, 1667)
})
check('simulador normaliza preferências inválidas', () => {
  const p = normalizeSimulatorPrefs({ horas_semana: 0, dias_semana: 99, meses_meta: 0 })
  assert.equal(p.horas_semana, 30)
  assert.equal(p.dias_semana, 7)
  assert.equal(p.meses_meta, 6)
})

console.log(`\n${passed} testes passaram.`)
