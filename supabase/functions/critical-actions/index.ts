import { createClient } from 'npm:@supabase/supabase-js@2'

const ALLOWED_ORIGINS = ['https://capitalia-beta.vercel.app', 'http://localhost:5173']

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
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

  // Verificar la contraseña intentando iniciar sesión con ella (no crea una sesión nueva en el cliente)
  const verifier = createClient(SUPABASE_URL, ANON_KEY)
  const { error: signInErr } = await verifier.auth.signInWithPassword({ email: user.email, password })
  if (signInErr) return json({ error: 'Contraseña incorrecta' }, 401)
  await verifier.auth.signOut()

  if (action === 'verify_password') {
    return json({ ok: true })
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY)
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
