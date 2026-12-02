import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BrandMark } from '@/components/layout/BrandMark'
import { supabase } from '@/lib/supabase'

// Pantalla de consentimiento: se muestra (desde ProtectedRoute) cuando la cuenta
// no tiene terms_accepted_at. Cubre el registro con Google y los usuarios actuales
// que nunca vieron el checkbox. El registro por correo graba el consentimiento
// tras verificar el código; si algo falló ahí, esta pantalla lo recoge.
export function ConsentGate({ onAccepted }: { onAccepted: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleAccept() {
    setError(null)
    setBusy(true)
    const { error } = await supabase.rpc('record_terms_acceptance', { p_version: '1.0' })
    setBusy(false)
    if (error) {
      setError('No se pudo guardar tu aceptación. Intenta de nuevo.')
      return
    }
    onAccepted()
  }

  return (
    <div className="flex min-h-screen items-center justify-center auth-bg px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6"><BrandMark size={44} /></div>
        <h1 className="t-h2 mb-1 text-on-navy">Antes de seguir</h1>
        <p className="mb-8 text-sm text-on-navy/60">
          Para usar Capitalia tienes que aceptar los términos de servicio y la política de privacidad.
        </p>
        <div className="glass-panel glass-strong p-6 space-y-4">
          {error && (
            <p className="rounded bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          <p className="text-sm text-content-muted">
            Léelos aquí:
          </p>
          <p className="text-sm">
            <Link to="/terminos" target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">Términos de servicio</Link>
            {' · '}
            <Link to="/privacidad" target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">Política de privacidad</Link>
          </p>
          <p className="text-sm text-content-muted">
            Al aceptar confirmas que leíste ambos documentos y que estás de acuerdo con ellos.
          </p>
          <button type="button" onClick={handleAccept} disabled={busy} className="btn-solid w-full">
            {busy ? 'Guardando…' : 'Acepto los términos y la privacidad'}
          </button>
        </div>
      </div>
    </div>
  )
}
