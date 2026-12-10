import { createClient } from 'npm:@supabase/supabase-js@2'

// API pública de SOLO LECTURA de CAPITALIA (planes Pro y Business).
// Autenticación: llave de API en el header x-api-key: cap_... (o Authorization: Bearer cap_...).
// Cada consulta se filtra SIEMPRE por el negocio dueño de la llave.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-api-key, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS'
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } })
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

const RESOURCES: Record<string, { table: string; columns: string; order: string; softDelete: boolean }> = {
  clients: {
    table: 'clients', order: 'created_at', softDelete: true,
    columns: 'id, full_name, phone, whatsapp, document_id, address, sector, status, registered_at, created_at'
  },
  loans: {
    table: 'loans', order: 'loan_number', softDelete: true,
    columns: 'id, loan_number, client_id, loan_type, principal, current_principal, interest_rate, rate_basis, frequency, term_installments, start_date, first_payment_date, status, created_at'
  },
  payments: {
    table: 'payments', order: 'paid_at', softDelete: false,
    columns: 'id, receipt_number, loan_id, client_id, payment_type, principal_amount, interest_amount, late_fee_amount, total_amount, paid_at, status'
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'GET') return json({ error: 'Solo se permite GET (API de solo lectura)' }, 405)

  const auth = req.headers.get('authorization') ?? ''
  const key = (req.headers.get('x-api-key') ?? (auth.toLowerCase().startsWith('bearer ') ? auth.slice(7) : '')).trim()

  if (!key.startsWith('cap_')) return json({ error: 'Falta la llave de API (header x-api-key)' }, 401)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const keyHash = await sha256Hex(key)
  const { data: businessId, error: keyError } = await admin.rpc('resolve_api_key', { p_key_hash: keyHash })

  if (keyError || !businessId) {
    return json({ error: 'Llave inválida, revocada, o el negocio ya no tiene un plan con acceso a la API' }, 401)
  }

  // Límite de velocidad: 60 peticiones por minuto por llave. Si el limitador
  // falla, se permite la consulta (fail-open).
  const { data: allowed } = await admin.rpc('check_api_rate_limit', {
    p_key: 'public-api:' + keyHash, p_limit: 60, p_window_seconds: 60
  })
  if (allowed === false) {
    return new Response(JSON.stringify({ error: 'Límite de velocidad: demasiadas peticiones' }), {
      status: 429, headers: { 'Content-Type': 'application/json', ...CORS, 'Retry-After': '60' }
    })
  }

  const url = new URL(req.url)
  const resource = url.pathname.split('/').filter(Boolean).pop() ?? ''
  const cfg = RESOURCES[resource]
  if (!cfg) return json({ error: 'Recurso no encontrado', recursos: Object.keys(RESOURCES) }, 404)

  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 100) || 100, 1), 500)
  const offset = Math.max(Number(url.searchParams.get('offset') ?? 0) || 0, 0)

  let query = admin.from(cfg.table).select(cfg.columns, { count: 'exact' }).eq('business_id', businessId)
  if (cfg.softDelete) query = query.is('deleted_at', null)
  const { data, count, error } = await query.order(cfg.order, { ascending: false }).range(offset, offset + limit - 1)
  if (error) return json({ error: 'No se pudo consultar' }, 500)

  return json({ data, count, limit, offset })
})
