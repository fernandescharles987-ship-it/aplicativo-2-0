import { ChangeEvent, FormEvent, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { saveProfile, type Genero, type ProfileData } from '../lib/profile'
import { signOut } from '../lib/supabase'
import { Spinner, WaitingOverlay, waitMinimum, WalletIcon } from '../components/Loading'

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
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [fotoBusy, setFotoBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const hoje = new Date().toISOString().slice(0, 10)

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
    setError('')
    setSigningOut(true)
    const startedAt = Date.now()
    try {
      // Véu «A sair…» visível um mínimo antes de terminar a sessão
      // (depois disso o App volta logo ao login).
      await waitMinimum(startedAt)
      await signOut()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível sair. Tenta outra vez.')
      setSigningOut(false)
    }
  }

  return (
    <section className="auth-screen" aria-label={editing ? 'O teu perfil' : 'Criar o teu perfil'}>
      <div className="auth-body profile-body">
        {editing && onBack ? (
          <button
            type="button"
            className="profile-back"
            aria-label="Voltar"
            disabled={busy || signingOut}
            onClick={onBack}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m14.5 5.5-6 6.5 6 6.5" />
            </svg>
          </button>
        ) : (
          <button
            type="button"
            className="profile-signout"
            disabled={busy || signingOut}
            onClick={handleSignOut}
          >
            {signingOut ? <Spinner label="A sair…" /> : null}
            {signingOut ? 'A sair…' : 'Sair'}
          </button>
        )}
        <div className="auth-brand">
          <span className="auth-brand-mark"><WalletIcon size={22} /></span>
          <strong>Finanças Pessoais</strong>
        </div>
        <form className="auth-form" onSubmit={submit} aria-busy={busy || signingOut}>
          <h2>{editing ? 'O teu perfil' : 'Cria o teu perfil'}</h2>
          <p className="profile-intro">
            {editing
              ? 'Os dados que colocaste quando criaste a conta.'
              : 'Só desta vez: os teus primeiros dados.'}
          </p>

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
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
                </svg>
              )}
            </button>
            <span className="profile-photo-label">
              {fotoBusy ? 'A preparar a foto…' : foto ? 'Toca para mudar a foto' : 'Adicionar foto'}
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="visually-hidden"
              aria-label="Escolher foto de perfil"
              onChange={escolherFoto}
            />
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

          {editing && (
            <>
              <label htmlFor="profile-email">Email</label>
              <input
                id="profile-email"
                className="input profile-email-input"
                value={user.email ?? ''}
                readOnly
                disabled
                autoComplete="email"
              />
            </>
          )}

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
          <button className="auth-btn auth-btn-primary" disabled={busy || signingOut || fotoBusy}>
            {busy && <Spinner label="A guardar…" />}
            {busy ? 'A guardar…' : editing ? 'Guardar' : 'Guardar e continuar'}
          </button>
        </form>
      </div>
      {busy && <WaitingOverlay text="A guardar o teu perfil…" />}
      {signingOut && <WaitingOverlay text="A sair…" />}
    </section>
  )
}
