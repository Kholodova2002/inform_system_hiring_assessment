// Единый расчёт сроков закрытия вакансий с правым цензурированием.
// items: [{d: длительность наблюдения в днях, obs: 1 если произошёл выход}].
export function kaplanMeier(items) {
  const sorted = [...items].filter(x => Number.isFinite(x.d) && x.d >= 0)
    .sort((a, b) => a.d - b.d)
  const times = [], surv = []
  let atRisk = sorted.length, s = 1
  for (let i = 0; i < sorted.length;) {
    const t = sorted[i].d
    let events = 0, count = 0
    while (i < sorted.length && sorted[i].d === t) {
      if (sorted[i].obs) events++
      count++; i++
    }
    if (events && atRisk > 0) {
      s *= 1 - events / atRisk
      times.push(t); surv.push(s)
    }
    atRisk -= count
  }
  return { times, surv }
}
export function survival(curve, t) {
  if (t < 0) return 1
  let lo = 0, hi = curve.times.length - 1, r = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (curve.times[mid] <= t) { r = mid; lo = mid + 1 } else hi = mid - 1
  }
  return r < 0 ? 1 : curve.surv[r]
}
export function quantile(curve, p) {
  const target = 1 - p
  for (let i = 0; i < curve.times.length; i++) if (curve.surv[i] <= target + 1e-9) return curve.times[i]
  return NaN
}
