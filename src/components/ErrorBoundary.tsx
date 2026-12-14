import { Component, type ReactNode } from 'react'

/** Nunca um ecrã partido: erro inesperado mostra recuperação clara. */
export default class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="fatal">
        <h1>Algo correu mal</h1>
        <p>
          A app encontrou um erro inesperado. Os teus dados estão guardados no servidor e não
          foram afetados.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Recarregar a app
        </button>
      </main>
    )
  }
}
