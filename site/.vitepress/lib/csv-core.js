// Общий браузерно-совместимый парсер CSV. Используется Node и Web Worker.
// Разбор CSV по RFC 4180: поле в кавычках может содержать разделитель, перевод строки и "" (кавычку).
function parseRows(text, delimiter) {
  const D = delimiter.charCodeAt(0)
  const n = text.length
  const rows = []
  let row = []
  let i = 0
  const scanToEnd = (k) => {
    while (k < n) {
      const c = text.charCodeAt(k)
      if (c === D || c === 10 || c === 13) break
      k++
    }
    return k
  }
  while (i < n) {
    let value
    if (text.charCodeAt(i) === 34) {
      const parts = []
      let start = i + 1
      let j = start
      for (;;) {
        const q = text.indexOf('"', j)
        if (q === -1) {
          parts.push(text.slice(start))
          i = n
          break
        }
        if (text.charCodeAt(q + 1) === 34) {
          parts.push(text.slice(start, q + 1))
          j = q + 2
          start = j
          continue
        }
        parts.push(text.slice(start, q))
        i = q + 1
        break
      }
      value = parts.join('')
      const k = scanToEnd(i) // символы после закрывающей кавычки не теряем
      if (k > i) value += text.slice(i, k)
      i = k
    } else {
      const k = scanToEnd(i)
      value = text.slice(i, k)
      i = k
    }
    row.push(value)
    if (text.charCodeAt(i) === D) {
      i++
      if (i >= n) row.push('')
      continue
    }
    if (text.charCodeAt(i) === 13) i++
    if (text.charCodeAt(i) === 10) i++
    rows.push(row)
    row = []
  }
  if (row.length) rows.push(row)
  return rows.filter((r) => r.some((v) => v !== ''))
}


export function parseCsvText(raw, encoding = 'UTF-8') {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = [';', ',', '\t'].map(d => [d, firstLine.split(d).length]).sort((a,b)=>b[1]-a[1])[0][0]
  const table = parseRows(text, delimiter)
  const header = (table[0] ?? []).map(h=>h.trim())
  const rows = table.slice(1).map(line => Object.fromEntries(header.map((h,i)=>[h,line[i]??''])))
  return {header,rows,encoding,delimiter}
}
export function decodeCsvBytes(bytes) {
  let text
  try { text = new TextDecoder('utf-8',{fatal:true}).decode(bytes) }
  catch { throw new Error('Неверная кодировка CSV: поддерживается только UTF-8') }
  return parseCsvText(text, 'UTF-8')
}
export function toNumber(v) {
  if (v == null) return NaN
  const s = String(v).replace(/[\s ]/g, '').replace(',', '.')
  return s === '' ? NaN : Number(s)
}

// Дата в миллисекундах UTC (без часовых поясов) или NaN.
export function toDate(v) {
  if (!v) return NaN
  const s = String(v).trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3])
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/)
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1])
  return NaN
}

export const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
