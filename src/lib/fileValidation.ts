// Validación de archivos antes de subir a Storage: la extensión del nombre y
// el MIME que reporta el navegador deben estar en la lista blanca. Un archivo
// .html o .svg con scripts no debe llegar al bucket.
export function getFileExtension(name: string): string {
  const parts = name.split('.')
  return parts.length > 1 ? (parts.pop() ?? '').toLowerCase() : ''
}

export function isAllowedUpload(file: File, allowedExtensions: string[], allowedTypes: string[]): boolean {
  return allowedExtensions.includes(getFileExtension(file.name)) && allowedTypes.includes(file.type)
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
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const matches = (sig: number[]) => sig.every((b, i) => head[i] === b)
  if (!signatures.some(matches)) return false
  if (ext === 'webp') return head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
  return true
}
export async function isAllowedUploadAsync(file: File, allowedExtensions: string[], allowedTypes: string[]): Promise<boolean> {
  return isAllowedUpload(file, allowedExtensions, allowedTypes) && (await hasValidMagicBytes(file))
}
