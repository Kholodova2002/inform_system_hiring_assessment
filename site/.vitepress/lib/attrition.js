// Прогноз выбытия по фактически занятым штатным позициям.
// Все оценки строятся только на месяцах не позднее lastObservedYm.
// Подробность: специализация × уровень × должность × город с прозрачным откатом
// на более широкие группы при недостатке кадровых событий / человеко-месяцев.

const parts = (p) => [
  ['specialization_level_position_city', p.spec, p.level, p.title, p.city],
  ['specialization_level_position', p.spec, p.level, p.title],
  ['specialization_level_city', p.spec, p.level, p.city],
  ['specialization_level', p.spec, p.level],
  ['specialization_city', p.spec, p.city],
  ['specialization', p.spec],
  ['company']
]
const id = (p) => JSON.stringify(p)
const year = (ym) => Math.floor(ym / 100)
const month = (ym) => ym % 100
const toYm = (y, m) => y * 100 + m
const shiftYm = (ym, n) => {
  const index = year(ym) * 12 + month(ym) - 1 + n
  return toYm(Math.floor(index / 12), (index % 12) + 1)
}

// Согласованное округление целевых ожиданий: итог по всем профилям за месяц
// равен округлению общей ожидаемой численности, при этом каждое значение целое.
export function roundLargestRemainders(items) {
  if (!items.length) return []
  const base = items.map((x) => Math.floor(Math.max(0, x)))
  const target = Math.round(items.reduce((s, x) => s + Math.max(0, x), 0))
  const rest = target - base.reduce((s, x) => s + x, 0)
  const order = items.map((v, i) => [Math.max(0, v) - base[i], i])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (let j = 0; j < rest; j++) base[order[j][1]]++
  return base
}

function seasonalCoefficients(observations, cutoffYm, seasonsYears) {
  const lastFullYear = year(cutoffYm) - (month(cutoffYm) === 12 ? 0 : 1)
  const firstFullYear = lastFullYear - seasonsYears + 1
  const exits = Array(12).fill(0)
  const exposures = Array(12).fill(0)
  for (const row of observations) {
    const y = year(row.ym)
    if (row.ym > cutoffYm || y < firstFullYear || y > lastFullYear) continue
    const m = month(row.ym) - 1
    exits[m] += row.leaves || 0
    exposures[m] += row.exposure || 0
  }
  const totalExits = exits.reduce((s, x) => s + x, 0)
  const totalExposure = exposures.reduce((s, x) => s + x, 0)
  if (!totalExits || !totalExposure || exposures.some((e) => e <= 0)) return Array(12).fill(1)
  const avgRate = totalExits / totalExposure
  // Один средний месяц компании как псевдоэкспозиция с общей интенсивностью:
  // сглаживает сезонность и позволяет не делать произвольных отсечений коэффициента.
  const pseudoExposure = totalExposure / (12 * seasonsYears)
  const raw = exposures.map((e, i) => ((exits[i] + avgRate * pseudoExposure) / (e + pseudoExposure)) / avgRate)
  const norm = raw.reduce((s, x) => s + x, 0) / 12
  return raw.map((x) => x / norm)
}

export function forecastAttrition({
  observations, occupants, lastObservedYm, futureYms,
  windowMonths = 36, seasonYears = 3,
  minLeaves = 5, minExposure = 120
}) {
  if (!Number.isInteger(lastObservedYm) || !Array.isArray(futureYms) ||
      futureYms.some((ym) => !Number.isInteger(ym) || ym <= lastObservedYm)) {
    throw new Error('Некорректная отчётная дата или набор прогнозных месяцев')
  }
  const begin = shiftYm(lastObservedYm, -(windowMonths - 1))
  const history = new Map()
  for (const o of observations) {
    if (!(o.ym >= begin && o.ym <= lastObservedYm)) continue
    for (const p of parts(o)) {
      const key = id(p)
      const record = history.get(key) ?? { leaves: 0, exposure: 0 }
      record.leaves += o.leaves || 0
      record.exposure += o.exposure || 0
      history.set(key, record)
    }
  }
  const season = seasonalCoefficients(observations, lastObservedYm, seasonYears)
  const fallbackStats = new Map()
  const byProfile = new Map()
  const byTitle = new Map() // дата × куб × должность, без потери должности при агрегации
  const sortedMonths = [...new Set(futureYms)].sort((a, b) => a - b)
  const chosen = (p) => {
    const chain = parts(p)
    const selected = chain.find((key) => {
      const r = history.get(id(key))
      return r && r.leaves >= minLeaves && r.exposure >= minExposure
    }) ?? chain.at(-1)
    const r = history.get(id(selected)) ?? { leaves: 0, exposure: 0 }
    return { source: selected[0], leaves: r.leaves, exposure: r.exposure, rate: r.exposure ? r.leaves / r.exposure : 0 }
  }
  // Один объект соответствует одному занятому месту на отчётную дату. Если на нём
  // прогнозируется выбытие, оно больше не даёт полной экспозиции в следующем месяце.
  for (const occupied of occupants) {
    const rate = chosen(occupied)
    fallbackStats.set(rate.source, (fallbackStats.get(rate.source) ?? 0) + 1)
    let remaining = 1
    for (const ym of sortedMonths) {
      const stillExists = occupied.plannedMonths?.includes(ym) ?? false
      if (!stillExists) continue
      const probability = 1 - Math.exp(-rate.rate * season[month(ym) - 1])
      const expected = remaining * probability
      remaining -= expected
      const key = ym + '|' + occupied.combo
      const g = byProfile.get(key) ?? { ym, combo: occupied.combo, leaves: 0, replacements: 0 }
      g.leaves += expected
      // Оставшаяся в штатном плане занятая позиция нуждается в замещении,
      // если сотрудник увольняется. Замещения внутренними переводами в будущем
      // здесь не предсказываются: они будут учтены отдельно по факту.
      g.replacements += expected
      byProfile.set(key, g)
      const tk = JSON.stringify([ym, occupied.combo, occupied.title || 'Должность не определена'])
      const tr = byTitle.get(tk) ?? { ym, combo: occupied.combo, title: occupied.title || 'Должность не определена', expected: 0 }
      tr.expected += expected
      byTitle.set(tk, tr)
    }
  }
  const monthly = []
  for (const ym of sortedMonths) {
    const group = [...byProfile.values()].filter((g) => g.ym === ym).sort((a, b) => a.combo - b.combo)
    const integers = roundLargestRemainders(group.map((g) => g.replacements))
    group.forEach((g, i) => {
      const roles = [...byTitle.values()].filter(r=>r.ym===ym && r.combo===g.combo).sort((a,b)=>a.title.localeCompare(b.title))
      // Пропорциональное округление внутри комбинации сохраняет её итог.
      const weights=roles.map(r=>r.expected)
      const total=weights.reduce((s,x)=>s+x,0)
      const quotas=weights.map(w=>total>0? w/total*integers[i]:0)
      const base=quotas.map(Math.floor)
      let remaining=integers[i]-base.reduce((s,x)=>s+x,0)
      const order=quotas.map((q,j)=>[q-base[j],j]).sort((a,b)=>b[0]-a[0]||a[1]-b[1])
      for(let j=0;j<remaining;j++)base[order[j][1]]++
      monthly.push({ ym, combo: g.combo, leavesExpected: g.leaves,
        replacementExpected: g.replacements, replacementCount: integers[i],
        titles: roles.map((r,j)=>({ title:r.title, count:base[j], expected:r.expected })).filter(r=>r.count>0)
      })
    })
  }
  return {
    months: monthly,
    season,
    cutoffYm: lastObservedYm,
    windowFrom: begin,
    minLeaves,
    minExposure,
    fallbackStats: Object.fromEntries(fallbackStats),
    expectedLeaves: monthly.reduce((s, m) => s + m.leavesExpected, 0),
    expectedReplacements: monthly.reduce((s, m) => s + m.replacementExpected, 0),
    plannedReplacements: monthly.reduce((s, m) => s + m.replacementCount, 0)
  }
}
