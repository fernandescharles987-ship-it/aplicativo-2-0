import { useEffect, useMemo, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { BrandMark, Spinner } from '../components/Loading'
import { fetchBudget, sobraMesCents } from '../lib/budget'
import { centsToInput, formatEur, parseEur } from '../lib/goals'
import {
  loadSimulatorPrefs,
  saveSimulatorPrefs,
  simulateWorkCost,
  type SimulatorPrefs,
} from '../lib/simulator'

interface Props {
  user: User
  onOpenMenu: () => void
}

const fmt = (n: number, casas = 1) =>
  n.toLocaleString('pt-PT', { minimumFractionDigits: casas, maximumFractionDigits: casas })

export default function SimulatorPage({ user, onOpenMenu }: Props) {
  const [prefs, setPrefs] = useState<SimulatorPrefs>(() => loadSimulatorPrefs(user.id))
  const [sobra, setSobra] = useState(49271)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    fetchBudget(user)
      .then((state) => {
        if (!active) return
        setSobra(sobraMesCents(state.sheet))
        setPrefs((atual) => {
          const guardadas = window.localStorage.getItem(`aplicativo-2-0:simulador-horas:${user.id}`)
          return guardadas ? atual : { ...atual, rendimento_cents: state.sheet.salario_cents || atual.rendimento_cents }
        })
      })
      .catch(() => { /* mantém a sobra conhecida de 492,71 € */ })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [user])

  useEffect(() => { saveSimulatorPrefs(user.id, prefs) }, [prefs, user.id])
  const r = useMemo(() => simulateWorkCost(prefs, sobra), [prefs, sobra])
  const set = (parcial: Partial<SimulatorPrefs>) => setPrefs((p) => ({ ...p, ...parcial }))

  return (
    <div className="simulator-page">
      <header className="accounts-header simulator-header">
        <button type="button" className="gcal-icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <h1>Custo em horas de trabalho</h1>
        <span className="accounts-header-brand" aria-hidden="true"><BrandMark size={30} /></span>
      </header>

      <main className="simulator-main">
        <p className="simulator-intro">Quanto custa mesmo essa compra, em tempo da tua vida?</p>

        <section className="simulator-card" aria-label="Os teus números">
          <MoneyField label="Rendimento mensal" cents={prefs.rendimento_cents} onChange={(c) => set({ rendimento_cents: c })} />
          <NumberField label="Horas de trabalho por semana" value={prefs.horas_semana} min={1} max={80} step={0.5} onChange={(n) => set({ horas_semana: n })} />
          <NumberField label="Dias de trabalho por semana" value={prefs.dias_semana} min={1} max={7} step={1} onChange={(n) => set({ dias_semana: n })} />
          <MoneyField label="Preço da compra" cents={prefs.preco_cents} destaque onChange={(c) => set({ preco_cents: c })} />
          <p className="simulator-note">Pré-preenchido com 900 € e 30 h/semana (estimativa part-time). Edita à vontade; fica guardado neste dispositivo.</p>
        </section>

        <section className="simulator-hero" aria-label="Resultado">
          <span>Essa compra custa</span>
          <strong>{fmt(r.horas_necessarias)} horas</strong>
          <small>
            ≈ {fmt(r.dias_necessarios)} dias de trabalho · {fmt(r.meses_rendimento, 2)} meses de rendimento
          </small>
          <small>A tua hora vale cerca de {formatEur(Math.round(r.valor_hora_cents))} ({fmt(r.horas_mes, 0)} h/mês).</small>
        </section>

        <section className="simulator-card" aria-label="Impacto na sobra do mês">
          <h2>Impacto na tua sobra</h2>
          {loading ? <p className="simulator-note"><Spinner label="A ler a folha…" /> A ler a folha de gestão…</p> : (
            <>
              <div className="simulator-row"><span>Sobra do mês (folha)</span><strong>{formatEur(sobra)}</strong></div>
              <div className="simulator-row"><span>Compra como parte da sobra</span><strong>{r.percentagem_sobra === null ? '—' : `${fmt(r.percentagem_sobra, 0)}%`}</strong></div>
              <div className="simulator-row"><span>Se comprares já, sobra fica</span><strong className={r.sobra_depois_cents < 0 ? 'budget-negativo' : ''}>{formatEur(r.sobra_depois_cents)}</strong></div>
              <div className="simulator-row"><span>Meses de sobra para pagar</span><strong>{r.meses_sobra === null ? '—' : fmt(r.meses_sobra, 2)}</strong></div>
            </>
          )}
        </section>

        <section className="simulator-card" aria-label="Comprar sem culpa">
          <h2>Comprar sem culpa</h2>
          <NumberField label="Quero juntar em quantos meses?" value={prefs.meses_meta} min={1} max={60} step={1} onChange={(n) => set({ meses_meta: n })} />
          <p className="simulator-suggestion">
            Guarda <strong>{formatEur(r.poupanca_mensal_cents)}/mês</strong> durante {prefs.meses_meta} {prefs.meses_meta === 1 ? 'mês' : 'meses'} e compras sem mexer no resto.
          </p>
          {sobra > 0 && r.poupanca_mensal_cents > sobra && (
            <p className="simulator-warning">Atenção: isso é mais do que a tua sobra mensal ({formatEur(sobra)}). Aumenta os meses.</p>
          )}
        </section>
      </main>
    </div>
  )
}

function MoneyField({ label, cents, destaque, onChange }: { label: string; cents: number; destaque?: boolean; onChange: (c: number) => void }) {
  const [texto, setTexto] = useState(centsToInput(cents))
  useEffect(() => { setTexto(centsToInput(cents)) }, [cents])
  return (
    <label className={`simulator-field${destaque ? ' simulator-field-main' : ''}`}>
      <span>{label}</span>
      <span className="simulator-input"><input inputMode="decimal" value={texto} onChange={(e) => { setTexto(e.target.value); const c = parseEur(e.target.value); if (c !== null) onChange(c) }} onBlur={() => setTexto(centsToInput(cents))} aria-label={label} /><em>€</em></span>
    </label>
  )
}

function NumberField({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void }) {
  return (
    <label className="simulator-field">
      <span>{label}</span>
      <span className="simulator-input"><input type="number" inputMode="decimal" min={min} max={max} step={step} value={value} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(n) }} aria-label={label} /></span>
    </label>
  )
}
