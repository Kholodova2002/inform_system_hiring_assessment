// Экран «Когда начинать подбор»: обратный расчёт даты открытия вакансии.
// Все значения формируются из CSV-модели. Функция чистая и тестируется без Vue.
const DAY = 86400000
const num = (x) => x === null || x === undefined || x === 'all' ? null : Number(x)

// Ключи от выбранного среза к компании. Каждый явный фильтр учитывается.
// При расширении группы условия снимаются последовательно, а не игнорируются.
export function keyChain(spec, level, city, title = null) {
  const [s, l, c] = [num(spec), num(level), num(city)]
  const defined = (x) => Number.isInteger(x) && x >= 0
  const keys = []
  const add = (value, requires) => { if (requires.every(defined)) keys.push(value) }
  add(`any|${s}|${l}|${c}`, [s, l, c])
  add(`any|${s}|${l}`, [s, l])
  add(`any|${s}|*|${c}`, [s, c])
  add(`any|*|${l}|${c}`, [l, c])
  add(`any|${s}`, [s])
  add(`any|*|${l}`, [l])
  add(`any|*|*|${c}`, [c])
  keys.push('any')
  const job = String(title ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
  return job ? [...keys.map(k => 'job:' + JSON.stringify([job, k])), ...keys] : keys
}

export function sourceLabel(key) {
  if (key?.startsWith('job:')) {
    try { return 'должность × ' + sourceLabel(JSON.parse(key.slice(4))[1]) } catch { return 'должность' }
  }
  if (key === 'any') return 'вся компания'
  if (!key || !key.startsWith('any|')) return 'неизвестный уровень'
  const parts = key.split('|').slice(1)
  // Старые ключи тоже допустимы: any|специализация, any|специализация|уровень.
  const names = ['специализация', 'уровень', 'город']
  return names.filter((_, i) => parts[i] !== undefined && parts[i] !== '*').join(' × ')
}

function pick(byKey, keys, threshold, valid) {
  if (!byKey) return null
  const possible = keys.map(key => ({ key, g: byKey[key] })).filter(x => x.g && valid(x.g))
  return possible.find(x => x.g.n >= threshold) ?? possible.at(-1) ?? null
}

export function toDateMs(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return NaN
  const [y, m, d] = String(iso).split('-').map(Number)
  const ms = Date.UTC(y, m - 1, d)
  const v = new Date(ms)
  return v.getUTCFullYear() === y && v.getUTCMonth() === m - 1 && v.getUTCDate() === d ? ms : NaN
}

export function computeStart(data, form, options = {}) {
  const { closingByKey, funnelByKey, stages, meta = {} } = data ?? {}
  if (!closingByKey || !funnelByKey || !stages) {
    return { ok: false, reason: 'Модель собрана без данных воронки подбора' }
  }
  const out = toDateMs(form?.startDate)
  if (!Number.isFinite(out)) return { ok: false, reason: 'Укажите корректную дату выхода под проект' }
  const need = Number(form?.headcount)
  if (!Number.isInteger(need) || need < 1 || need > 99) {
    return { ok: false, reason: 'Количество сотрудников должно быть целым числом от 1 до 99' }
  }
  const keys = keyChain(form.spec, form.level, form.city, form.title)
  const minObs = Math.max(1, Number(meta.minObs) || 30)
  const minResp = Math.max(1, Number(meta.minResp) || 300)
  // При достижении порога приоритет — группа с определёнными P50 и P80.
  // Если P80 не определён даже на широких срезах, показываем доступный P50.
  const cl = pick(closingByKey, keys, minObs, (g) => Number.isFinite(g.p50) && Number.isFinite(g.p80))
    ?? pick(closingByKey, keys, minObs, (g) => Number.isFinite(g.p50))
  const fn = pick(funnelByKey, keys, minResp, (g) => g.n > 0 && Array.isArray(g.st))
  if (!cl) return { ok: false, reason: 'Нет достаточной истории для оценки 50-го процентиля срока закрытия' }
  if (!fn) return { ok: false, reason: 'Для выбранного профиля отсутствуют отклики воронки' }

  const p50 = cl.g.p50
  const p80 = Number.isFinite(cl.g.p80) ? cl.g.p80 : null
  const open = out - p50 * DAY
  const safe = p80 === null ? null : out - p80 * DAY
  const st = fn.g.st
  if (st.length !== stages.length || !fn.g.n) {
    return { ok: false, reason: 'Воронка содержит неполные сведения об этапах' }
  }
  const overall = st.at(-1) / fn.g.n
  if (!(overall > 0 && overall <= 1)) {
    return { ok: false, reason: 'Сквозная конверсия равна нулю или некорректна: число откликов рассчитать нельзя' }
  }
  const responses = Math.ceil(need / overall)
  let cumulative = 1
  const steps = [{ key: 'resp', label: 'Отклики и резюме', n: responses, conv: 1 }]
  for (let i = 0; i < stages.length; i++) {
    const conv = Math.min(1, Math.max(0, i ? (st[i - 1] ? st[i] / st[i - 1] : 0) : st[0] / fn.g.n))
    cumulative *= conv
    steps.push({ ...stages[i], conv, n: Math.max(need, Math.ceil(responses * cumulative)) })
  }
  steps[steps.length - 1].n = need
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  const dayNow = Math.floor(now / DAY) * DAY
  return {
    ok: true, out, open, safe, p50, p80,
    late: open < dayNow,
    safeLate: safe !== null && safe < dayNow,
    safeReason: p80 === null
      ? '80-й процентиль не определён: наблюдений недостаточно, чтобы оценить срок с таким уровнем вероятности'
      : p80 > 4 * p50
        ? `Высокий разброс сроков: P80 = ${p80} дней, P50 = ${p50} дней`
        : null,
    closedCount: cl.g.n,
    censoredCount: cl.g.censored ?? 0,
    closingLevel: sourceLabel(cl.key),
    closingExact: cl.key === keys[0] && cl.g.n >= minObs,
    closingThresholdMet: cl.g.n >= minObs,
    overall,
    perHire: Math.ceil(1 / overall),
    responses, steps,
    funnelCount: fn.g.n,
    funnelLevel: sourceLabel(fn.key),
    funnelExact: fn.key === keys[0] && fn.g.n >= minResp,
    funnelThresholdMet: fn.g.n >= minResp,
    windowMonths: meta.windowMonths ?? 36,
    dataDate: meta.dataDate
  }
}
