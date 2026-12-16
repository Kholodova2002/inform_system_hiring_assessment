// Reporting date for a fresh PowerPoint export. This is the end of the selected
// period, capped by the latest date of available actual data. No current year
// or month is baked into the presentation.
export function hiringPresentationDate({ year, month = 'all', dataDate }) {
  const y = Number(year)
  const m = month === 'all' ? 12 : Number(month)
  const latest = Number(dataDate)
  if (!Number.isInteger(y) || y < 1900 || y > 9999 ||
      !Number.isInteger(m) || m < 1 || m > 12 || !Number.isFinite(latest)) return ''
  const end = Date.UTC(y, m, 0)
  const cutoff = Math.min(end, latest)
  const date = new Date(cutoff)
  if (!Number.isFinite(date.getTime())) return ''
  return String(date.getUTCDate()).padStart(2, '0') + '.' +
    String(date.getUTCMonth() + 1).padStart(2, '0') + '.' + date.getUTCFullYear()
}
