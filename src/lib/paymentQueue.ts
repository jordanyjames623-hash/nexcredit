import { supabase } from './supabase'
import { queryClient } from './queryClient'

// Cola de pagos sin conexión. Decisión explícita (reemplaza la anterior "bloquear, nunca encolar"):
// un pago hecho sin señal se guarda en este dispositivo y se envía solo al recuperar conexión.
// La seguridad contra duplicados NO la da este módulo — la da que register_payment() ya resuelve
// p_idempotency_key antes de tocar nada: si el mismo pago se reintenta (red cortada a mitad de la
// respuesta, la app se cierra antes de confirmar, etc.) el servidor devuelve el pago ya existente
// marcado "duplicate": true en vez de volver a aplicarlo. Por eso cada pago guarda SU PROPIA llave,
// generada una sola vez al encolarse, y la cola siempre reintenta con esa misma llave.

export type QueuedPayment = {
  id: string
  idempotency_key: string
  loan_id: string
  loan_number: number
  client_name: string
  payment_type: string
  amount: number | null
  principal: number
  interest: number
  late_fee: number
  payment_method: string
  notes: string | null
  user_id?: string;
  business_id?: string;
  queued_at: string
  status: 'pending' | 'syncing' | 'failed'
  error_message?: string
}

const KEY = 'capitalia_payment_queue'
const EVENT = 'capitalia-payment-queue-changed'
// Identidad de la sesión activa; la pone AuthContext cuando cambia la sesión.
// La cola nunca muestra ni sincroniza pagos de otro usuario o negocio.
let currentIdentity: { userId: string | null; businessId: string | null } = { userId: null, businessId: null }
export function setPaymentQueueIdentity(userId: string | null, businessId: string | null) {
  currentIdentity = { userId, businessId }
  window.dispatchEvent(new Event(EVENT))
}

// Cifrado de la cola (AES-GCM 256 con Web Crypto). En localStorage solo se guarda un blob
// versionado { v: 1, iv: "<base64>", data: "<base64>" }, con un IV aleatorio de 12 bytes en cada
// escritura; el contenido en claro nunca se escribe en localStorage. La llave (no extraíble, con
// usos encrypt/decrypt) vive en IndexedDB (base 'capitalia-crypto', store 'keys', nombre
// 'payment-queue') y se guarda en memoria (cachedKey) para no reabrir IndexedDB en cada operación.

const CRYPTO_DB_NAME = 'capitalia-crypto'
const CRYPTO_STORE_NAME = 'keys'
const CRYPTO_KEY_NAME = 'payment-queue'

let cachedKey: CryptoKey | null = null

type EncryptedQueueBlob = { v: 1; iv: string; data: string }

function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function openCryptoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(CRYPTO_DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(CRYPTO_STORE_NAME)) {
        request.result.createObjectStore(CRYPTO_STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir IndexedDB.'))
  })
}

// Devuelve la llave del dispositivo, generándola una sola vez si no existe. Si IndexedDB no está
// disponible (o la llave no se puede guardar), rechaza: en ese caso la cola NO se guarda en claro
// como alternativa.
async function getQueueKey(): Promise<CryptoKey> {
  if (cachedKey) return cachedKey
  const db = await openCryptoDb()
  try {
    const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
      const request = db.transaction(CRYPTO_STORE_NAME, 'readonly').objectStore(CRYPTO_STORE_NAME).get(CRYPTO_KEY_NAME)
      request.onsuccess = () => resolve(request.result as CryptoKey | undefined)
      request.onerror = () => reject(request.error ?? new Error('No se pudo leer la llave de cifrado.'))
    })
    if (existing) {
      cachedKey = existing
      return existing
    }
    const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CRYPTO_STORE_NAME, 'readwrite')
      tx.objectStore(CRYPTO_STORE_NAME).put(generated, CRYPTO_KEY_NAME)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('No se pudo guardar la llave de cifrado.'))
      tx.onabort = () => reject(tx.error ?? new Error('No se pudo guardar la llave de cifrado.'))
    })
    cachedKey = generated
    return generated
  } finally {
    db.close()
  }
}

async function encryptQueue(items: QueuedPayment[]): Promise<string> {
  const key = await getQueueKey()
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(JSON.stringify(items)),
  )
  const blob: EncryptedQueueBlob = { v: 1, iv: bufferToBase64(iv), data: bufferToBase64(ciphertext) }
  return JSON.stringify(blob)
}

async function decryptQueue(blob: EncryptedQueueBlob): Promise<QueuedPayment[]> {
  const key = await getQueueKey()
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(blob.iv) },
    key,
    base64ToBytes(blob.data),
  )
  return JSON.parse(new TextDecoder().decode(plaintext)) as QueuedPayment[]
}

async function read(): Promise<QueuedPayment[]> {
  const raw = localStorage.getItem(KEY)
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  // Migración del formato viejo (array JSON en claro): se acepta una vez y se reescribe cifrado
  // de inmediato. La reescritura es best-effort: si falla (por ejemplo, IndexedDB no disponible),
  // la lectura igual devuelve los pagos.
  if (Array.isArray(parsed)) {
    const items = parsed as QueuedPayment[]
    try {
      await write(items)
    } catch {
      // Se ignora: los pagos ya se devuelven esta vez aunque no se hayan podido cifrar.
    }
    return items
  }
  if (
    parsed !== null &&
    typeof parsed === 'object' &&
    (parsed as EncryptedQueueBlob).v === 1 &&
    typeof (parsed as EncryptedQueueBlob).iv === 'string' &&
    typeof (parsed as EncryptedQueueBlob).data === 'string'
  ) {
    try {
      return await decryptQueue(parsed as EncryptedQueueBlob)
    } catch (e) {
      // Si el descifrado falla (por ejemplo, se borró IndexedDB y se perdió la llave con la que se
      // cifró la cola), el blob guardado NUNCA se borra ni se sobrescribe aquí: los pagos que
      // contiene ya no se pueden recuperar con la llave actual, pero tampoco se descartan en
      // silencio — el blob se conserva intacto en localStorage y solo se devuelve una lista
      // vacía para que la app siga funcionando.
      console.error('No se pudo descifrar la cola de pagos sin conexión.', e)
      return []
    }
  }
  return []
}

async function write(items: QueuedPayment[]): Promise<void> {
  // Si la llave no se puede crear o guardar, encryptQueue rechaza y la cola NO se escribe en
  // claro como alternativa.
  localStorage.setItem(KEY, await encryptQueue(items))
  window.dispatchEvent(new Event(EVENT))
}

export async function listQueue(): Promise<QueuedPayment[]> {
  const { userId, businessId } = currentIdentity
  if (!userId || !businessId) return []
  return (await read())
    .filter((p) => p.user_id === userId && p.business_id === businessId)
    .sort((a, b) => a.queued_at.localeCompare(b.queued_at))
}

export function subscribeQueue(callback: () => void): () => void {
  window.addEventListener(EVENT, callback)
  window.addEventListener('storage', callback) // por si hay otra pestaña abierta
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener('storage', callback) }
}

// Candado en memoria: leer-modificar-escribir la cola es atómico por operación,
// para que sincronizar no pise un pago recién encolado (ni al revés).
let writeChain: Promise<unknown> = Promise.resolve()
function withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(fn, fn)
  writeChain = run.catch(() => {})
  return run
}

export async function enqueuePayment(item: Omit<QueuedPayment, 'id' | 'status' | 'queued_at'>): Promise<string> {
  return withQueueLock(async () => {
    const id = crypto.randomUUID()
    const items = await read()
    items.push({ ...item, id, status: 'pending', queued_at: new Date().toISOString(), user_id: currentIdentity.userId ?? undefined, business_id: currentIdentity.businessId ?? undefined })
    await write(items)
    return id
  })
}

export async function removeFromQueue(id: string): Promise<void> {
  await withQueueLock(async () => {
    await write((await read()).filter((i) => i.id !== id))
  })
}

async function patchQueue(id: string, patch: Partial<QueuedPayment>): Promise<void> {
  await withQueueLock(async () => {
    await write((await read()).map((i) => (i.id === id ? { ...i, ...patch } : i)))
  })
}

// Un fallo de red (sin respuesta del servidor) se reintenta solo; un error que el servidor sí alcanzó
// a responder (una regla de negocio que ya no se cumple, p. ej. el préstamo se liquidó desde otro
// dispositivo mientras este estaba sin señal) se marca para que alguien lo revise — nunca se descarta
// en silencio.
function isNetworkError(error: unknown): boolean {
  // Un error que de verdad llegó a Postgres SIEMPRE trae un código (hasta un "raise exception" simple
  // recibe el código por defecto P0001). Si no hay código, la petición nunca llegó a responder — da igual
  // cómo lo describa el navegador: Chrome dice "Failed to fetch", Firefox "NetworkError…", Safari solo
  // "Load failed" (sin la palabra "network" ni "fetch"), así que no conviene depender del texto.
  const code = (error as any)?.code
  // PGRST301/302 = sesión/JWT expirado al reconectar: transitorio, se reintenta
  // con la sesión renovada en vez de marcarse como fallo definitivo.
  return !code || code === 'PGRST301' || code === 'PGRST302'
}

let syncing = false
export async function syncPaymentQueue(): Promise<void> {
  if (syncing || !navigator.onLine) return
  syncing = true
  try {
    const pending = (await listQueue()).filter((i) => i.status !== 'syncing')
    let anySynced = false
    for (const item of pending) {
      await patchQueue(item.id, { status: 'syncing' })
      try {
        const { data, error } = await supabase.rpc('register_payment', {
          p_loan_id: item.loan_id,
          p_payment_type: item.payment_type,
          p_amount: item.amount,
          p_principal: item.principal,
          p_interest: item.interest,
          p_late_fee: item.late_fee,
          p_idempotency_key: item.idempotency_key,
          p_notes: item.notes,
          p_payment_method: item.payment_method,
          p_device_info: 'offline-queue',
          p_paid_at: item.queued_at
        })
        if (error) throw error
        void data
        await removeFromQueue(item.id)
        anySynced = true
      } catch (err) {
        if (isNetworkError(err)) {
          await patchQueue(item.id, { status: 'pending' })   // sigue sin señal de verdad; se reintenta después
          break   // no tiene caso seguir probando los demás si la red está caída
        }
        await patchQueue(item.id, { status: 'failed', error_message: (err as any)?.message ?? 'No se pudo sincronizar.' })
      }
    }
    if (anySynced) {
      // Refresco total: las pantallas actuales usan llaves nuevo_* y las viejas
      // ya no cubren tablero, insignias ni listas.
      void queryClient.invalidateQueries()
    }
  } finally {
    syncing = false
  }
}

export async function retryQueueItem(id: string): Promise<void> {
  await patchQueue(id, { status: 'pending', error_message: undefined })
  await syncPaymentQueue()
}
