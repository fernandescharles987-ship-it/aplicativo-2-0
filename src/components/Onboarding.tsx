import { useState } from 'react'
import { BrandMark } from './Loading'
import { IconCalendar, IconSync, IconTarget } from './Icons'

const STEPS = [
  {
    icon: <BrandMark size={44} />,
    title: 'O teu dinheiro, com rumo',
    text: 'Calendário e objetivos de poupança num só lugar, com uma estrela de referência: sabes sempre para onde estás a ir e quanto falta.',
  },
  {
    icon: <IconTarget size={44} />,
    title: 'Objetivos que se planeiam',
    text: 'Cria metas com fases, prazos e simulador. Regista depósitos, vê o ritmo necessário e recebe o alerta quando um objetivo está em risco.',
  },
  {
    icon: <IconCalendar size={44} />,
    title: 'Calendário ligado ao Google',
    text: 'Eventos, tarefas e aniversários sincronizados nos dois sentidos com o teu Google Calendar — sem botões de atualizar.',
  },
  {
    icon: <IconSync size={44} />,
    title: 'Sempre sincronizado',
    text: 'O servidor é a fonte oficial: o que mudas num telefone aparece no outro, e uma eliminação confirmada nunca ressuscita.',
  },
]

/**
 * Boas-vindas guiadas de primeira utilização (uma vez por utilizador
 * neste dispositivo). Saltável a qualquer momento.
 */
export default function Onboarding({
  onDone,
  onCreateGoal,
}: {
  onDone: () => void
  onCreateGoal: () => void
}) {
  const [step, setStep] = useState(0)
  const last = step === STEPS.length - 1
  const current = STEPS[step]

  return (
    <div className="onboarding-root" role="dialog" aria-modal="true" aria-label="Boas-vindas">
      <div className="onboarding-card">
        <button type="button" className="onboarding-skip" onClick={onDone}>
          Saltar
        </button>
        <div className="onboarding-art" key={step} aria-hidden="true">
          {current.icon}
        </div>
        <h2 key={`t-${step}`}>{current.title}</h2>
        <p key={`p-${step}`}>{current.text}</p>
        <div className="onboarding-dots" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span key={i} className={i === step ? 'onboarding-dot-on' : ''} />
          ))}
        </div>
        <div className="onboarding-actions">
          {step > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => setStep(step - 1)}>
              Anterior
            </button>
          )}
          {last ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={onDone}>
                Explorar
              </button>
              <button type="button" className="btn btn-primary" onClick={onCreateGoal}>
                Criar o primeiro objetivo
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
              Continuar
            </button>
          )}
        </div>
        <p className="sr-only" role="status">
          Passo {step + 1} de {STEPS.length}: {current.title}
        </p>
      </div>
    </div>
  )
}
