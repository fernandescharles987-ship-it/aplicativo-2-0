import { useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { ProfileData } from '../lib/profile'
import { fetchEvents } from '../lib/calendar'
import { fetchGoals } from '../lib/goals'
import {
  disconnectGoogleCalendar,
  getGoogleConnectionState,
  wasGoogleConnected,
} from '../lib/googleCalendar'
import { APP_NAME, APP_VERSION_LABEL } from '../lib/appInfo'
import { ConfirmDialog, useOnline, useToast } from '../components/Feedback'
import {
  IconChevron,
  IconDownload,
  IconHelp,
  IconInfo,
  IconMenu,
  IconShield,
  IconSignOut,
  IconSync,
  IconUser,
} from '../components/Icons'
import { Spinner } from '../components/Loading'

interface Props {
  user: User
  profile: ProfileData
  onOpenMenu: () => void
  onNavigate: (view: 'profile' | 'help' | 'privacy' | 'terms') => void
  onSignOut: () => void
  signingOut: boolean
}

function Row({
  icon,
  label,
  hint,
  onClick,
  danger,
  disabled,
}: {
  icon: React.ReactNode
  label: string
  hint?: string
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={`settings-row${danger ? ' settings-row-danger' : ''}`}
      onClick={onClick}
      disabled={disabled || !onClick}
    >
      <span className="settings-row-icon">{icon}</span>
      <span className="settings-row-main">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      {onClick && <IconChevron size={16} />}
    </button>
  )
}

export default function SettingsPage({
  user,
  profile,
  onOpenMenu,
  onNavigate,
  onSignOut,
  signingOut,
}: Props) {
  const toast = useToast()
  const online = useOnline()
  const [googleLigado, setGoogleLigado] = useState(() => wasGoogleConnected(user.id))
  const [googleConta, setGoogleConta] = useState(
    () => getGoogleConnectionState(user.id)?.conta ?? '',
  )
  const [exporting, setExporting] = useState(false)
  const [novaPassword, setNovaPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [confirm, setConfirm] = useState<'google' | 'outras-sessoes' | null>(null)
  const [confirmBusy, setConfirmBusy] = useState(false)

  useEffect(() => {
    setGoogleLigado(wasGoogleConnected(user.id))
    setGoogleConta(getGoogleConnectionState(user.id)?.conta ?? '')
  }, [user.id])

  async function exportarDados() {
    setExporting(true)
    try {
      const [events, goals] = await Promise.all([fetchEvents(user), fetchGoals(user)])
      const payload = {
        aplicacao: APP_NAME,
        versao: APP_VERSION_LABEL,
        exportado_em: new Date().toISOString(),
        conta: { email: user.email ?? null },
        perfil: profile,
        calendario: events.events,
        objetivos: goals.goals,
        movimentos_objetivos: goals.movements,
        etapas_objetivos: goals.phases,
        fotos_objetivos: goals.photos.map(({ foto_base64: _foto, ...resto }) => resto),
        nota: 'As fotos de progresso não vão neste ficheiro para o manter leve; continuam guardadas na tua conta.',
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `financas-pessoais-dados-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 4000)
      toast('Dados exportados em JSON.')
    } catch {
      toast('Não foi possível exportar agora. Tenta outra vez.', 'error')
    } finally {
      setExporting(false)
    }
  }

  async function mudarPassword(e: React.FormEvent) {
    e.preventDefault()
    setPasswordError('')
    if (novaPassword.length < 8) {
      setPasswordError('A palavra-passe precisa de pelo menos 8 caracteres.')
      return
    }
    if (novaPassword !== confirmPassword) {
      setPasswordError('As palavras-passe não coincidem.')
      return
    }
    setPasswordBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: novaPassword })
      if (error) throw error
      setNovaPassword('')
      setConfirmPassword('')
      toast('Palavra-passe alterada.')
    } catch {
      setPasswordError('Não foi possível alterar a palavra-passe. Entra outra vez e tenta de novo.')
    } finally {
      setPasswordBusy(false)
    }
  }

  async function confirmarAcao() {
    if (!confirm) return
    setConfirmBusy(true)
    try {
      if (confirm === 'google') {
        await disconnectGoogleCalendar(user.id)
        setGoogleLigado(false)
        setGoogleConta('')
        toast('Google Calendar desligado neste dispositivo.')
      } else {
        const { error } = await supabase.auth.signOut({ scope: 'others' })
        if (error) throw error
        toast('Sessões nos outros dispositivos terminadas.')
      }
      setConfirm(null)
    } catch {
      toast('Não foi possível concluir. Tenta outra vez.', 'error')
    } finally {
      setConfirmBusy(false)
    }
  }

  return (
    <main className="page">
      <header className="page-header">
        <button type="button" className="icon-btn" aria-label="Abrir o menu" onClick={onOpenMenu}>
          <IconMenu />
        </button>
        <h1>Definições</h1>
      </header>

      <section className="settings-group" aria-labelledby="set-conta">
        <h2 id="set-conta">Conta</h2>
        <div className="settings-card">
          <Row
            icon={<IconUser />}
            label={profile.nome.trim() || 'O teu perfil'}
            hint={user.email ?? undefined}
            onClick={() => onNavigate('profile')}
          />
          <Row
            icon={<IconSync />}
            label="Sincronização"
            hint={
              online
                ? 'Ativa · o servidor é a fonte oficial; alterações aparecem nos outros dispositivos'
                : 'Sem ligação · alterações ficam pendentes neste dispositivo'
            }
          />
        </div>
      </section>

      <section className="settings-group" aria-labelledby="set-seguranca">
        <h2 id="set-seguranca">Segurança</h2>
        <div className="settings-card">
          <form className="settings-form" onSubmit={mudarPassword} noValidate>
            <label htmlFor="nova-password">Nova palavra-passe</label>
            <input
              id="nova-password"
              type="password"
              autoComplete="new-password"
              value={novaPassword}
              onChange={(e) => setNovaPassword(e.target.value)}
              placeholder="Pelo menos 8 caracteres"
              aria-invalid={Boolean(passwordError)}
              aria-describedby={passwordError ? 'password-error' : undefined}
            />
            <label htmlFor="confirm-password">Confirmar palavra-passe</label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repete a nova palavra-passe"
              aria-invalid={Boolean(passwordError)}
            />
            {passwordError && (
              <p id="password-error" className="field-error" role="alert">
                {passwordError}
              </p>
            )}
            <button
              type="submit"
              className="btn btn-primary"
              disabled={passwordBusy || !novaPassword || !confirmPassword}
            >
              {passwordBusy ? 'A alterar…' : 'Alterar palavra-passe'}
            </button>
          </form>
          <Row
            icon={<IconShield />}
            label="Terminar sessões noutros dispositivos"
            hint="Mantém esta sessão ativa"
            onClick={() => setConfirm('outras-sessoes')}
          />
        </div>
      </section>

      <section className="settings-group" aria-labelledby="set-ligacoes">
        <h2 id="set-ligacoes">Ligações</h2>
        <div className="settings-card">
          <Row
            icon={<IconSync />}
            label="Google Calendar"
            hint={
              googleLigado
                ? `Ligado${googleConta ? ` · ${googleConta}` : ''} · gere a ligação na aba Calendário`
                : 'Não ligado neste dispositivo · liga na aba Calendário'
            }
            onClick={googleLigado ? () => setConfirm('google') : undefined}
          />
          <Row
            icon={<IconInfo />}
            label="Notificações"
            hint="Em breve · os lembretes ficam guardados, ainda sem avisos no telemóvel"
          />
          <Row
            icon={<IconInfo />}
            label="Objetivos partilhados"
            hint="Em breve · por agora cada conta vê apenas os seus dados"
          />
        </div>
      </section>

      <section className="settings-group" aria-labelledby="set-dados">
        <h2 id="set-dados">Os teus dados</h2>
        <div className="settings-card">
          <button
            type="button"
            className="settings-row"
            onClick={() => void exportarDados()}
            disabled={exporting}
          >
            <span className="settings-row-icon">
              {exporting ? <Spinner label="A exportar…" /> : <IconDownload />}
            </span>
            <span className="settings-row-main">
              <strong>{exporting ? 'A exportar…' : 'Exportar os meus dados'}</strong>
              <small>Perfil, calendário e objetivos em JSON</small>
            </span>
            <IconChevron size={16} />
          </button>
          <Row
            icon={<IconShield />}
            label="Privacidade"
            hint="O que guardamos, onde e os teus direitos"
            onClick={() => onNavigate('privacy')}
          />
          <Row
            icon={<IconInfo />}
            label="Termos de utilização"
            onClick={() => onNavigate('terms')}
          />
        </div>
      </section>

      <section className="settings-group" aria-labelledby="set-ajuda">
        <h2 id="set-ajuda">Ajuda e sobre</h2>
        <div className="settings-card">
          <Row
            icon={<IconHelp />}
            label="Ajuda e perguntas frequentes"
            onClick={() => onNavigate('help')}
          />
          <Row
            icon={<IconInfo />}
            label={`Sobre · ${APP_NAME}`}
            hint={`Versão ${APP_VERSION_LABEL} · português (Portugal) · euros (€)`}
          />
        </div>
      </section>

      <div className="settings-card settings-signout">
        <Row
          icon={signingOut ? <Spinner label="A sair…" /> : <IconSignOut />}
          label={signingOut ? 'A sair…' : 'Sair'}
          danger
          disabled={signingOut}
          onClick={onSignOut}
        />
      </div>

      {confirm === 'google' && (
        <ConfirmDialog
          options={{
            title: 'Desligar o Google Calendar?',
            body: 'Os eventos do Google deixam de aparecer neste dispositivo. Nada é apagado no Google nem na app; podes voltar a ligar na aba Calendário.',
            confirmLabel: 'Desligar',
          }}
          busy={confirmBusy}
          onConfirm={() => void confirmarAcao()}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm === 'outras-sessoes' && (
        <ConfirmDialog
          options={{
            title: 'Terminar as outras sessões?',
            body: 'Todos os outros dispositivos onde esta conta está aberta terão de entrar outra vez. Esta sessão continua ativa.',
            confirmLabel: 'Terminar sessões',
          }}
          busy={confirmBusy}
          onConfirm={() => void confirmarAcao()}
          onCancel={() => setConfirm(null)}
        />
      )}
    </main>
  )
}
