import { Component, type ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background px-4">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center">
            <p className="text-base font-semibold text-content">Algo salió mal al cargar esta pantalla</p>
            <p className="mt-2 text-sm text-content-muted">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white"
            >
              Recargar la página
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
