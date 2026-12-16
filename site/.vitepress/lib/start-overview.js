// Общий обзор плановых заявок: дата потребности по каждой позиции / замещению
// минус KM P50 данного профиля; суммы по месяцу и компании не изменяются.
const DAY = 86400000
export const MONTH_SHORT = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек']
export const yearOf = t => new Date(t).getUTCFullYear()
export const monthOf = t => new Date(t).getUTCMonth()

function estimateP50(model, c) {
  const individual = model.closing?.[c]?.p50
  const company = model.closingByKey?.any?.p50
  const p50 = Number.isFinite(individual) ? individual : company
  return Number.isFinite(p50) ? p50 : null
}

export function availableYears(model) {
  const cutoffYear = yearOf(model?.meta?.dataDate ?? Date.UTC(2026, 9, 31))
  const schedule = model?.planningSchedule
  if (!schedule) return []
  return [...new Set([...(model?.meta?.hiringPlanYears ?? []), ...schedule.date.map(yearOf)])]
    .filter(y => Number.isInteger(y) && y >= cutoffYear).sort((a,b) => a-b)
}

// Начальный год обзора — последний фактический год, если по нему есть план.
// Если такого года в обзоре нет, используем ближайший доступный будущий год.
export function defaultPlanningYear(years, factYear) {
  const ordered = [...new Set(years.filter(Number.isInteger))].sort((a, b) => a - b)
  if (ordered.includes(factYear)) return factYear
  return ordered.find(year => year > factYear) ?? ordered.at(-1) ?? factYear
}

export function computePlanningOverview(model, year, spec = 'all') {
  if (!model?.planningSchedule?.date || !model?.combos) {
    return { ok: false, reason: 'Нет дат потребности в позициях для обзорной диаграммы' }
  }
  const y = Number(year)
  if (!Number.isInteger(y) || y < 2023 || y > 2100) {
    return { ok: false, reason: 'Некорректный год обзора' }
  }
  const specIdx = spec === 'all' || spec === null ? null : Number(spec)
  const r = model.planningSchedule
  const months = MONTH_SHORT.map((label, i) => ({
    month: i + 1, label, needBud: 0, needDis: 0, openBud: 0, openDis: 0
  }))
  const totals = { needBud: 0, needDis: 0, openBud: 0, openDis: 0, beforeBud: 0, beforeDis: 0, noP50: 0 }
  const notes = new Set()
  const details = []
  for (let i = 0; i < r.date.length; i++) {
    const date = r.date[i], c = r.c[i], n = r.count[i], kind = r.kind[i]
    if (yearOf(date) !== y || !(n > 0) || (specIdx !== null && model.combos[c]?.[0] !== specIdx)) continue
    const demand = months[monthOf(date)]
    const fieldNeed = kind === 'bud' ? 'needBud' : 'needDis'
    const fieldOpen = kind === 'bud' ? 'openBud' : 'openDis'
    demand[fieldNeed] += n
    totals[fieldNeed] += n
    const p50 = estimateP50(model, c)
    const open = p50 === null ? null : date - p50 * DAY
    const [specialization, level, city] = model.combos[c] ?? []
    details.push({ year:y, needDate:date, openDate:open, p50, title:r.title?.[i] ?? 'Должность не определена',
      position:r.position?.[i] ?? '', count:n, kind, basis:r.basis?.[i] ?? '',
      specialization:model.meta?.specs?.[specialization] ?? '—',
      level:model.meta?.levels?.[level] ?? '—', city:model.meta?.cities?.[city] ?? '—',
      projected:date > model.meta?.dataDate || /прогноз|сценар/i.test(r.basis?.[i] ?? '') })
    if (p50 === null) { totals.noP50 += n; continue }
    if (yearOf(open) < y) totals[kind === 'bud' ? 'beforeBud' : 'beforeDis'] += n
    else if (yearOf(open) === y) months[monthOf(open)][fieldOpen] += n
    else notes.add('Открытие за пределами расчётного года')
    totals[fieldOpen] += n
  }
  // Показатели подбора следуют за фильтром специализации. При малой
  // выборке явно откатываемся к уровню компании, не смешивая группы.
  const specKey = specIdx === null ? 'any' : 'any|' + specIdx
  const ownClosing = model.closingByKey?.[specKey]
  const ownFunnel = model.funnelByKey?.[specKey]
  const closingFallback = specIdx !== null && (!(ownClosing?.n >= (model.meta?.minObs ?? 30)) || !Number.isFinite(ownClosing.p50))
  const funnelFallback = specIdx !== null && !(ownFunnel?.n >= (model.meta?.minResp ?? 300))
  const global = closingFallback ? model.closingByKey?.any ?? {} : ownClosing ?? {}
  const funnel = funnelFallback ? model.funnelByKey?.any ?? {} : ownFunnel ?? {}
  return {
    ok: true, year: y, months, totals, details, scenario: y > yearOf(model.meta?.dataDate ?? 0),
    scenarioDetails: model.meta?.scenarioForecastByYear?.[y] ?? null,
    p50: Number.isFinite(global.p50) ? global.p50 : null,
    p80: Number.isFinite(global.p80) ? global.p80 : null,
    closed: global.n ?? 0,
    censored: global.censored ?? 0,
    responses: funnel.n ?? 0,
    hired: funnel.st?.at(-1) ?? 0,
    conversion: funnel.n ? (funnel.st?.at(-1) ?? 0) / funnel.n : null,
    windowMonths: model.meta?.windowMonths ?? 36,
    dataDate: model.meta?.dataDate,
    notes: [...notes],
    closingLevel: closingFallback || specIdx === null ? 'вся компания' : 'специализация',
    funnelLevel: funnelFallback || specIdx === null ? 'вся компания' : 'специализация',
    closingFallback, funnelFallback,
    maxBar: Math.max(1, ...months.flatMap(m => [m.needBud + m.needDis, m.openBud + m.openDis]))
  }
}


// Источник Excel — те же записи, из которых строятся столбцы.
// Каждая строка сохраняет должность и дату с точностью до календарного дня;
// для прогнозных замещений это сценарная, а не наблюдавшаяся дата.
export function planningReportRows(overview) {
  if (!overview?.ok) return []
  const iso = t => Number.isFinite(t) ? new Date(t).toISOString().slice(0,10) : ''
  const category = k => k === 'bud' ? 'Бюджет численности' : 'Увольнения и переходящие вакансии (с предыдущего года)'
  const rows = [
    ['Прогноз формирования заявок на подбор', overview.year],
    ['Тип данных', overview.scenario ? 'Сценарный прогноз (не утверждённый штатный план)' : 'Исторический план / прогноз текущего года'],
    ['Методика', 'Рекомендуемая дата открытия = дата потребности − KM P50 профиля'],
    ['Ограничение', 'Даты прогнозных замещений внутри месяца оценочные; точность до дня не подтверждена'],
    [],
    ['Месяц','Потребность: бюджет численности','Потребность: увольнения и переходящие вакансии (с предыдущего года)',
      'Открытие: бюджет численности','Открытие: увольнения и переходящие вакансии (с предыдущего года)'],
    ...overview.months.map(m=>[m.label,m.needBud,m.needDis,m.openBud,m.openDis]),
    ['Итого',overview.totals.needBud,overview.totals.needDis,overview.totals.openBud,overview.totals.openDis],
    ['Из них рекомендовано открыть ранее года', '', '',overview.totals.beforeBud,overview.totals.beforeDis],
    [],
    ['Дата потребности','Прогнозная дата открытия','P50, дней','Категория',
      'Специализация','Уровень должности','Должность','Город','ID штатной позиции',
      'Количество','Основание','Тип даты']
  ]
  const sorted = [...overview.details].sort((a,b)=>a.needDate-b.needDate || a.title.localeCompare(b.title,'ru'))
  for (const d of sorted) rows.push([
    iso(d.needDate),iso(d.openDate),d.p50 ?? '',category(d.kind),d.specialization,d.level,
    d.title,d.city,d.position,d.count,d.basis,
    /прогноз|сценар/i.test(d.basis) ? 'Прогнозная дата (оценочная)' : 'Дата потребности по исходным CSV'
  ])
  return rows
}
