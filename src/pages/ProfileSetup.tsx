import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { saveProfile, type Genero, type ProfileData } from '../lib/profile'
import { membroDesde, metodoEntrada } from '../lib/profileSummary'
import { fetchEvents } from '../lib/calendar'
import { fetchGoals, formatEur } from '../lib/goals'
import {
  fetchGoogleEvents,
  getGoogleConnectionState,
  getStoredGoogleToken,
} from '../lib/googleCalendar'
import { proximoEvento, resumoHome, resumoObjetivosHome, rotuloContagem } from '../lib/home'
import { signOut } from '../lib/supabase'
import { BrandMark, Spinner, WaitingOverlay, waitMinimum, Wordmark } from '../components/Loading'

const MAX_FOTO_BYTES = 200 * 1024

/** Reduz a foto escolhida (máx. 512px, JPEG) até caber em ~200 KB em base64. */
async function fotoParaBase64(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.85, 0.7, 0.55, 0.4]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      if (dataUrl.length <= MAX_FOTO_BYTES) return dataUrl
    }
    return canvas.toDataURL('image/jpeg', 0.3)
  } finally {
    bitmap.close()
  }
}

interface ResumoPerfil {
  objetivosAtivos: number | null
  totalGuardadoCents: number | null
  eventosProximos: number | null
  proximoTitulo: string
  proximoDetalhe: string
  googleLigado: boolean
  googleConta: string | null
  parcial: boolean
}

const fmtMembroDesde = new Intl.DateTimeFormat('pt-PT', {
  month: 'long',
  year: 'numeric',
})
const fmtProximoDia = new Intl.DateTimeFormat('pt-PT', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const fmtProximaHora = new Intl.DateTimeFormat('pt-PT', {
  hour: '2-digit',
  minute: '2-digit',
})

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

interface Props {
  user: User
  initial: ProfileData
  onDone: (profile: ProfileData, aviso?: string) => void
  /** 'setup': página única do primeiro login. 'edit': página de perfil aberta a partir do menu. */
  variant?: 'setup' | 'edit'
  onBack?: () => void
}

/**
 * Formulário de perfil.
 * No primeiro login é a página única de primeiros dados; depois, aberta
 * a partir do topo do menu, mostra e permite editar esses mesmos dados.
 */
export default function ProfileSetupPage({ user, initial, onDone, variant = 'setup', onBack }: Props) {
  const editing = variant === 'edit'
  const [nome, setNome] = useState(initial.nome)
  const [dataNascimento, setDataNascimento] = useState(initial.data_nascimento)
  const [genero, setGenero] = useState<Genero | ''>(initial.genero)
  const [foto, setFoto] = useState<string | null>(initial.foto_base64 ?? initial.foto_url)
  const [error, setError] = useState('')
  const [signOutError, setSignOutError] = useState('')
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [fotoBusy, setFotoBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const hoje = new Date().toISOString().slice(0, 10)
  const [resumo, setResumo] = useState<ResumoPerfil | null>(null)
  const [resumoErro, setResumoErro] = useState(false)
  const entrada = useMemo(() => metodoEntrada(user), [user])
  const desde = useMemo(() => membroDesde(user), [user])
  const nomeVisivel = nome.trim() || initial.nome.trim() || user.email?.split('@')[0] || 'A tua conta'
  const iniciais = nomeVisivel
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase())
    .join('')

  useEffect(() => {
    if (!editing) return
    let active = true

    async function carregarResumo() {
      const agora = new Date()
      const ligacaoGoogle = getGoogleConnectionState(user.id)
      const tokenGoogle = getStoredGoogleToken(user.id)
      const [objetivosRes, eventosRes] = await Promise.allSettled([
        fetchGoals(user),
        fetchEvents(user),
      ])

      let objetivosAtivos: number | null = null
      let totalGuardadoCents: number | null = null
      if (objetivosRes.status === 'fulfilled') {
        const totais = resumoObjetivosHome(objetivosRes.value, agora)
        objetivosAtivos = totais.ativos
        totalGuardadoCents = totais.totalGuardadoCents
      }

      let eventosProximos: number | null = null
      let proximoTitulo = ''
      let proximoDetalhe = ''
      let parcial = objetivosRes.status === 'rejected' || eventosRes.status === 'rejected'

      if (eventosRes.status === 'fulfilled') {
        const daApp = eventosRes.value.events
        let doGoogle: typeof daApp = []
        if (tokenGoogle) {
          try {
            const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())
            const limite = new Date(inicio.getTime() + 9 * 24 * 60 * 60 * 1000)
            const buscados = await fetchGoogleEvents(user.id, tokenGoogle, inicio, limite)
            const sincronizados = new Set(
              daApp.map((ev) => ev.google_event_id).filter((id): id is string => Boolean(id)),
            )
            doGoogle = buscados.filter((ev) => !sincronizados.has(ev.google_event_id ?? ''))
          } catch {
            parcial = true
          }
        }
        const eventos = [...daApp, ...doGoogle]
        eventosProximos = resumoHome(eventos, agora).proximos7Dias
        const proximo = proximoEvento(eventos, agora)
        if (proximo) {
          proximoTitulo = proximo.ev.titulo
          const dia = capitalizar(fmtProximoDia.format(proximo.inicio).replace('.', ''))
          proximoDetalhe = proximo.aDecorrer
            ? `A decorrer agora · ${dia}, ${fmtProximaHora.format(proximo.inicio)}`
            : `${dia}, ${fmtProximaHora.format(proximo.inicio)} · ${rotuloContagem(proximo.inicio, agora)}`
        } else if (eventosProximos > 0) {
          proximoDetalhe = 'Nos próximos 7 dias'
        } else {
          proximoDetalhe = 'Sem eventos nos próximos 7 dias'
        }
      }

      if (!active) return
      setResumo({
        objetivosAtivos,
        totalGuardadoCents,
        eventosProximos,
        proximoTitulo,
        proximoDetalhe,
        googleLigado: ligacaoGoogle !== null || tokenGoogle !== null,
        googleConta: ligacaoGoogle?.conta ?? null,
        parcial,
      })
      setResumoErro(parcial)
    }

    void carregarResumo()
    return () => {
      active = false
    }
  }, [editing, user])

  async function escolherFoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    if (!file.type.startsWith('image/')) {
      setError('Escolhe um ficheiro de imagem.')
      return
    }
    setFotoBusy(true)
    try {
      setFoto(await fotoParaBase64(file))
    } catch {
      setError('Não foi possível ler essa imagem. Tenta outra.')
    } finally {
      setFotoBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!nome.trim()) { setError('Escreve o teu nome.'); return }
    if (!dataNascimento) { setError('Indica a tua data de nascimento.'); return }
    const nascimento = new Date(`${dataNascimento}T00:00:00`)
    if (Number.isNaN(nascimento.getTime()) || dataNascimento > hoje) {
      setError('Data de nascimento inválida.')
      return
    }
    if (!genero) { setError('Seleciona o género.'); return }

    setBusy(true)
    const startedAt = Date.now()
    try {
      const saved: ProfileData = {
        nome: nome.trim(),
        data_nascimento: dataNascimento,
        genero,
        foto_url: foto && !foto.startsWith('data:') ? foto : null,
        foto_base64: foto && foto.startsWith('data:') ? foto : null,
        perfil_completo: true,
        updated_at: initial.updated_at,
      }
      const resultado = await saveProfile(user, saved)
      // Véu «A guardar o teu perfil…» visível um mínimo.
      await waitMinimum(startedAt)
      if (resultado.conflito) {
        // Outra versão mais recente ganhou: mostrar os valores do
        // servidor e avisar, sem fingir que esta alteração guardou.
        setNome(resultado.profile.nome)
        setDataNascimento(resultado.profile.data_nascimento)
        setGenero(resultado.profile.genero)
        setFoto(resultado.profile.foto_base64 ?? resultado.profile.foto_url)
        setError(resultado.conflito)
        setBusy(false)
        return
      }
      onDone(
        resultado.profile,
        resultado.localOnly
          ? 'Perfil guardado neste dispositivo, a aguardar confirmação do servidor. Sincroniza sozinho quando a ligação voltar.'
          : undefined,
      )
    } catch {
      await waitMinimum(startedAt)
      setError('Não foi possível guardar o perfil. Tenta outra vez.')
      setBusy(false)
    }
  }

  async function handleSignOut() {
    setSignOutError('')
    setSigningOut(true)
    const startedAt = Date.now()
    try {
      // Véu «A sair…» visível um mínimo antes de terminar a sessão
      // (depois disso o App volta logo ao login).
      await waitMinimum(startedAt)
      await signOut()
    } catch (err) {
      setSignOutError(err instanceof Error ? err.message : 'Não foi possível sair. Tenta outra vez.')
      setSigningOut(false)
    }
  }

  const fotoInicial = initial.foto_base64 ?? initial.foto_url
  const alterado =
    nome !== initial.nome ||
    dataNascimento !== initial.data_nascimento ||
    genero !== initial.genero ||
    foto !== fotoInicial
  const nascimento = dataNascimento ? new Date(`${dataNascimento}T00:00:00`) : null
  const idade =
    nascimento && !Number.isNaN(nascimento.getTime()) && dataNascimento <= hoje
      ? Math.max(
          0,
          new Date().getFullYear() -
            nascimento.getFullYear() -
            (new Date() <
            new Date(new Date().getFullYear(), nascimento.getMonth(), nascimento.getDate())
              ? 1
              : 0),
        )
      : null

  const fotoInput = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      className="visually-hidden"
      aria-label="Escolher foto de perfil"
      onChange={escolherFoto}
    />
  )

  if (!editing) {
    return (
      <section className="auth-screen" aria-label="Criar o teu perfil">
        <div className="auth-body profile-body">
          <button
            type="button"
            className="profile-signout"
            disabled={busy || signingOut}
            onClick={handleSignOut}
          >
            {signingOut ? <Spinner label="A sair…" /> : null}
            {signingOut ? 'A sair…' : 'Sair'}
          </button>
          <div className="auth-brand">
            <span className="auth-brand-mark"><BrandMark size={26} /></span>
            <Wordmark />
          </div>
          <form className="auth-form" onSubmit={submit} aria-busy={busy || signingOut}>
            <h2>Cria o teu perfil</h2>
            <p className="profile-intro">Só desta vez: os teus primeiros dados.</p>

            <div className="profile-photo">
              <button
                type="button"
                className="profile-photo-btn"
                aria-label={foto ? 'Mudar a foto de perfil' : 'Adicionar foto de perfil'}
                disabled={busy || signingOut || fotoBusy}
                onClick={() => fileRef.current?.click()}
              >
                {fotoBusy ? (
                  <Spinner label="A preparar a foto…" />
                ) : foto ? (
                  <img src={foto} alt="A tua foto de perfil" />
                ) : (
                  <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
                  </svg>
                )}
              </button>
              <span className="profile-photo-label">
                {fotoBusy ? 'A preparar a foto…' : foto ? 'Toca para mudar a foto' : 'Adicionar foto'}
              </span>
              {fotoInput}
            </div>

            <label htmlFor="profile-name">Nome</label>
            <input
              id="profile-name"
              className="input"
              value={nome}
              disabled={busy || signingOut}
              onChange={(e) => setNome(e.target.value)}
              autoComplete="name"
              placeholder="O teu nome"
            />

            <label htmlFor="profile-birth">Data de nascimento</label>
            <input
              id="profile-birth"
              className="input"
              type="date"
              value={dataNascimento}
              max={hoje}
              disabled={busy || signingOut}
              onChange={(e) => setDataNascimento(e.target.value)}
              autoComplete="bday"
            />

            <label htmlFor="profile-gender">Género</label>
            <select
              id="profile-gender"
              className="input profile-select"
              value={genero}
              disabled={busy || signingOut}
              onChange={(e) => setGenero(e.target.value as Genero | '')}
            >
              <option value="" disabled>Seleciona…</option>
              <option value="feminino">Feminino</option>
              <option value="masculino">Masculino</option>
              <option value="outro">Outro</option>
              <option value="prefiro_nao_dizer">Prefiro não dizer</option>
            </select>

            {error && <p className="error" role="alert">{error}</p>}
            {signOutError && <p className="error" role="alert">{signOutError}</p>}
            <button className="auth-btn auth-btn-primary" disabled={busy || signingOut || fotoBusy}>
              {busy && <Spinner label="A guardar…" />}
              {busy ? 'A guardar…' : 'Guardar e continuar'}
            </button>
          </form>
        </div>
        {busy && <WaitingOverlay text="A guardar o teu perfil…" />}
        {signingOut && <WaitingOverlay text="A sair…" />}
      </section>
    )
  }

  return (
    <section className="profile-page" aria-label="O teu perfil">
      <div className="profile-shell">
        <header className="profile-topbar">
          {onBack ? (
            <button
              type="button"
              className="profile-back profile-back-inline"
              aria-label="Voltar"
              disabled={busy || signingOut}
              onClick={onBack}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m14.5 5.5-6 6.5 6 6.5" />
              </svg>
            </button>
          ) : (
            <span className="profile-topbar-spacer" aria-hidden="true" />
          )}
          <div className="profile-topbar-brand">
            <BrandMark size={28} />
            <Wordmark />
          </div>
          <span className="profile-topbar-spacer" aria-hidden="true" />
        </header>

        <div className="profile-hero">
          <div className="profile-hero-mark" aria-hidden="true">
            <BrandMark size={34} />
          </div>
          <div className="profile-hero-photo-wrap">
            <button
              type="button"
              className="profile-hero-photo"
              aria-label={foto ? 'Mudar a foto de perfil' : 'Adicionar foto de perfil'}
              disabled={busy || signingOut || fotoBusy}
              onClick={() => fileRef.current?.click()}
            >
              {fotoBusy ? (
                <Spinner label="A preparar a foto…" />
              ) : foto ? (
                <img src={foto} alt="A tua foto de perfil" />
              ) : (
                <span aria-hidden="true">{iniciais || '?'}</span>
              )}
            </button>
            <span className="profile-photo-camera" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 8h3l2-2.5h6L17 8h3v11H4z" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
            </span>
            {fotoInput}
          </div>
          <h1>{nomeVisivel}</h1>
          {user.email && <p className="profile-hero-email">{user.email}</p>}
          <div className="profile-hero-chips">
            {desde && (
              <span>Membro desde {capitalizar(fmtMembroDesde.format(desde))}</span>
            )}
            {entrada && <span>Entrada por {entrada}</span>}
            {idade !== null && <span>{idade} anos</span>}
          </div>
          <p className="profile-photo-hint">
            {fotoBusy ? 'A preparar a foto…' : 'Toca na foto para a mudar'}
          </p>
        </div>

        <section className="profile-section" aria-labelledby="profile-summary-title">
          <div className="profile-section-head">
            <div>
              <h2 id="profile-summary-title">Resumo da conta</h2>
              <p>Os teus números reais, atualizados ao abrir o perfil.</p>
            </div>
            {!resumo && <Spinner label="A carregar o resumo…" />}
          </div>

          <div className="profile-summary-grid" aria-busy={!resumo}>
            <article className="profile-summary-card">
              <span>Objetivos ativos</span>
              <strong>{resumo?.objetivosAtivos ?? '…'}</strong>
              <small>
                {resumo?.objetivosAtivos === 0
                  ? 'Ainda sem objetivos ativos'
                  : 'A acompanhar agora'}
              </small>
            </article>
            <article className="profile-summary-card">
              <span>Guardado nos objetivos</span>
              <strong>
                {resumo?.totalGuardadoCents === null || resumo?.totalGuardadoCents === undefined
                  ? '…'
                  : formatEur(resumo.totalGuardadoCents)}
              </strong>
              <small>Reserva atual dos objetivos ativos</small>
            </article>
            <article className="profile-summary-card">
              <span>Eventos próximos</span>
              <strong>{resumo?.eventosProximos ?? '…'}</strong>
              <small>Hoje e nos próximos 7 dias</small>
            </article>
            <article className="profile-summary-card">
              <span>Google Calendar</span>
              <strong className="profile-summary-status">
                <i className={resumo?.googleLigado ? 'profile-dot profile-dot-on' : 'profile-dot'} />
                {resumo ? (resumo.googleLigado ? 'Ligado' : 'Não ligado') : '…'}
              </strong>
              <small>
                {resumo?.googleConta
                  ? resumo.googleConta
                  : resumo?.googleLigado
                    ? 'Neste dispositivo'
                    : 'Neste dispositivo'}
              </small>
            </article>
          </div>

          {resumo?.proximoDetalhe && (
            <div className="profile-next-event">
              <span>Próximo compromisso</span>
              <strong>{resumo.proximoTitulo || 'Calendário'}</strong>
              <small>{resumo.proximoDetalhe}</small>
            </div>
          )}
          {resumoErro && (
            <p className="profile-summary-note" role="status">
              Parte do resumo não pôde ser atualizada agora. Os dados guardados não foram alterados.
            </p>
          )}
        </section>

        <form
          className="profile-section profile-form-card"
          onSubmit={submit}
          aria-busy={busy || signingOut}
          aria-labelledby="profile-personal-title"
        >
          <div className="profile-section-head">
            <div>
              <h2 id="profile-personal-title">Dados pessoais</h2>
              <p>Foto, nome, nascimento e género.</p>
            </div>
            {alterado && <span className="profile-dirty">Por guardar</span>}
          </div>

          <label htmlFor="profile-name">Nome</label>
          <input
            id="profile-name"
            className="input"
            value={nome}
            disabled={busy || signingOut}
            onChange={(e) => setNome(e.target.value)}
            autoComplete="name"
            placeholder="O teu nome"
          />

          <div className="profile-form-grid">
            <div>
              <label htmlFor="profile-birth">Data de nascimento</label>
              <input
                id="profile-birth"
                className="input"
                type="date"
                value={dataNascimento}
                max={hoje}
                disabled={busy || signingOut}
                onChange={(e) => setDataNascimento(e.target.value)}
                autoComplete="bday"
              />
            </div>
            <div>
              <label htmlFor="profile-gender">Género</label>
              <select
                id="profile-gender"
                className="input profile-select"
                value={genero}
                disabled={busy || signingOut}
                onChange={(e) => setGenero(e.target.value as Genero | '')}
              >
                <option value="" disabled>Seleciona…</option>
                <option value="feminino">Feminino</option>
                <option value="masculino">Masculino</option>
                <option value="outro">Outro</option>
                <option value="prefiro_nao_dizer">Prefiro não dizer</option>
              </select>
            </div>
          </div>

          {error && <p className="error" role="alert">{error}</p>}
          <button className="auth-btn auth-btn-primary profile-save" disabled={busy || signingOut || fotoBusy}>
            {busy && <Spinner label="A guardar…" />}
            {busy ? 'A guardar…' : 'Guardar alterações'}
          </button>
          <p className="profile-save-note">
            Só fica guardado depois de o servidor confirmar. Sem ligação, fica pendente neste dispositivo e sincroniza depois.
          </p>
        </form>

        <section className="profile-section" aria-labelledby="profile-account-title">
          <div className="profile-section-head">
            <div>
              <h2 id="profile-account-title">Conta</h2>
              <p>Como entras e o que está ligado.</p>
            </div>
          </div>
          <dl className="profile-rows">
            {user.email && (
              <div>
                <dt>Email</dt>
                <dd>{user.email}</dd>
              </div>
            )}
            {entrada && (
              <div>
                <dt>Método de entrada</dt>
                <dd>{entrada}</dd>
              </div>
            )}
            {desde && (
              <div>
                <dt>Membro desde</dt>
                <dd>{capitalizar(fmtMembroDesde.format(desde))}</dd>
              </div>
            )}
            <div>
              <dt>Google Calendar</dt>
              <dd>
                {resumo
                  ? resumo.googleLigado
                    ? resumo.googleConta
                      ? `Ligado · ${resumo.googleConta}`
                      : 'Ligado neste dispositivo'
                    : 'Não ligado neste dispositivo'
                  : 'A verificar…'}
              </dd>
            </div>
          </dl>
        </section>

        <section className="profile-section profile-session" aria-labelledby="profile-session-title">
          <div className="profile-section-head">
            <div>
              <h2 id="profile-session-title">Sessão e segurança</h2>
              <p>Proteção automática neste dispositivo.</p>
            </div>
            <span className="profile-session-badge">10 min</span>
          </div>
          <p className="profile-session-text">
            A sessão termina após <strong>10 minutos sem atividade</strong>. Mexer na app renova o prazo; o tempo com a página fechada também conta.
          </p>
          {signOutError && <p className="error" role="alert">{signOutError}</p>}
          <button
            type="button"
            className="profile-signout-btn"
            disabled={busy || signingOut}
            onClick={handleSignOut}
          >
            {signingOut && <Spinner label="A sair…" />}
            {signingOut ? 'A sair…' : 'Sair da conta neste dispositivo'}
          </button>
        </section>
      </div>
      {busy && <WaitingOverlay text="A guardar o teu perfil…" />}
      {signingOut && <WaitingOverlay text="A sair…" />}
    </section>
  )
}
