// Единая проекция план/факт/прогноз для карточек, таблицы и выгрузок.
// Без DOM и зависимости от Vue: её можно проверить автоматическими тестами.
// Процент выполнения плана рассчитывается по факту, а не по прогнозу.
// При нулевом плане процент математически не определён.
export function hiringPlanCompletion(fact, plan) {
  return Number.isFinite(fact) && Number.isFinite(plan) && plan > 0
    ? fact / plan * 100
    : NaN
}

export function hiringColumns(row, month, isCurrentYear) {
  if (month !== 'all') {
    const i = month - 1
    return {
      plan: row.planM[i],
      fact: row.hiresM[i],
      fc: row.hiresM[i] + (row.fcM[i] || 0)
    }
  }
  return {
    plan: row.planYear,
    fact: row.factYear,
    fc: isCurrentYear ? row.forecastYear : row.factYear
  }
}

const finite = x => Number.isFinite(x)
const oneDecimal = x => finite(x) ? Math.round(x * 10) / 10 : ''

// Отчёт строится из тех же агрегатов compute(), что видит пользователь.
export function hiringReportRows({ res, month, spec, levelLabel, cityLabel, periodLabel, hasActualYearData = true }) {
  const filtered = spec === 'all' ? res.rows.filter(r => !r.empty) : res.rows.filter(r => r.name === spec)
  const forecastHeader = month !== 'all' ? (res.isCurrentYear && !res.avail.includes(month) ? 'Прогноз за месяц, чел.' : 'Итог месяца, чел.') : res.isCurrentYear ? 'Прогноз к 31.12, чел.' : 'Итог года, чел.'
  const hasActualPeriodData = hasActualYearData && (month === 'all' ? res.avail.length > 0 : res.avail.includes(Number(month)))
  const header = [
    'Специализация', 'План найма, чел.', 'Факт, чел.', 'Выполнение плана, %', forecastHeader,
    'Укомплектованность, %', 'Срок закрытия (P50), дней', 'Текучесть, %', 'Оборот по выбытию, %'
  ]
  const line = (r, name) => {
    const c = hiringColumns(r, month, res.isCurrentYear)
    return [
      name || r.name, c.plan, c.fact,
      hasActualPeriodData ? oneDecimal(hiringPlanCompletion(c.fact, c.plan)) : '',
      // Не заменяем прогноз/итог процентом: это самостоятельная колонка.
      hasActualPeriodData || res.isCurrentYear ? (finite(c.fc) ? c.fc : '') : '',
      oneDecimal(r.staffing), finite(r.closeDays) ? r.closeDays : '',
      oneDecimal(r.turnover), oneDecimal(r.attrition)
    ]
  }
  return [
    ['Выполнение плана найма, ' + periodLabel],
    ['Срез: ' + [spec === 'all' ? 'все специализации' : spec, levelLabel, cityLabel].join(', ')],
    [], header,
    ...filtered.map(r => line(r)),
    line(res.total, spec === 'all' ? 'Итого' : 'Все специализации')
  ]
}

// Российский Excel: разделитель ;, десятичная запятая, UTF-8 BOM в download.
// Текст, похожий на формулу Excel, защищён от CSV formula injection.
export function hiringCsvText(rows) {
  return rows.map(row => row.map(value => {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value).replace('.', ',')
    const raw = String(value ?? '')
    const safe = /^\s*[=+@\-]/.test(raw) ? "'" + raw : raw
    return '"' + safe.replace(/"/g, '""') + '"'
  }).join(';')).join('\r\n')
}
