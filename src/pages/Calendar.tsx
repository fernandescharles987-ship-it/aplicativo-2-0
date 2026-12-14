import { useMemo, useState } from 'react'

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]
const DIAS_SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const DIAS_SEMANA_LONGO = [
  'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira',
  'sexta-feira', 'sábado', 'domingo',
]

interface DiaCelula {
  data: Date
  doMes: boolean
  hoje: boolean
}

/**
 * Página de calendário simples: grelha do mês, hoje destacado e
 * navegação mês anterior/seguinte. Ainda sem eventos — os dias ficam
 * vazios até criarmos transações/eventos, passo a passo.
 */
export default function CalendarPage() {
  const hoje = useMemo(() => new Date(), [])
  const [ano, setAno] = useState(hoje.getFullYear())
  const [mes, setMes] = useState(hoje.getMonth())

  const dias = useMemo<DiaCelula[]>(() => {
    const primeiro = new Date(ano, mes, 1)
    // Segunda-feira como primeiro dia da semana.
    const deslocamento = (primeiro.getDay() + 6) % 7
    const inicio = new Date(ano, mes, 1 - deslocamento)
    const totalCelulas = Math.ceil((deslocamento + new Date(ano, mes + 1, 0).getDate()) / 7) * 7
    return Array.from({ length: totalCelulas }, (_, i) => {
      const data = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i)
      return {
        data,
        doMes: data.getMonth() === mes,
        hoje:
          data.getFullYear() === hoje.getFullYear() &&
          data.getMonth() === hoje.getMonth() &&
          data.getDate() === hoje.getDate(),
      }
    })
  }, [ano, mes, hoje])

  function mudarMes(delta: number) {
    const novo = new Date(ano, mes + delta, 1)
    setAno(novo.getFullYear())
    setMes(novo.getMonth())
  }

  function irParaHoje() {
    setAno(hoje.getFullYear())
    setMes(hoje.getMonth())
  }

  const noMesAtual = ano === hoje.getFullYear() && mes === hoje.getMonth()
  const tituloMes = `${MESES[mes]} de ${ano}`

  return (
    <main className="calendar-page">
      <h1 className="calendar-title">Calendário</h1>

      <section className="calendar-card" aria-label={`Calendário de ${tituloMes}`}>
        <div className="calendar-head">
          <button
            type="button"
            className="calendar-nav"
            aria-label="Mês anterior"
            onClick={() => mudarMes(-1)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 6-6 6 6 6" />
            </svg>
          </button>
          <h2 className="calendar-month">
            {MESES[mes].charAt(0).toUpperCase() + MESES[mes].slice(1)} {ano}
          </h2>
          <button
            type="button"
            className="calendar-nav"
            aria-label="Mês seguinte"
            onClick={() => mudarMes(1)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        </div>

        <div className="calendar-weekdays" aria-hidden="true">
          {DIAS_SEMANA.map((dia) => (
            <span key={dia}>{dia}</span>
          ))}
        </div>

        <div className="calendar-grid" role="grid" aria-label={tituloMes}>
          {dias.map(({ data, doMes, hoje: ehHoje }) => (
            <div
              key={data.toISOString()}
              role="gridcell"
              aria-current={ehHoje ? 'date' : undefined}
              aria-label={`${DIAS_SEMANA_LONGO[(data.getDay() + 6) % 7]}, ${data.getDate()} de ${MESES[data.getMonth()]} de ${data.getFullYear()}${ehHoje ? ' (hoje)' : ''}`}
              className={[
                'calendar-day',
                doMes ? '' : 'calendar-day-outside',
                ehHoje ? 'calendar-day-today' : '',
              ].join(' ').trim()}
            >
              {data.getDate()}
            </div>
          ))}
        </div>

        {!noMesAtual && (
          <button type="button" className="calendar-today-btn" onClick={irParaHoje}>
            Voltar a hoje
          </button>
        )}
      </section>

      <p className="calendar-note">
        Ainda sem eventos — os dias ficam vazios até criarmos as próximas partes do aplicativo.
      </p>
    </main>
  )
}
