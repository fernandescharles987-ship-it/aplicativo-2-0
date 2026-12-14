import { useMemo, useState } from 'react'
import { IconChevron, IconMenu } from '../components/Icons'

const FAQS: { q: string; a: string }[] = [
  {
    q: 'Como funciona a sincronização entre dispositivos?',
    a: 'O servidor (Supabase) é a fonte oficial dos dados. Cada alteração só fica guardada depois de confirmada pelo servidor; sem internet, fica pendente neste dispositivo e sincroniza sozinha quando a ligação voltar. Alterações feitas noutro dispositivo aparecem aqui automaticamente, sem botão. Uma eliminação confirmada nunca é revertida por uma cópia antiga.',
  },
  {
    q: 'Apaguei um objetivo num telefone. Ele pode voltar?',
    a: 'Não. Depois de a eliminação ser confirmada pelo servidor, o objetivo desaparece em todos os dispositivos na sincronização seguinte e uma cópia antiga noutro telefone não o ressuscita.',
  },
  {
    q: 'Como ligo o Google Calendar?',
    a: 'Na aba Calendário, toca em «Ligar Google Calendar» e autoriza com a tua conta Google. Cada utilizador liga o seu próprio calendário; os eventos aparecem a laranja e atualizam sozinhos. Eventos criados na app podem ser guardados também no Google. As tarefas da app não vão para o Google Calendar.',
  },
  {
    q: 'Qual é a diferença entre depositar, levantar e gastar num objetivo?',
    a: 'Depositar soma ao dinheiro reservado. Levantar retira dinheiro da reserva. Gastar regista dinheiro que saiu da reserva mas conta para a meta — por exemplo, pagar a inscrição de um curso. O progresso inclui o reservado mais o já gasto.',
  },
  {
    q: 'O que significa «objetivo em risco»?',
    a: 'Ao ritmo atual de poupança, a previsão de conclusão passa da data-limite. No separador Planeamento do objetivo podes simular valores mensais diferentes e ver quantos meses demora em cada cenário.',
  },
  {
    q: 'As fases de um objetivo mexem no dinheiro?',
    a: 'Não. As etapas são operacionais e independentes dos pagamentos: podes concluir uma fase de estudo sem teres pago nada, e registar um gasto sem fechar nenhuma etapa.',
  },
  {
    q: 'Como exporto os meus dados?',
    a: 'Em Definições → Os teus dados → Exportar os meus dados. Recebes um ficheiro JSON com perfil, calendário e objetivos. Cada objetivo também pode ser exportado individualmente em JSON ou CSV.',
  },
  {
    q: 'Esqueci-me da palavra-passe. O que faço?',
    a: 'No ecrã de entrada, toca em «Esqueci-me da palavra-passe» e segue o link enviado para o teu email. Se já estiveres dentro, podes alterá-la em Definições → Segurança.',
  },
  {
    q: 'Quem vê os meus dados?',
    a: 'Só tu. Cada conta acede apenas aos seus próprios registos, com regras de segurança ao nível da base de dados. Objetivos partilhados ainda não existem; quando existirem, serão sempre por convite teu.',
  },
  {
    q: 'A app funciona sem internet?',
    a: 'Podes consultar a cópia guardada neste dispositivo e registar alterações, que ficam marcadas como pendentes. Assim que houver ligação, são confirmadas pelo servidor automaticamente. Nada é dado como guardado antes dessa confirmação.',
  },
]

export default function HelpPage({
  onOpenMenu,
  onBack,
}: {
  onOpenMenu: () => void
  onBack: () => void
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<number | null>(0)

  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-PT')
    if (!q) return FAQS.map((faq, i) => ({ faq, i }))
    return FAQS.map((faq, i) => ({ faq, i })).filter(
      ({ faq }) =>
        faq.q.toLocaleLowerCase('pt-PT').includes(q) ||
        faq.a.toLocaleLowerCase('pt-PT').includes(q),
    )
  }, [query])

  return (
    <main className="page">
      <header className="page-header">
        <button type="button" className="icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
          <IconMenu />
        </button>
        <h1>Ajuda</h1>
        <button type="button" className="text-btn" onClick={onBack}>
          Voltar
        </button>
      </header>

      <label className="search-field">
        <span className="sr-only">Pesquisar na ajuda</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Pesquisar na ajuda…"
          autoComplete="off"
        />
      </label>

      {results.length === 0 ? (
        <p className="home-empty">
          Sem resultados para «{query}». Tenta outra palavra ou volta às Definições.
        </p>
      ) : (
        <div className="faq-list">
          {results.map(({ faq, i }) => {
            const expanded = open === i
            return (
              <div key={faq.q} className="faq-item">
                <button
                  type="button"
                  className="faq-q"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : i)}
                >
                  <span>{faq.q}</span>
                  <span className={`faq-chevron${expanded ? ' faq-chevron-open' : ''}`}>
                    <IconChevron size={16} />
                  </span>
                </button>
                {expanded && <p className="faq-a">{faq.a}</p>}
              </div>
            )
          })}
        </div>
      )}
    </main>
  )
}
