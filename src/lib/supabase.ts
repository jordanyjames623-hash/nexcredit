import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!url || !anonKey) {
  // Falla ruidosamente en desarrollo si falta configurar el .env — mejor que un error críptico después.
  throw new Error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY. Copia .env.example a .env y complétalo.')
}

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: 'capitalia-auth'
  }
})

// Para clientes aislados de reautenticación (sin tocar la sesión principal).
export const supabaseUrl = url
export const supabaseAnonKey = anonKey

/**
 * Llama a las Edge Functions críticas (collaborators-admin, critical-actions).
 * Estas exigen reautenticación con contraseña; nunca se llaman sin conexión.
 */
export async function callEdgeFunction<T = unknown>(
  fn: 'collaborators-admin' | 'critical-actions' | 'backup-manager' | 'platform-admin',
  body: Record<string, unknown>
): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(fn, { body })
  if (error) {
    // Las Edge Functions devuelven el motivo en el cuerpo ({ error: '...' }),
    // pero supabase-js solo pone un mensaje genérico en error.message y el
    // estado en error.context (Response). Sin esto, un 401 se veía como
    // 'Edge Function returned a non-2xx status code' en vez de, por ejemplo,
    // 'Contraseña incorrecta'.
    const ctx: any = (error as any).context
    if (ctx && typeof ctx.json === 'function') {
      let msg: string | null = null
      try {
        const body = await ctx.json()
        if (body && typeof body.error === 'string') msg = body.error
        else if (body && typeof body.message === 'string') msg = body.message
      } catch {
        msg = null
      }
      if (msg) throw new Error(msg)
      if (ctx.status === 401) throw new Error('Contraseña incorrecta')
    }
    throw error
  }
  if (data && typeof data === 'object' && 'error' in (data as any) && (data as any).error) {
    throw new Error((data as any).error as string)
  }
  return data as T
}
