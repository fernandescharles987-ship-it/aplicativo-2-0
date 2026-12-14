import { APP_NAME } from '../lib/appInfo'
import { IconMenu } from '../components/Icons'

/**
 * Privacidade e Termos honestos, em linguagem clara. Descrevem o que a
 * app faz hoje (versão de teste) — sem prometer o que ainda não existe.
 */
export default function LegalPage({
  kind,
  onOpenMenu,
  onBack,
}: {
  kind: 'privacy' | 'terms'
  onOpenMenu: () => void
  onBack: () => void
}) {
  return (
    <main className="page legal">
      <header className="page-header">
        <button type="button" className="icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
          <IconMenu />
        </button>
        <h1>{kind === 'privacy' ? 'Privacidade' : 'Termos de utilização'}</h1>
        <button type="button" className="text-btn" onClick={onBack}>
          Voltar
        </button>
      </header>

      {kind === 'privacy' ? (
        <>
          <p className="legal-updated">Última atualização: 14 de dezembro de 2026 · versão de teste</p>
          <h2>O que guardamos</h2>
          <p>
            Apenas o necessário para a app funcionar: email e palavra-passe (guardada de forma
            cifrada pelo serviço de autenticação), o teu perfil (nome, data de nascimento,
            género e foto, se a adicionares), os teus eventos de calendário e os teus objetivos
            com movimentos, etapas e fotos de progresso.
          </p>
          <h2>Onde ficam os dados</h2>
          <p>
            Numa base de dados Supabase na União Europeia (Frankfurt), com regras de segurança
            que garantem que cada conta só acede aos seus próprios registos. Uma cópia de
            leitura pode ficar no teu dispositivo para a app abrir depressa e funcionar sem
            internet; o servidor é sempre a fonte oficial.
          </p>
          <h2>Google Calendar (opcional)</h2>
          <p>
            Se ligares o Google Calendar, a autorização é dada por ti à Google e o acesso fica
            limitado ao teu calendário. O token de acesso fica só neste dispositivo e nunca é
            guardado na nossa base de dados. Podes desligar quando quiseres em Definições ou na
            aba Calendário; desligar não apaga nada no Google.
          </p>
          <h2>O que não fazemos</h2>
          <p>
            Não vendemos dados, não mostramos publicidade, não ligamos a contas bancárias e não
            partilhamos os teus registos com outras pessoas. Objetivos partilhados e
            notificações ainda não existem; se um dia existirem, serão sempre por tua escolha.
          </p>
          <h2>Os teus direitos</h2>
          <p>
            Podes consultar e corrigir os teus dados na app, exportá-los em JSON em Definições →
            Os teus dados, e apagar registos individualmente. Para apagar a conta por completo,
            pede ao responsável pela app; enquanto esta é uma versão de teste, esse apagamento é
            feito manualmente e confirmado contigo.
          </p>
        </>
      ) : (
        <>
          <p className="legal-updated">Última atualização: 14 de dezembro de 2026 · versão de teste</p>
          <h2>O serviço</h2>
          <p>
            A {APP_NAME} ajuda-te a organizar calendário e objetivos de poupança. É uma
            ferramenta de organização pessoal: não é um banco, não guarda dinheiro real, não faz
            pagamentos nem dá aconselhamento financeiro. Os valores registados são os que tu
            introduces.
          </p>
          <h2>A tua conta</h2>
          <p>
            És responsável por manter a tua palavra-passe em segurança e pelos registos feitos na
            tua conta. Se partilhares o acesso com outra pessoa, ela verá e poderá alterar os
            teus dados.
          </p>
          <h2>Versão de teste</h2>
          <p>
            Esta versão está em teste e pode mudar ou ter interrupções. Fazemos cópias e
            exportações possíveis, mas recomendamos exportares os teus dados de vez em quando em
            Definições → Os teus dados.
          </p>
          <h2>Utilização aceitável</h2>
          <p>
            Não uses o serviço para fins ilícitos nem tentes aceder a dados de outras contas. O
            acesso pode ser suspenso em caso de abuso.
          </p>
        </>
      )}
    </main>
  )
}
