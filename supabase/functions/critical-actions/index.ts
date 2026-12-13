import { createClient } from 'npm:@supabase/supabase-js@2'

const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://capitalia-beta.vercel.app,http://localhost:5173').split(',').map((o) => o.trim()).filter(Boolean)

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
}

// Lee el claim `aal` del JWT del llamador (sin verificar la firma: la firma ya
// la verificó asCaller.auth.getUser). Devuelve null si no se puede leer.
function jwtAal(authHeader: string): string | null {
  try {
    const token = authHeader.replace(/^Bearer\s+/i, '')
    const part = token.split('.')[1]
    const normalized = part.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(normalized)) as { aal?: unknown }
    return typeof payload.aal === 'string' ? payload.aal : null
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  const headers = corsHeaders(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response('ok', { headers })

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })

  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  let body: any
  try { body = await req.json() } catch { return json({ error: 'JSON inválido' }, 400) }
  const { action, password } = body

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
  const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const authHeader = req.headers.get('Authorization') ?? ''

  const asCaller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: authErr } = await asCaller.auth.getUser()
  if (authErr || !user || !user.email) return json({ error: 'No autorizado' }, 401)

  if (!password || typeof password !== 'string') return json({ error: 'Debe indicar su contraseña actual' }, 400)

  const admin = createClient(SUPABASE_URL, SERVICE_KEY)

  // Si la cuenta tiene un factor TOTP verificado, el token debe ser aal2 (haber
  // pasado el reto). La contraseña sola (aal1) no basta para verificar ni para
  // borrar todos los datos, igual que en collaborators-admin y platform-admin.
  const { data: factors } = await admin.auth.mfa.listFactors({ userId: user.id })
  const hasVerifiedTotp = (factors?.factors ?? []).some(
    (f) => f.factor_type === 'totp' && f.status === 'verified',
  )
  if (hasVerifiedTotp && jwtAal(authHeader) !== 'aal2') {
    return json({ error: 'Se requiere verificación de dos factores (MFA)' }, 403)
  }

  // Verificar la contraseña en un cliente aislado sin persistencia y cerrar solo
  // esa sesión local: signOut() sin alcance cerraría todas las sesiones del usuario.
  const verifier = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } })
  const { error: signInErr } = await verifier.auth.signInWithPassword({ email: user.email, password })
  if (signInErr) return json({ error: 'Contraseña incorrecta' }, 401)
  await verifier.auth.signOut({ scope: 'local' }).catch(() => {})

  if (action === 'verify_password') {
    return json({ ok: true })
  }

  const { data: member, error: memberErr } = await admin
    .from('business_members')
    .select('business_id, role, is_active')
    .eq('user_id', user.id)
    .maybeSingle()
  if (memberErr || !member || !member.is_active) return json({ error: 'No autorizado' }, 403)

  if (action === 'delete_all_data') {
    if (member.role !== 'owner') return json({ error: 'Solo el propietario puede eliminar todos los datos' }, 403)
    const { confirmation_text } = body
    if (confirmation_text !== 'ELIMINAR') {
      return json({ error: 'Debe escribir ELIMINAR para confirmar' }, 400)
    }
    const { error } = await admin.rpc('wipe_business_data', { p_business_id: member.business_id, p_actor: user.id })
    if (error) return json({ error: 'No se pudieron eliminar los datos' }, 400)
    return json({ ok: true })
  }

  return json({ error: 'Acción no reconocida' }, 400)
})
