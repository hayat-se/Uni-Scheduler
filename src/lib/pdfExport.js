// Exports a weekly timetable as an A4 landscape PDF in an institutional layout:
// institution and department heading, class details, the weekly grid (classes of
// different groups at the same time share a cell), a course table and
// signature lines. jsPDF is loaded on demand so it is not in the main bundle.
import { DAYS, SLOTS, dayLabel, layoutDay } from './timetable'
import { INSTITUTION_NAME, INSTITUTION_TAGLINE } from './institution'

const FILLS = [
  [219, 234, 254], [237, 233, 254], [220, 252, 231], [255, 237, 213],
  [252, 231, 243], [204, 251, 241], [254, 249, 195], [254, 226, 226],
]

// "01 Sep 2026" for a yyyy-mm-dd date
export const pdfDate = (iso) => (iso
  ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  : '')

// One row per course: code, name, teacher, group, rooms and weekly periods
export const courseTableRows = (slots, pick) => {
  const rows = new Map()
  for (const s of slots) {
    const p = pick(s)
    const row = rows.get(p.key) || { ...p, rooms: new Set(), hours: 0 }
    if (p.room) row.rooms.add(p.room)
    row.hours += s.end_slot - s.start_slot + 1
    rows.set(p.key, row)
  }
  return [...rows.values()].sort((a, b) => String(a.code).localeCompare(String(b.code)))
}

/**
 * @param {object} opts
 * @param {string} opts.title           e.g. "Class Timetable: BSE 4A"
 * @param {string[]} [opts.details]     shown under the title (department, semester, dates…)
 * @param {string} [opts.status]        e.g. "DRAFT" for a timetable that is not published
 * @param {object[]} opts.slots         { day, start_slot, end_slot, ... }
 * @param {(slot, opts: {compact: boolean}) => string[]} opts.cellLines
 *                                      text lines of a class; `compact` when classes share a cell
 * @param {(slot) => string} opts.colorKey  classes with the same key share a colour
 * @param {{columns: {header: string, weight?: number}[], rows: string[][]}} [opts.table]
 * @param {string[]} [opts.signatures]  labels of the signature lines
 * @param {string} opts.fileName
 */
export const exportTimetablePdf = async ({
  title, details = [], status, slots, cellLines, colorKey, table, signatures = [], fileName,
}) => {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = 10
  const contentW = pageW - margin * 2
  const fit = (text, width) => doc.splitTextToSize(String(text ?? ''), width)[0] || ''

  // ── Heading ──
  let y = 13
  if (INSTITUTION_NAME) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.text(INSTITUTION_NAME, pageW / 2, y, { align: 'center' })
    y += 5.5
    if (INSTITUTION_TAGLINE) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      doc.text(INSTITUTION_TAGLINE, pageW / 2, y, { align: 'center' })
      y += 5
    }
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(INSTITUTION_NAME ? 12.5 : 16)
  doc.text(title, pageW / 2, y + 1, { align: 'center' })
  y += 6.5
  const detailLine = details.filter(Boolean).join('    |    ')
  if (detailLine) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.text(fit(detailLine, contentW), pageW / 2, y, { align: 'center' })
    y += 4.5
  }
  if (status) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(185, 28, 28)
    doc.text(status, pageW - margin, 10, { align: 'right' })
    doc.setTextColor(0)
  }
  doc.setDrawColor(120)
  doc.line(margin, y, pageW - margin, y)

  // ── Weekly grid ──
  const top = y + 3
  const dayColW = 22
  const slotW = (contentW - dayColW) / SLOTS.length
  const headH = 11
  const rowH = 21
  const x = (n) => margin + dayColW + (n - 1) * slotW

  doc.setDrawColor(170)
  doc.setFillColor(243, 244, 246)
  doc.rect(margin, top, contentW, headH, 'FD')
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.text('Day / Time', margin + 2, top + 6.5)
  SLOTS.forEach(s => {
    doc.setFont('helvetica', 'bold')
    doc.text(`S${s.n}`, x(s.n) + slotW / 2, top + 4.5, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.text(s.label.replace('–', '-'), x(s.n) + slotW / 2, top + 8.8, { align: 'center' })
    doc.line(x(s.n), top, x(s.n), top + headH)
  })

  const colors = {}
  const colorFor = (key) => {
    if (!(key in colors)) colors[key] = FILLS[Object.keys(colors).length % FILLS.length]
    return colors[key]
  }

  DAYS.forEach((day, d) => {
    const rowY = top + headH + d * rowH
    doc.setFillColor(249, 250, 251)
    doc.rect(margin, rowY, dayColW, rowH, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.text(dayLabel(day), margin + 2, rowY + rowH / 2 + 1)
    SLOTS.forEach(({ n }) => doc.rect(x(n), rowY, slotW, rowH))

    const blocks = layoutDay(slots.filter(s => s.day === day))
    if (day === 'friday' && !blocks.some(b => b.start <= 6 && b.end >= 5)) {
      doc.setFillColor(240, 253, 244)
      doc.rect(x(5), rowY, slotW * 2, rowH, 'FD')
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(8)
      doc.setTextColor(21, 128, 61)
      doc.text('Jumma Break', x(5) + slotW, rowY + rowH / 2 + 1, { align: 'center' })
      doc.setTextColor(0)
    }

    for (const block of blocks) {
      const compact = block.items.length > 1
      const subH = rowH / block.items.length
      block.items.forEach((slot, i) => {
        const sx = x(slot.start_slot)
        const w = slotW * (slot.end_slot - slot.start_slot + 1)
        const sy = rowY + i * subH
        doc.setFillColor(...colorFor(colorKey(slot)))
        doc.rect(sx, sy, w, subH, 'FD')
        const lineH = compact ? 3.4 : 5
        const lines = cellLines(slot, { compact }).filter(Boolean)
          .slice(0, Math.max(1, Math.floor((subH - 1.5) / lineH)))
        const firstY = sy + subH / 2 - ((lines.length - 1) * lineH) / 2 + 1.2
        lines.forEach((line, k) => {
          doc.setFont('helvetica', k === 0 ? 'bold' : 'normal')
          doc.setFontSize(compact ? (k === 0 ? 7 : 6.2) : (k === 0 ? 9 : 7.5))
          doc.text(fit(line, w - 2), sx + w / 2, firstY + k * lineH, { align: 'center' })
        })
      })
    }
  })
  y = top + headH + DAYS.length * rowH + 7

  // ── Course table (on a new page when it does not fit) ──
  const signatureH = signatures.length ? 22 : 0
  const footerH = 10
  if (table?.rows?.length) {
    const rowHt = 5.2
    const needed = 7 + table.rows.length * rowHt
    if (y + needed > pageH - footerH - signatureH) {
      doc.addPage()
      y = 14
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.text(`${title}: courses`, margin, y)
      y += 5
    }
    const totalWeight = table.columns.reduce((n, c) => n + (c.weight || 1), 0)
    const widths = table.columns.map(c => contentW * (c.weight || 1) / totalWeight)
    const cellX = (i) => margin + widths.slice(0, i).reduce((a, b) => a + b, 0)

    doc.setFillColor(243, 244, 246)
    doc.rect(margin, y, contentW, 6.5, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    table.columns.forEach((c, i) => doc.text(fit(c.header, widths[i] - 3), cellX(i) + 1.5, y + 4.4))
    y += 6.5
    doc.setFont('helvetica', 'normal')
    table.rows.forEach((row, r) => {
      if (r % 2) {
        doc.setFillColor(250, 250, 251)
        doc.rect(margin, y, contentW, rowHt, 'F')
      }
      row.forEach((cell, i) => doc.text(fit(cell, widths[i] - 3), cellX(i) + 1.5, y + 3.7))
      y += rowHt
    })
    doc.setDrawColor(200)
    doc.line(margin, y, pageW - margin, y)
  }

  // ── Signatures, at the foot of the last page ──
  if (signatures.length) {
    const sy = pageH - footerH - 6
    const slotWidth = contentW / signatures.length
    doc.setDrawColor(60)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    signatures.forEach((label, i) => {
      const sx = margin + i * slotWidth + 8
      doc.line(sx, sy, sx + slotWidth - 24, sy)
      doc.text(label, sx, sy + 4.5)
    })
  }

  // ── Footer on every page ──
  const generated = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(110)
    doc.text(`Generated by UniScheduler on ${generated}`, margin, pageH - 5)
    doc.text(`Page ${p} of ${pages}`, pageW - margin, pageH - 5, { align: 'right' })
    doc.setTextColor(0)
  }

  doc.save(fileName.replace(/[^\w.-]+/g, '_'))
}
