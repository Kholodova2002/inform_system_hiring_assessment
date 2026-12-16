import { kaplanMeier, quantile } from './survival.js'

// Расчёт показателей в браузере: суммирует куб под выбранные фильтры.
// Всё, что можно сложить (численность, наймы, увольнения, план, прогноз), складывается здесь;
// нелинейный срок закрытия (P50 KM) считается по заявкам с цензурированием.

const sum = (a) => a.reduce((s, x) => s + x, 0)
const zeros = () => Array(12).fill(0)

// Целое число по месяцам пропорционально весам, сумма точно равна total (метод наибольших остатков).
export function distribute(total, weights) {
  const sw = sum(weights)
  if (!total || !sw) return weights.map(() => 0)
  const raw = weights.map((w) => (total * w) / sw)
  const out = raw.map(Math.floor)
  const order = raw.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0])
  const rest = total - sum(out)
  for (let j = 0; j < rest; j++) out[order[j][1]]++
  return out
}

// Месяцы, по которым в выбранном году есть данные.
export function monthsWithData(data, year) {
  const { firstYm, lastYm } = data.meta
  const from = year === Math.floor(firstYm / 100) ? firstYm % 100 : 1
  const to = year === Math.floor(lastYm / 100) ? lastYm % 100 : 12
  const out = []
  for (let m = from; m <= to; m++) out.push(m)
  return out
}

function blank() {
  return {
    plan: zeros(), fact: zeros(), avg: zeros(), hires: zeros(), leav: zeros(), turn: zeros(),
    pPlan: zeros(), pAvg: zeros(), pHires: zeros(), pLeav: zeros(), pTurn: zeros(),
    planRaw: 0, fc: zeros(),
    bud: zeros(),
    dis: zeros(),
    disForecast: zeros(), disObserved: zeros(), carryover: zeros(),
    departuresForecast: zeros(),
  }
}

// filters: { year, month: 'all' | 1..12, level: 'all' | индекс, city: 'all' | [индексы городов] }
export function compute(data, filters) {
  const {
  meta, combos, cube,
  planAnnual, hiringNeed, forecast, closingRecords
} = data
  const Y = filters.year
  const lastYear = Math.floor(meta.lastYm / 100)
  const avail = monthsWithData(data, Y)
  const period = filters.month === 'all' ? avail : [filters.month]
  const prevAvail = Y - 1 >= Math.floor(meta.firstYm / 100) ? monthsWithData(data, Y - 1) : []
  const prevPeriod = period.filter((m) => prevAvail.includes(m))
  const citySet = filters.city === 'all' ? null : new Set([].concat(filters.city))
  const allowed = combos.map(([, l, c]) => (filters.level === 'all' || l === filters.level) && (!citySet || citySet.has(c)))
  const rows = meta.specs.map(blank)

  for (let i = 0; i < cube.ym.length; i++) {
    const c = cube.c[i]
    if (!allowed[c]) continue
    const y = Math.floor(cube.ym[i] / 100)
    const m = (cube.ym[i] % 100) - 1
    const r = rows[combos[c][0]]
    if (y === Y) {
      r.plan[m] += cube.plan[i]
      r.fact[m] += cube.fact[i]
      r.avg[m] += cube.avg[i]
      r.hires[m] += cube.hires[i]
      r.leav[m] += cube.leav[i]
      r.turn[m] += cube.turn[i]
    } else if (y === Y - 1) {
      r.pPlan[m] += cube.plan[i]
      r.pAvg[m] += cube.avg[i]
      r.pHires[m] += cube.hires[i]
      r.pLeav[m] += cube.leav[i]
      r.pTurn[m] += cube.turn[i]
    }
    }
  // Источник планового столбца — бюджет найма, а не остаток вакансий.
  for (let i = 0; i < (hiringNeed?.ym.length ?? 0); i++) {
    const c = hiringNeed.c[i]
    if (!allowed[c]) continue

    const ym = hiringNeed.ym[i]
    const y = Math.floor(ym / 100)
    const m = ym % 100 - 1

    if (y !== Y) continue

    const r = rows[combos[c][0]]

    r.bud[m] += hiringNeed.bud[i]
    r.dis[m] += hiringNeed.dis[i]
    r.disForecast[m] += hiringNeed.disForecast?.[i] ?? 0
    r.disObserved[m] += hiringNeed.disObserved?.[i] ?? 0
    r.carryover[m] += hiringNeed.carryover?.[i] ?? 0
  

  }
  for (let i = 0; i < (data.attritionForecast?.ym.length ?? 0); i++) {
    const c = data.attritionForecast.c[i]
    if (!allowed[c]) continue
    const ym = data.attritionForecast.ym[i]
    if (Math.floor(ym / 100) === Y) {
      rows[combos[c][0]].departuresForecast[ym % 100 - 1] += data.attritionForecast.leav[i]
    }
  }
  for (let i = 0; i < planAnnual.y.length; i++) {
    if (planAnnual.y[i] === Y && allowed[planAnnual.c[i]]) rows[combos[planAnnual.c[i]][0]].planRaw += planAnnual.v[i]
  }
  // Не показываем старый эвристический прогноз вместе с новой методикой бюджета.
  // Прогноз по согласованной воронке будет подключён после его проверки.
  if (Y === lastYear && meta.hiringForecastReady === true) {
    for (let i = 0; i < forecast.m.length; i++) {
      if (allowed[forecast.c[i]]) rows[combos[forecast.c[i]][0]].fc[forecast.m[i] - 1] += forecast.v[i]
    }
  }
  // Единый для всех страниц срок закрытия: KM по датам открытия заявки и
  // выхода кандидата. Исторические годы оцениваются на конец выбранного
  // периода без знания будущих закрытий (правое цензурирование).
  function closeP50(specIndex) {
    if (!closingRecords?.start?.length) return {p50:NaN,closed:0}
    const endYm = Y * 100 + (filters.month === 'all' ? 12 : filters.month)
    const capped = Math.min(endYm, meta.lastYm)
    const reportEnd = Date.UTC(Math.floor(capped/100),capped%100,0)
    const lookback = new Date(Date.UTC(Math.floor(capped/100),(capped%100)-1,1))
    lookback.setUTCMonth(lookback.getUTCMonth() - (meta.windowMonths??36) + 1)
    const cutoff = lookback.getTime()
    const items=[]
    let observed=0
    for(let i=0;i<closingRecords.start.length;i++){
      const c=closingRecords.c[i]
      if(!allowed[c])continue
      if(specIndex != null && combos[c][0] !== specIndex) continue
      const start=closingRecords.start[i], exit=closingRecords.end[i]
      if(start>reportEnd || start<cutoff)continue
      const obs=Number.isFinite(exit) && exit<=reportEnd
      const d=Math.round(((obs?exit:reportEnd)-start)/86400000)
      if(d<0)continue
      items.push({d,obs})
      if(obs)observed++
    }
    const p50=quantile(kaplanMeier(items),.5)
    return {p50,closed:observed}
  }
  const closeBySpec = meta.specs.map((_,i)=>closeP50(i))
  const closeTotal = closeP50(null)

  const lastMonth = avail[avail.length - 1]

  // Округление делается по строкам таблицы, итог — сумма строк: цифры в таблице всегда сходятся.
  for (const r of rows) {
    r.planYear = Math.max(0, Math.round(r.planRaw))
    // Сохраняем месяц открытия, записанный в CSV, без искусственной сезонной разбивки.
    r.planM = r.bud.map((v, i) => v + r.dis[i])
    const future = r.fc.map((v, i) => (i + 1 > lastMonth ? v : 0))
    r.fcM = distribute(Math.round(sum(future)), future)
  }
  const total = blank()
  for (const r of rows) {
    for (const k of ['plan', 'fact', 'avg', 'hires', 'leav', 'turn', 'pPlan', 'pAvg', 'pHires', 'pLeav', 'pTurn', 'fc', 'bud', 'dis', 'disForecast', 'disObserved', 'carryover', 'departuresForecast']) {
      r[k].forEach((v, i) => (total[k][i] += v))
    }
  }
  total.planYear = sum(rows.map((r) => r.planYear))
  total.planM = zeros().map((_, i) => sum(rows.map((r) => r.planM[i])))
  total.fcM = zeros().map((_, i) => sum(rows.map((r) => r.fcM[i])))

  const finish = (r, name, closing) => {
    const pick = (arr, months) => sum(months.map((m) => arr[m - 1]))
    const ssch = pick(r.avg, period) / period.length
    // Укомплектованность — снимок на конец выбранного месяца, а для года — на
    // последний месяц с фактом. Будущий месяц не смешивается с фактом за октябрь.
    const staffingMonth = Math.min(filters.month === 'all' ? lastMonth : filters.month, lastMonth)
    const planHc = r.plan[staffingMonth - 1]
    const factHc = r.fact[staffingMonth - 1]
    const staffingDate = Date.UTC(Y, staffingMonth, 0)
    const hires = pick(r.hires, period)
    const leav = pick(r.leav, period)
    const turn = pick(r.turn, period)
    const pSsch = prevPeriod.length ? pick(r.pAvg, prevPeriod) / prevPeriod.length : 0
    const pHires = pick(r.pHires, prevPeriod)
    const pLeav = pick(r.pLeav, prevPeriod)
    const factYear = pick(r.hires, avail)
    const forecastYear = Y === lastYear && !meta.hiringForecastReady
      ? NaN
      : factYear + sum(r.fcM)
    return {
      name,
      planM: r.planM,
      budM: r.bud,
      disM: r.dis,
      disForecastM: r.disForecast,
      disObservedM: r.disObserved,
      carryoverM: r.carryover,
      forecastDeparturesM: r.departuresForecast,
      hiresM: r.hires.map((v, i) => (i + 1 <= lastMonth ? v : 0)),
      fcM: r.fcM,
      leavPeriod: leav,
      nil: !ssch && planHc <= 0 && factHc <= 0,
      planYear: r.planYear,
      planPeriod: pick(r.planM, period),
      factPeriod: hires,
      factYear,
      forecastYear,
      forecastPct: r.planYear ? (forecastYear / r.planYear) * 100 : NaN,
      staffing: planHc > 0 ? (factHc / planHc) * 100 : NaN,
      staffingDate,
      ssch,
      hireRate: ssch ? (hires / ssch) * 100 : NaN,
      replacement: leav ? (hires - leav) / leav : NaN,
      turnover: ssch ? (turn / ssch) * 100 : NaN,
      attrition: ssch ? (leav / ssch) * 100 : NaN,
      closeDays: closing.p50,
      closedCount: closing.closed,
      prev: prevPeriod.length && pSsch
        ? { hireRate: (pHires / pSsch) * 100, replacement: pLeav ? (pHires - pLeav) / pLeav : NaN, attrition: (pLeav / pSsch) * 100 }
        : null,
      months: zeros().map((_, i) => ({
        plan: r.planM[i],
        value: i + 1 <= lastMonth ? r.hires[i] : r.fcM[i],
        kind: i + 1 <= lastMonth ? 'fact' : Y === lastYear ? 'forecast' : 'none'
      }))
    }
  }

  return {
    period,
    prevPeriod,
    avail,
    isCurrentYear: Y === lastYear && lastMonth < 12,
    forecastReady: meta.hiringForecastReady === true,
    replacementForecastReady: meta.replacementForecastReady === true,
    rows: rows.map((r, i) => {
      const out = finish(r, meta.specs[i], closeBySpec[i])
      out.empty = !out.planYear && !out.factYear && !out.ssch
      return out
    }),
    total: finish(total, 'Итого', closeTotal)
  }
}
