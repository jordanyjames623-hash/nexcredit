import { useState } from 'react'
import {
  webBluetoothAvailable, getPrinterConfig, pairPrinter, forgetPrinter,
  setPrinterWidth, printTestTicket, isPrinterConnected, type PrinterConfig
} from '@/lib/thermalPrinter'

// Emparejar la impresora térmica Bluetooth de este teléfono. La configuración se
// guarda en el navegador (localStorage), no en la cuenta: cada teléfono empareja
// la suya. Solo Chrome en Android; ver thermalPrinter.ts.
export function PrinterSettingsPanel() {
  const [config, setConfig] = useState<PrinterConfig | null>(() => getPrinterConfig())
  const [connected, setConnected] = useState(() => isPrinterConnected())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!webBluetoothAvailable()) {
    return (
      <div className="space-y-2 text-sm text-content-muted">
        <p>Este navegador no puede emparejar impresoras Bluetooth. La opción funciona en <strong>Chrome de Android</strong>.</p>
        <p>En iPhone no es posible (Apple no lo permite): imprime desde un Android o comparte el recibo en PDF.</p>
      </div>
    )
  }

  async function run(action: () => Promise<string>) {
    setBusy(true); setMessage(null); setError(null)
    try {
      setMessage(await action())
    } catch (e) {
      const name = (e as Error)?.name
      if (name === 'NotFoundError') {
        setError('No elegiste ninguna impresora. Si la tuya no aparece en la lista, es Bluetooth clásico y esta opción no la puede emparejar; en ese caso usa RawBT.')
      } else {
        setError(e instanceof Error ? e.message : 'Algo salió mal.')
      }
    } finally {
      setBusy(false)
      setConnected(isPrinterConnected())
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-content-muted">
        Guarda tu impresora térmica Bluetooth aquí y el botón <strong>Imprimir recibo</strong> mandará
        el ticket directo. Si saliste de la app o apagaste la impresora, al imprimir se reconecta sola;
        si Chrome muestra la lista de dispositivos, elígela una vez y el recibo sale igual.
        Solo funciona en Chrome de Android.
      </p>
      <p className="text-sm text-content">
        {config
          ? connected
            ? <>Impresora conectada: <strong>{config.name}</strong></>
            : <>Impresora guardada: <strong>{config.name}</strong> (se conecta al imprimir)</>
          : 'Ninguna impresora guardada en este teléfono.'}
      </p>
      <div>
        <p className="field-label">Ancho del papel</p>
        <div className="flex gap-2">
          {([58, 80] as const).map((w) => (
            <button key={w} disabled={busy || !config}
              onClick={() => { setPrinterWidth(w); setConfig(getPrinterConfig()) }}
              className={`flex-1 rounded px-3 py-2 text-sm font-medium ${(config?.width ?? 58) === w ? 'bg-primary-fill text-white' : 'border border-line text-content-muted'} disabled:opacity-50`}>
              {w} mm
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={busy} className="btn-solid"
          onClick={() => run(async () => {
            const c = await pairPrinter()
            setConfig(c)
            return `Impresora emparejada: ${c.name}. Ahora toca "Imprimir prueba".`
          })}>
          {busy ? 'Espera…' : config ? 'Cambiar impresora' : 'Buscar impresora'}
        </button>
        <button disabled={busy || !config} className="btn-secondary"
          onClick={() => run(async () => {
            await printTestTicket()
            return 'Prueba enviada. Revisa el ticket y que los acentos salgan bien.'
          })}>
          Imprimir prueba
        </button>
        {config && (
          <button disabled={busy} className="text-sm text-danger"
            onClick={() => { forgetPrinter(); setConfig(null); setConnected(false); setMessage('Impresora olvidada en este teléfono.'); setError(null) }}>
            Olvidar
          </button>
        )}
      </div>
      {message && <p className="text-sm text-success-text">{message}</p>}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  )
}
