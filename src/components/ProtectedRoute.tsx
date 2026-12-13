import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { getVerifiedTotpFactorId } from '@/lib/mfa'
import { MfaEnroll } from './MfaEnroll'
import { BrandMark } from '@/components/layout/BrandMark'
import { supabase } from '@/lib/supabase'
import { MfaChallenge } from './MfaChallenge'
import { ConsentGate } from './ConsentGate'

export function ProtectedRoute() {
  const { session, loading, isOwner, membership, profile, signOut, refreshProfile, refreshMembership } = useAuth()
  // SEC-007: el propietario sin factor TOTP verificado no entra a la app: ve solo la
  // inscripción. Los colaboradores no pasan por aquí (isOwner false).
  const [mfaState, setMfaState] = useState<'checking' | 'ok' | 'challenge'>('checking')
  const [hasFactor, setHasFactor] = useState<boolean | null>(null)
  const [challengeFactorId, setChallengeFactorId] = useState<string | null>(null)
  const [mfaNonce, setMfaNonce] = useState(0)
  const [noAccess, setNoAccess] = useState(false)
  useEffect(() => {
    if (!session || membership || mfaState !== 'ok') { setNoAccess(false); return }
    const t = window.setTimeout(() => setNoAccess(true), 6000)
    return () => window.clearTimeout(t)
  }, [session, membership, mfaState])

  // SEC-NEW-01: el chequeo de MFA depende solo de la sesión. Con la guarda AAL2 en el
  // servidor, una sesión aal1 no carga membresía; esperar por ella dejaría el reto sin salir.
  useEffect(() => {
    if (loading || !session) return
    let alive = true
    setMfaState('checking')
    void (async () => {
      const factorId = await getVerifiedTotpFactorId()
      if (!alive) return
      setHasFactor(factorId !== null)
      if (!factorId) { setMfaState('ok'); return }
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (!alive) return
      if (aal?.currentLevel === 'aal2') { setMfaState('ok'); return }
      setChallengeFactorId(factorId)
      setMfaState('challenge')
    })()
    return () => { alive = false }
  }, [loading, session, mfaNonce])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy text-on-navy">
        <p className="text-sm">Cargando…</p>
      </div>
    )
  }

  if (!session) return <Navigate to="/entrar" replace />

  if (mfaState === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy text-on-navy">
        <p className="text-sm">Cargando…</p>
      </div>
    )
  }

  if (mfaState === 'challenge' && challengeFactorId) {
    return (
      <div className="flex min-h-screen items-center justify-center auth-bg px-4">
        <div className="w-full max-w-sm">
          <div className="mb-6"><BrandMark size={44} /></div>
          <h1 className="t-h2 mb-1 text-on-navy">NEXCREDIT</h1>
          <p className="mb-8 text-sm text-on-navy/60">Verificación en dos pasos.</p>
          <MfaChallenge
            factorId={challengeFactorId}
            onVerified={() => { void refreshMembership(); setMfaNonce((n) => n + 1) }}
            onCancel={async () => { await signOut(); setChallengeFactorId(null) }}
          />
        </div>
      </div>
    )
  }

  // La membresía todavía se está resolviendo (tras entrar, llega justo después de la sesión).
  // Login ya garantiza que la fila existe, así que esperar aquí no deja a nadie atascado.
  if (!membership) {
    if (!noAccess) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-navy text-on-navy">
          <p className="text-sm">Cargando…</p>
        </div>
      )
    }
    return (
      <div className="flex min-h-screen items-center justify-center auth-bg px-4">
        <div className="w-full max-w-sm">
          <div className="mb-6"><BrandMark size={44} /></div>
          <h1 className="t-h2 mb-1 text-on-navy">Sin acceso activo</h1>
          <p className="mb-8 text-sm text-on-navy/60">
            Tu cuenta no tiene acceso activo a ningún negocio. Si crees que es un error, vuelve a entrar o contacta al propietario del negocio.
          </p>
          <button onClick={() => void signOut()} className="btn-solid w-full">Cerrar sesión y volver a entrar</button>
        </div>
      </div>
    )
  }

  if (isOwner && hasFactor === false) {
    return (
      <div className="flex min-h-screen items-center justify-center auth-bg px-4">
        <div className="w-full max-w-sm">
          <div className="mb-6"><BrandMark size={44} /></div>
          <h1 className="t-h2 mb-1 text-on-navy">NEXCREDIT</h1>
          <p className="mb-8 text-sm text-on-navy/60">
            Como propietario, tu cuenta exige verificación en dos pasos. Actívala para entrar.
          </p>
          <div className="glass-panel glass-strong p-6">
            <MfaEnroll onDone={() => setMfaState('ok')} />
          </div>
          <button onClick={() => void signOut()} className="mt-6 w-full text-center text-sm text-on-navy/60 hover:underline">Cerrar sesión</button>
        </div>
      </div>
    )
  }

  // Consentimiento de términos y privacidad: si el perfil existe y nunca aceptó,
  // no entra a la app sin aceptar. Cubre Google y usuarios actuales.
  if (profile && !profile.terms_accepted_at) {
    return <ConsentGate onAccepted={() => void refreshProfile()} />
  }
  return <Outlet />
}
