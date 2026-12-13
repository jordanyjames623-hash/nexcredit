// Validación de archivos antes de subir a Storage: la extensión del nombre y
// el MIME que reporta el navegador deben estar en la lista blanca. Un archivo
// .html o .svg con scripts no debe llegar al bucket.
export function getFileExtension(name: string): string {
  const parts = name.split('.')
  return parts.length > 1 ? (parts.pop() ?? '').toLowerCase() : ''
}

// La extensión y el MIME deben corresponderse: un .png con type application/pdf
// (o al revés) no pasa aunque ambos estén en sus listas.
const EXT_MIME: Record<string, string[]> = {
  png: ['image/png'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  webp: ['image/webp'],
  pdf: ['application/pdf']
}
export function isAllowedUpload(file: File, allowedExtensions: string[], allowedTypes: string[]): boolean {
  const ext = getFileExtension(file.name)
  if (!allowedExtensions.includes(ext) || !allowedTypes.includes(file.type)) return false
  const expected = EXT_MIME[ext]
  return !expected || expected.includes(file.type)
}

const MAGIC: Record<string, number[][]> = {
  png: [[0x89, 0x50, 0x4e, 0x47]],
  jpg: [[0xff, 0xd8, 0xff]],
  jpeg: [[0xff, 0xd8, 0xff]],
  webp: [[0x52, 0x49, 0x46, 0x46]],
  pdf: [[0x25, 0x50, 0x44, 0x46]]
}
export async function hasValidMagicBytes(file: File): Promise<boolean> {
  const ext = getFileExtension(file.name)
  const signatures = MAGIC[ext]
  if (!signatures) return false
  // jsdom y navegadores viejos no traen Blob.arrayBuffer: respaldo con FileReader.
  const slice = file.slice(0, 12)
  const buf = typeof slice.arrayBuffer === 'function'
    ? await slice.arrayBuffer()
    : await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as ArrayBuffer)
        reader.onerror = () => reject(reader.error)
        reader.readAsArrayBuffer(slice)
      })
  const head = new Uint8Array(buf)
  const matches = (sig: number[]) => sig.every((b, i) => head[i] === b)
  if (!signatures.some(matches)) return false
  if (ext === 'webp') return head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
  return true
}
export async function isAllowedUploadAsync(file: File, allowedExtensions: string[], allowedTypes: string[]): Promise<boolean> {
  return isAllowedUpload(file, allowedExtensions, allowedTypes) && (await hasValidMagicBytes(file))
}
