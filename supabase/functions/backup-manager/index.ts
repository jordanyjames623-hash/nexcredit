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

Deno.serve(async (req) => {
  const headers = corsHeaders(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response('ok', { headers })

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })

  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  let body: any
  try { body = await req.json() } catch { return json({ error: 'JSON inválido' }, 400) }
  const { action } = body

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
  const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const authHeader = req.headers.get('Authorization') ?? ''

  // Cliente "como el usuario que llama" — todas las RPC de negocio respetan RLS con esta identidad.
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: authErr } = await asCaller.auth.getUser()
  if (authErr || !user) return json({ error: 'No autorizado' }, 401)

  const admin = createClient(SUPABASE_URL, SERVICE_KEY)
  const { data: member, error: memberErr } = await admin
    .from('business_members')
    .select('business_id, role, is_active')
    .eq('user_id', user.id)
    .maybeSingle()
  if (memberErr || !member || !member.is_active || member.role !== 'owner') {
    return json({ error: 'Solo el propietario puede gestionar los backups' }, 403)
  }
  const businessId = member.business_id
  
  if (action === 'create_backup') {
    const backupType = body.backup_type ?? 'manual'

    const { data: jobId, error: startErr } = await asCaller.rpc('start_backup', { p_type: backupType })
    if (startErr) return json({ error: 'No se pudo iniciar el respaldo' }, 400)

    const { data: exportData, error: exportErr } = await asCaller.rpc('export_business_backup')
    if (exportErr) {
      await asCaller.rpc('fail_backup', { p_job_id: jobId, p_error: exportErr.message })
      return json({ error: 'No se pudo generar el respaldo' }, 400)
    }

    const rowCounts = {
      clients: (exportData.clients ?? []).length,
      loans: (exportData.loans ?? []).length,
      payments: (exportData.payments ?? []).length,
      expenses: (exportData.expenses ?? []).length
    }

    const fileBytes = new TextEncoder().encode(JSON.stringify(exportData))
    const storagePath = `${businessId}/${jobId}.json`
    const { error: uploadErr } = await admin.storage.from('backups').upload(storagePath, fileBytes, {
      contentType: 'application/json', upsert: false
    })
    if (uploadErr) {
      await asCaller.rpc('fail_backup', { p_job_id: jobId, p_error: uploadErr.message })
      return json({ error: 'No se pudo guardar el respaldo' }, 400)
    }

    const { error: completeErr } = await asCaller.rpc('complete_backup', {
      p_job_id: jobId, p_size_bytes: fileBytes.byteLength, p_storage_path: storagePath, p_row_counts: rowCounts
    })
    if (completeErr) return json({ error: 'No se pudo completar el respaldo' }, 400)

    // Verificación inmediata: releer el archivo recién subido y comparar sus conteos.
    const { data: reDownload, error: reDownloadErr } = await admin.storage.from('backups').download(storagePath)
    if (!reDownloadErr && reDownload) {
      try {
        const reparsed = JSON.parse(await reDownload.text())
        const reparsedCounts = {
          clients: (reparsed.clients ?? []).length,
          loans: (reparsed.loans ?? []).length,
          payments: (reparsed.payments ?? []).length,
          expenses: (reparsed.expenses ?? []).length
        }
        await asCaller.rpc('verify_backup', { p_job_id: jobId, p_reparsed_counts: reparsedCounts })
      } catch { /* si falla la re-verificación automática, el backup queda "completed" y se puede verificar luego a mano */ }
    }

    return json({ ok: true, job_id: jobId })
  }

  if (action === 'verify_backup') {
    const { job_id } = body
    const { data: job, error: jobErr } = await asCaller.from('backup_jobs').select('storage_path').eq('id', job_id).maybeSingle()
    if (jobErr || !job?.storage_path) return json({ error: 'Backup no encontrado' }, 404)
    const { data: file, error: downloadErr } = await admin.storage.from('backups').download(job.storage_path)
    if (downloadErr || !file) return json({ error: 'No se pudo leer el archivo del backup' }, 400)
    let reparsed: any
    try { reparsed = JSON.parse(await file.text()) } catch { return json({ error: 'El archivo del backup está corrupto' }, 400) }
    const reparsedCounts = {
      clients: (reparsed.clients ?? []).length,
      loans: (reparsed.loans ?? []).length,
      payments: (reparsed.payments ?? []).length,
      expenses: (reparsed.expenses ?? []).length
    }
    const { data: result, error: verifyErr } = await asCaller.rpc('verify_backup', { p_job_id: job_id, p_reparsed_counts: reparsedCounts })
    if (verifyErr) return json({ error: 'No se pudo verificar el respaldo' }, 400)
    return json({ ok: true, result })
  }

  if (action === 'download_backup') {
    const { job_id } = body
    const { data: job, error: jobErr } = await asCaller.from('backup_jobs').select('storage_path').eq('id', job_id).maybeSingle()
    if (jobErr || !job?.storage_path) return json({ error: 'Backup no encontrado' }, 404)
    const { data: signed, error: signErr } = await admin.storage.from('backups').createSignedUrl(job.storage_path, 300)
    if (signErr || !signed) return json({ error: 'No se pudo generar el enlace de descarga' }, 400)
    return json({ ok: true, url: signed.signedUrl })
  }

  return json({ error: 'Acción no reconocida' }, 400)
})
