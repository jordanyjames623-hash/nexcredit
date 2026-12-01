import { jsPDF } from 'jspdf'
import { money } from '@/lib/format'

// PDF real del reporte, con las mismas filas que exportReport construye para
// CSV/Excel. jsPDF ya es dependencia del proyecto (lo usa src/lib/receiptDoc.ts).
// A4 vertical, paginado; el encabezado se repite en cada página.

const PAGE_W = 595.28 // A4 en pt
const PAGE_H = 841.89
const MX = 40
const RX = PAGE_W - MX

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function detailLine(r: Record<string, unknown>): string | null {
  const parts: string[] = []
  const pagos = num(r.pagos_registrados)
  if (pagos !== null) parts.push(`Pagos: ${pagos}`)
  const anulados = num(r.pagos_anulados)
  if (anulados !== null) parts.push(`Anulados: ${anulados}`)
  const clientes = num(r.clientes_creados)
  if (clientes !== null) parts.push(`Clientes: ${clientes}`)
  const prestamos = num(r.prestamos_creados)
  if (prestamos !== null) parts.push(`Préstamos: ${prestamos}`)
  const cobrado = num(r.monto_cobrado)
  if (cobrado !== null) parts.push(`Cobrado: RD$ ${money(cobrado)}`)
  return parts.length ? parts.join(' · ') : null
}

export function downloadReportPdf(
  filename: string,
  header: { businessName: string; title: string; period: string },
  rows: Record<string, unknown>[]
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  let y = 0
  let page = 0

  const drawHeader = () => {
    page += 1
    y = 48
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.text(header.businessName, MX, y)
    y += 20
    doc.setFontSize(12)
    doc.text(header.title, MX, y)
    y += 16
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.text(
      `${header.period} · Generado el ${new Date().toLocaleDateString('es-DO')}`,
      MX,
      y
    )
    y += 8
    doc.setDrawColor(210, 221, 238)
    doc.line(MX, y, RX, y)
    y += 22
    doc.setFontSize(10)
  }

  const needSpace = (h: number) => {
    if (y + h > PAGE_H - 48) {
      doc.addPage()
      drawHeader()
    }
  }

  drawHeader()
  let lastSection = ''
  for (const r of rows) {
    const section = String(r.seccion ?? '')
    if (section && section !== lastSection) {
      needSpace(34)
      lastSection = section
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.text(section, MX, y)
      y += 18
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10)
    }
    const concepto = String(r.concepto ?? '')
    const cantidad = num(r.cantidad)
    const monto = num(r.monto)
    const right = monto !== null ? `RD$ ${money(monto)}` : ''
    const left = cantidad !== null ? `${concepto} (x${cantidad})` : concepto
    const lines = doc.splitTextToSize(left, RX - MX - 140)
    needSpace(lines.length * 14 + 6)
    doc.text(lines, MX, y)
    if (right) doc.text(right, RX, y, { align: 'right' })
    y += lines.length * 14
    const detail = detailLine(r)
    if (detail) {
      needSpace(14)
      doc.setFontSize(9)
      doc.text(doc.splitTextToSize(detail, RX - MX), MX, y)
      y += 14
      doc.setFontSize(10)
    }
    y += 6
  }
  if (page > 1) {
    const total = doc.getNumberOfPages()
    for (let i = 1; i <= total; i++) {
      doc.setPage(i)
      doc.setFontSize(9)
      doc.text(`Página ${i} de ${total}`, RX, PAGE_H - 24, { align: 'right' })
    }
  }
  doc.save(filename)
}
