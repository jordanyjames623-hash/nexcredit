// Impresora térmica Bluetooth (BLE) desde el navegador: se guarda en
// Configuración → Impresora y al imprimir el recibo se reconecta sola; si el
// navegador ya no recuerda el emparejamiento (app cerrada, impresora apagada),
// el propio toque de Imprimir abre el selector de Chrome para elegirla una vez
// y el ticket sale en ESC/POS, sin diálogo de imprimir ni apps como RawBT.
//
// Solo funciona en Chrome de Android: Safari (iPhone) no tiene Web Bluetooth y las
// impresoras Bluetooth clásico (SPP) no aparecen en la búsqueda; esas siguen con
// RawBT y la vista de imprimir estilo ticket (receiptDoc).
import { money, shortDate, dateTime, PAYMENT_METHOD_LABEL } from '@/lib/format'
import type { ReceiptDocInput } from '@/lib/receiptDoc'

// Tipos mínimos de Web Bluetooth (no vienen en la librería DOM de TypeScript).
type BtCharacteristic = {
  uuid: string
  properties: { write?: boolean; writeWithoutResponse?: boolean }
  writeValueWithResponse: (data: Uint8Array) => Promise<void>
  writeValueWithoutResponse: (data: Uint8Array) => Promise<void>
}
type BtService = { getCharacteristics: () => Promise<BtCharacteristic[]> }
type BtServer = {
  connected: boolean
  connect: () => Promise<BtServer>
  getPrimaryServices: () => Promise<BtService[]>
}
type BtDevice = { id: string; name?: string; gatt?: BtServer; addEventListener: (type: string, listener: () => void) => void }
type BtApi = {
  requestDevice: (options: unknown) => Promise<BtDevice>
  getDevices?: () => Promise<BtDevice[]>
}

function bluetooth(): BtApi | null {
  const nav = navigator as Navigator & { bluetooth?: BtApi }
  return nav.bluetooth ?? null
}

export function webBluetoothAvailable(): boolean {
  return bluetooth() !== null
}

// Servicios GATT que usan las térmicas BLE conocidas (2connet y clones ESC/POS).
const PRINTER_SERVICES = [
  0x18f0, 0xfff0, 0xff00,
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455'
]

export type PrinterConfig = { id: string; name: string; width: 58 | 80 }
const CONFIG_KEY = 'capitalia-printer'

export function getPrinterConfig(): PrinterConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PrinterConfig
    if (!parsed.id) return null
    return { id: parsed.id, name: parsed.name || 'Impresora', width: parsed.width === 80 ? 80 : 58 }
  } catch {
    return null
  }
}

function savePrinterConfig(config: PrinterConfig) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
}

export function setPrinterWidth(width: 58 | 80) {
  const config = getPrinterConfig()
  if (config) savePrinterConfig({ ...config, width })
}

export function forgetPrinter() {
  localStorage.removeItem(CONFIG_KEY)
  cached = null
}

// Conexión viva de esta sesión: tras emparejar, imprimir no vuelve a pedir selector.
let cached: { device: BtDevice; characteristic: BtCharacteristic } | null = null

async function findWritableCharacteristic(server: BtServer): Promise<BtCharacteristic> {
  const services = await server.getPrimaryServices()
  let fallback: BtCharacteristic | null = null
  for (const service of services) {
    let characteristics: BtCharacteristic[] = []
    try { characteristics = await service.getCharacteristics() } catch { continue }
    for (const c of characteristics) {
      if (!c.properties.write && !c.properties.writeWithoutResponse) continue
      const uuid = c.uuid.toLowerCase()
      if (uuid.includes('2af1') || uuid.includes('fff2') || uuid.includes('ff02') ||
          uuid.startsWith('6e400002') || uuid.startsWith('49535343-8841')) return c
      fallback ??= c
    }
  }
  if (fallback) return fallback
  throw new Error('La impresora no acepta impresión por Bluetooth BLE.')
}

const listenedDevices = new WeakSet<object>()

async function connectDevice(device: BtDevice): Promise<BtCharacteristic> {
  if (!device.gatt) throw new Error('La impresora no tiene Bluetooth BLE.')
  if (!listenedDevices.has(device)) {
    listenedDevices.add(device)
    device.addEventListener('gattserverdisconnected', () => {
      if (cached?.device === device) cached = null
    })
  }
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect()
  const characteristic = await findWritableCharacteristic(server)
  cached = { device, characteristic }
  return characteristic
}

export function isPrinterConnected(): boolean {
  return !!cached?.device.gatt?.connected
}

// Conectar puede colgarse si la impresora está apagada; con límite para no
// perder el gesto del toque que permite abrir el selector de Chrome.
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('La impresora no respondió.')), ms))
  ])
}

// Empareja: Chrome muestra su selector (la primera vez no se puede saltar).
export async function pairPrinter(): Promise<PrinterConfig> {
  const bt = bluetooth()
  if (!bt) throw new Error('Este navegador no tiene Bluetooth web. Usa Chrome en Android.')
  const device = await bt.requestDevice({ acceptAllDevices: true, optionalServices: PRINTER_SERVICES })
  await connectDevice(device)
  const previous = getPrinterConfig()
  const config: PrinterConfig = {
    id: device.id,
    name: device.name || 'Impresora Bluetooth',
    width: previous?.width ?? 58
  }
  savePrinterConfig(config)
  return config
}

// Al imprimir: si la conexión sigue viva se usa; si no, se intenta reconectar
// sin selector cuando Chrome recuerda el permiso, y si tampoco, el mismo toque
// de Imprimir abre el selector para emparejar en el momento. El emparejamiento
// no sobrevive a cerrar la app ni a apagar la impresora, así que este es el
// camino normal, no un error.
async function ensureCharacteristic(): Promise<BtCharacteristic> {
  if (cached?.device.gatt?.connected) return cached.characteristic
  const bt = bluetooth()
  const config = getPrinterConfig()
  if (!bt || !config) throw new Error('No hay impresora emparejada.')
  const candidates: BtDevice[] = []
  if (cached) candidates.push(cached.device)
  if (bt.getDevices) {
    try {
      const devices = await bt.getDevices()
      const byId = devices.find((d) => d.id === config.id)
      const byName = devices.find((d) => d.name && d.name === config.name)
      if (byId && !candidates.includes(byId)) candidates.push(byId)
      if (byName && !candidates.includes(byName)) candidates.push(byName)
    } catch { /* sigue al selector */ }
  }
  for (const device of candidates) {
    try {
      // 2s: si tarda más, el gesto del toque expira y Chrome no abre el selector.
      return await withTimeout(connectDevice(device), 2000)
    } catch {
      if (cached?.device === device) cached = null
    }
  }
  await pairPrinter()
  if (!cached) throw new Error('No se pudo conectar con la impresora.')
  return cached.characteristic
}

async function writeChunks(characteristic: BtCharacteristic, bytes: Uint8Array) {
  const withResponse = !!characteristic.properties.write
  const chunkSize = withResponse ? 180 : 100
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.slice(i, i + chunkSize)
    if (withResponse) {
      await characteristic.writeValueWithResponse(chunk)
    } else {
      await characteristic.writeValueWithoutResponse(chunk)
      await new Promise((resolve) => setTimeout(resolve, 15))
    }
  }
}

async function sendBytes(bytes: Uint8Array) {
  try {
    await writeChunks(await ensureCharacteristic(), bytes)
  } catch (e) {
    // Si el usuario canceló el selector no se reintenta. Cualquier otro fallo
    // (conexión muerta tras apagar la impresora) reconecta y reintenta una vez.
    if ((e as Error)?.name === 'NotFoundError') throw e
    cached = null
    await writeChunks(await ensureCharacteristic(), bytes)
  }
}

// --- ESC/POS ---
const ESC = 0x1b
const GS = 0x1d

// CP858: acentos y ñ del español en la tabla de caracteres de la impresora.
const CP858: Record<string, number> = {
  'á': 0xa0, 'é': 0x82, 'í': 0xa1, 'ó': 0xa2, 'ú': 0xa3,
  'Á': 0xb5, 'É': 0x90, 'Í': 0xd6, 'Ó': 0xe0, 'Ú': 0xe9,
  'ñ': 0xa4, 'Ñ': 0xa5, 'ü': 0x81, 'Ü': 0x9a,
  '¡': 0xad, '¿': 0xa8, '°': 0xf8, '·': 0xfa
}

function encodeText(text: string): number[] {
  const bytes: number[] = []
  for (const ch of text) {
    const code = ch.charCodeAt(0)
if (code >= 32 && code < 127) bytes.push(code)
    else if (code < 32 || code === 127) bytes.push(0x20)
    else if (CP858[ch] !== undefined) bytes.push(CP858[ch])
    else if (ch === '—' || ch === '–') bytes.push(0x2d)
    else bytes.push(0x3f)
  }
  return bytes
}

function wrap(value: string, cols: number): string[] {
  const words = value.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    if (current && current.length + 1 + word.length > cols) { lines.push(current); current = word }
    else current = current ? `${current} ${word}` : word
    while (current.length > cols) { lines.push(current.slice(0, cols)); current = current.slice(cols) }
  }
  if (current) lines.push(current)
  return lines
}

class Ticket {
  private bytes: number[] = []
  readonly cols: number
  constructor(width: 58 | 80) {
    this.cols = width === 80 ? 48 : 32
    this.raw([ESC, 0x40]) // inicializar
    this.raw([ESC, 0x74, 19]) // tabla de caracteres CP858
  }
  raw(data: number[]) { this.bytes.push(...data); return this }
  text(value: string) { this.bytes.push(...encodeText(value)); return this }
  line(value = '') { return this.text(value).raw([0x0a]) }
  wrapped(value: string) {
    for (const part of wrap(value, this.cols)) this.line(part)
    return this
  }
  center(value: string, scale = 1) {
    const cols = Math.floor(this.cols / scale)
    for (const part of wrap(value, cols)) {
      const pad = Math.max(0, Math.floor((cols - part.length) / 2))
      this.line(' '.repeat(pad) + part)
    }
    return this
  }
  row(left: string, right: string) {
    const space = this.cols - left.length - right.length
    if (space < 1) {
      this.line(left)
      this.line(' '.repeat(Math.max(0, this.cols - right.length)) + right)
    } else {
      this.line(left + ' '.repeat(space) + right)
    }
    return this
  }
  separator() { return this.line('-'.repeat(this.cols)) }
  bold(on: boolean) { return this.raw([ESC, 0x45, on ? 1 : 0]) }
  size(n: number) { return this.raw([GS, 0x21, n]) } // 0x00 normal, 0x01 alto doble, 0x11 doble
  feed(lines: number) { return this.raw([ESC, 0x64, lines]) }
  cut() { return this.raw([GS, 0x56, 66, 3]) }
  build() { return new Uint8Array(this.bytes) }
}

const TYPE_LABEL: Record<string, string> = {
  regular: 'Cuota regular', principal: 'Abono a capital', interest: 'Interés', late_fee: 'Mora', custom: 'Personalizado'
}

export function buildReceiptTicket(input: ReceiptDocInput, width: 58 | 80): Uint8Array {
  const { payment: p } = input
  const { date, time } = dateTime(p.paid_at)
  const voided = p.status === 'voided'
  const t = new Ticket(width)
  t.bold(true).size(0x11).center(input.businessName, 2).size(0x00).bold(false)
  if (input.ownerName) t.center(input.ownerName)
  const contact = [input.phone ? `Tel: ${input.phone}` : '', input.whatsapp ? `WhatsApp: ${input.whatsapp}` : ''].filter(Boolean).join(' · ')
  if (contact) t.center(contact)
  if (input.address) t.center(input.address)
  if (input.rnc) t.center(`RNC: ${input.rnc}`)
  t.separator()
  t.bold(true).center('COMPROBANTE DE PAGO').bold(false)
  if (voided) t.bold(true).center('*** ANULADO ***').center('Este pago no es válido').bold(false)
  t.bold(true).line(`Recibo #${p.receipt_number}`).bold(false)
  t.line(`Fecha: ${date}${time ? ` ${time}` : ''}`)
  t.wrapped(`Cliente: ${input.clientName}`)
  t.line(`Préstamo: PR-${String(input.loanNumber).padStart(4, '0')}`)
  t.line(`Tipo: ${TYPE_LABEL[p.payment_type] ?? p.payment_type}`)
  if (p.installment_number != null && p.installment_total != null) {
    t.line(`Cuota: ${p.installment_number} de ${p.installment_total}`)
  }
  if (p.payment_method) t.line(`Método: ${PAYMENT_METHOD_LABEL[p.payment_method] ?? p.payment_method}`)
  t.separator()
  t.row('Capital', `RD$ ${money(p.principal_amount)}`)
  t.row('Interés', `RD$ ${money(p.interest_amount)}`)
  t.row('Mora', `RD$ ${money(p.late_fee_amount)}`)
  t.separator()
  t.bold(true).size(0x01).row(voided ? 'TOTAL (ANULADO)' : 'TOTAL', `RD$ ${money(p.total_amount)}`).size(0x00).bold(false)
  t.separator()
  if (p.pending_principal_after !== null && p.pending_principal_after !== undefined) {
    t.wrapped(`Capital pendiente: RD$ ${money(p.pending_principal_after)}`)
  }
  if (p.next_due_date) t.wrapped(`Próxima cuota: ${shortDate(p.next_due_date)} · RD$ ${money(p.next_installment_amount)}`)
  if (p.pending_total_after !== null && p.pending_total_after !== undefined) {
    t.bold(true).row('Total a cobrar pendiente', `RD$ ${money(p.pending_total_after)}`).bold(false)
  }
  if (input.footer) {
    t.line()
    t.center(input.footer)
  }
  t.feed(3)
  return t.build()
}

export async function printTestTicket(): Promise<void> {
  const config = getPrinterConfig()
  if (!config) throw new Error('No hay impresora emparejada.')
  const t = new Ticket(config.width)
  t.bold(true).size(0x11).center('NEXCREDIT', 2).size(0x00)
  t.center('Prueba de impresora').bold(false)
  t.separator()
  t.wrapped(`Impresora: ${config.name}`)
  t.line(`Papel: ${config.width} mm`)
  t.line('Acentos: á é í ó ú ñ ¡¿')
  t.separator()
  t.row('Total de prueba', 'RD$ 1,000.00')
  t.feed(3)
  await sendBytes(t.build())
}

export type ThermalPrintResult = 'printed' | 'not-configured' | 'failed' | 'cancelled'

// Imprime directo si hay impresora guardada, reconectando o emparejando en el
// momento si hace falta; si no hay, el llamador usa la vista de imprimir de
// siempre. 'cancelled' = el usuario cerró el selector de Chrome sin elegir.
export async function tryPrintReceiptThermal(input: ReceiptDocInput): Promise<ThermalPrintResult> {
  const config = getPrinterConfig()
  if (!config || !webBluetoothAvailable()) return 'not-configured'
  try {
    await sendBytes(buildReceiptTicket(input, config.width))
    return 'printed'
  } catch (e) {
    return (e as Error)?.name === 'NotFoundError' ? 'cancelled' : 'failed'
  }
}
