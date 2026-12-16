// Единые срезы страницы «Показатели найма» поверх действующей модели.
// Кадровые коэффициенты НЕ пересчитываются: используем проверенный metrics.compute.
import { compute } from './metrics.js'
import { kaplanMeier, quantile } from './survival.js'
const DAY = 86400000
const sum = list => list.reduce((a,b)=>a+b,0)
const valid = v => Number.isFinite(v) ? v : null

// Calendar anniversary, not an approximation of six months as 180 days.
export function sixMonthAnniversary(t) {
  if (!Number.isFinite(t)) return NaN
  const d = new Date(t)
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + 6, day = d.getUTCDate()
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return Date.UTC(y, m, Math.min(day, last))
}

export function recruitmentYearReport(model, filters = {}) {
  if (!model?.ok || !model?.cube || !model?.recruitmentPeriod) return { ok:false, reason:'Недостаточно данных для анализа показателей' }
  const year = Number(filters.year)
  const month = filters.month === 'all' || filters.month == null ? 'all' : Number(filters.month)
  const lastYm = model.meta.lastYm
  const lastYear = Math.floor(lastYm/100)
  if (!Number.isInteger(year) || year < Math.floor(model.meta.firstYm/100) || year > lastYear ||
      (month !== 'all' && (!Number.isInteger(month) || month < 1 || month > 12))) {
    return { ok:false, reason:'Указан недоступный год или месяц' }
  }
  const spec = filters.spec ?? 'all', level=filters.level ?? 'all', city=filters.city ?? 'all'
  const sp = spec === 'all' ? null : Number(spec)
  const lv = level === 'all' ? 'all' : Number(level)
  const ci = city === 'all' ? 'all' : Number(city)
  const filterC = c => {
    const [s,l,v] = model.combos[c] ?? []
    return (sp === null || s === sp) && (lv === 'all' || l === lv) && (ci === 'all' || v === ci)
  }
  const snapshot = compute(model, {year, month, level:lv, city:ci})
  const r = sp === null ? snapshot.total : snapshot.rows[sp]
  if (!r) return {ok:false,reason:'Не найдена специализация'}
  const historicalMonths = month === 'all' ? snapshot.avail : [month]
  const isObserved = historicalMonths.every(m => year*100+m <= lastYm)
  const inPeriod = ym => Math.floor(ym/100) === year && (month === 'all' || ym%100 === month)
  const responseRows = model.recruitmentPeriod.filter(x=>filterC(x.c)&&inPeriod(x.ym))
  const sourceRows = model.recruitmentSources.filter(x=>filterC(x.c)&&inPeriod(x.ym))
  const responses = sum(responseRows.map(x=>x.responses))
  const stages = Array.from({length:7},(_,i)=>sum(responseRows.map(x=>x.stage[i]??0)))
  const hiresBySource = sum(sourceRows.map(x=>x.hires))
  const hhHires = sum(sourceRows.filter(x=>x.source.toLowerCase().includes('hh.ru')).map(x=>x.hires))
  const candidateDays = sum(sourceRows.map(x=>x.days))
  const vacancies = (model.profileRecords?.start ?? []).reduce((acc,opened,i)=>{
    const ym = new Date(opened).getUTCFullYear()*100+new Date(opened).getUTCMonth()+1
    if (!inPeriod(ym) || !filterC(model.profileRecords.c[i])) return acc
    acc.open++
    if (Number.isFinite(model.profileRecords.end[i]) && model.profileRecords.end[i] <= model.meta.dataDate) acc.closed++
    return acc
  },{open:0,closed:0})
  // Для срока закрытия используем KM по открытиям выбранной когорты; незакрытые
  // заявки цензурированы датой последнего фактического среза.
  const observed = (model.profileRecords?.start ?? []).flatMap((opened,i)=>{
    const ym = new Date(opened).getUTCFullYear()*100+new Date(opened).getUTCMonth()+1
    if (!inPeriod(ym) || !filterC(model.profileRecords.c[i])) return []
    const exit = model.profileRecords.end[i]
    const event = Number.isFinite(exit) && exit <= model.meta.dataDate
    const duration = Math.round(((event?exit:model.meta.dataDate)-opened)/DAY)
    return duration>=0 ? [{d:duration,obs:event}] : []
  })
  const p50 = observed.length ? quantile(kaplanMeier(observed),.5) : NaN
  const cohort = (model.employeeCohorts ?? []).filter(e=>filterC(e.c) &&
    inPeriod(new Date(e.hire).getUTCFullYear()*100+new Date(e.hire).getUTCMonth()+1) &&
    sixMonthAnniversary(e.hire) <= model.meta.dataDate)
  const retained = cohort.filter(e => e.exit === null || e.exit >= sixMonthAnniversary(e.hire)).length
  const funnelStageConversion = stages.map((n, i) => ({
    label: model.stages?.[i]?.label ?? `Этап ${i + 1}`,
    rate: (i ? stages[i - 1] : responses) ? n / (i ? stages[i - 1] : responses) : null
  }))
  return {
    ok:true, year, month, isObserved, dataDate:model.meta.dataDate, name:sp===null?'Компания':model.meta.specs[sp],
    ssch: isObserved ? r.ssch : null,
    hires: isObserved ? r.factPeriod : null,
    departures:isObserved?r.leavPeriod:null,
    staffing:valid(r.staffing), staffingDate:r.staffingDate,
    hiredTurnover:isObserved?valid(r.hireRate):null,
    leaverTurnover:isObserved?valid(r.attrition):null,
    turnover:isObserved?valid(r.turnover):null,
    replacement:isObserved?valid(r.replacement):null,
    responses:isObserved?responses:null,
    overallConversion:isObserved&&responses?stages.at(-1)/responses:null,
    offerAccept:isObserved&&stages[4]?stages[5]/stages[4]:null,
    candidateDays:isObserved&&hiresBySource?candidateDays/hiresBySource:null,
    vacancyP50:isObserved?valid(p50):null,
    vacancyClosedRate:isObserved&&vacancies.open?vacancies.closed/vacancies.open:null,
    hhShare:isObserved&&hiresBySource?hhHires/hiresBySource:null,
    vacancyOpened:isObserved?vacancies.open:null,
    vacancyClosed:isObserved?vacancies.closed:null,
    hiredFromFunnel:isObserved?hiresBySource:null,
    funnelStage:stages,
    funnelStageConversion:isObserved?funnelStageConversion:null,
    qualityRetention:isObserved&&cohort.length?retained/cohort.length:null,
    qualityCohortSize:isObserved?cohort.length:null,
    qualityRetained:isObserved?retained:null,
  }
}

export const RECRUITMENT_METRICS = [
  {section:'staff',key:'ssch',label:'Среднесписочная численность',unit:'personOne',formula:'Сумма среднесписочной численности за месяцы / число месяцев',purpose:'База для расчёта интенсивности движения персонала'},
  {section:'staff',key:'hires',label:'Принято сотрудников',unit:'person',formula:'Все приёмы в выбранном периоде',purpose:'Фактическое количество наймов'},
  {section:'staff',key:'departures',label:'Выбыло сотрудников',unit:'person',formula:'Все увольнения в выбранном периоде',purpose:'Общее выбытие, включая причины вне текучести'},
  {section:'staff',key:'hiredTurnover',label:'Оборот по приёму',unit:'percent',formula:'Принято / ССЧ × 100 %',purpose:'Интенсивность найма'},
  {section:'staff',key:'leaverTurnover',label:'Оборот по выбытию',unit:'percent',formula:'Все увольнения / ССЧ × 100 %',purpose:'Интенсивность увольнений'},
  {section:'staff',key:'turnover',label:'Текучесть персонала',unit:'percent',formula:'Увольнения по учитываемым причинам / ССЧ × 100 %',purpose:'Не включает истечение срока договора и переход к другому работодателю'},
  {section:'staff',key:'replacement',label:'Коэффициент замещения',unit:'ratio',formula:'(Приёмы − все увольнения) / все увольнения',purpose:'Изменение численности вследствие приёмов и увольнений'},
  {section:'staff',key:'staffing',label:'Укомплектованность штата',unit:'percent',formula:'Фактическая / плановая численность × 100 % на отчётную дату',purpose:'Заполненность штатных позиций на конец периода'},
  {section:'recruit',key:'overallConversion',label:'Сквозная конверсия откликов',unit:'percentFractionSmall',formula:'Вышли на работу / отклики × 100%',purpose:'Оценка доли кандидатов, от отклика до выхода на работу'},
  {section:'recruit',key:'offerAccept',label:'Доля принятых предложений',unit:'percentFraction',formula:'Принятые предложения / сделанные предложения × 100%',purpose:'Привлекательность оффера'},
  {section:'recruit',key:'vacancyP50',label:'50-й процентиль закрытия вакансии',unit:'day',formula:'От даты открытия заявки до выхода, с учётом незакрытых',purpose:'Оценка срока закрытия вакансий'},
  {section:'recruit',key:'candidateDays',label:'Средний срок работы с кандидатом',unit:'dayAvg',formula:'Среднее: дата выхода − дата отклика у нанятых',purpose:'Скорость прохождения процесса кандидатом'},
  {section:'recruit',key:'vacancyClosedRate',label:'Доля закрытых вакансий',unit:'percentFraction',formula:'Закрытые вакансии / все открытые вакансии выбранного периода × 100 %',purpose:'Оценка завершения подбора по заявкам выбранного периода; отличается от выполнения плана найма'},
  {section:'recruit',key:'hhShare',label:'Доля наймов из hh.ru',unit:'percentFraction',formula:'Наймы из hh.ru / все наймы по источникам за период',purpose:'Доля канала среди подтверждённых выходов'},
  {section:'recruit',key:'qualityRetention',label:'Качество найма',unit:'percentFraction',formula:'Нанятые, проработавшие не менее 6 месяцев / все нанятые, у которых истекло 6 месяцев с даты приёма × 100 %',purpose:'Доля сотрудников, сохранивших занятость спустя 6 календарных месяцев; незрелые когорты исключаются'}
]

// UI and Excel must use the SAME percentage formatting.
// HR coefficients (unit=percent) are stored as numbers in percentage points
// (e.g., 95.24). Recruiting conversions are stored as fractions (e.g., 0.0178).
// Distinct units prevent silently displaying 0.02% instead of 1.78%.
export function formatRecruitmentMetric(v, kind) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  if (kind === 'person') return v.toLocaleString('ru-RU', {maximumFractionDigits: 1})
  if (kind === 'personOne') return v.toLocaleString('ru-RU', {minimumFractionDigits: 1, maximumFractionDigits: 1})
  if (kind === 'percent' || kind === 'percentSmall' || kind === 'percentFraction' || kind === 'percentFractionSmall') {
    const isFraction = kind.startsWith('percentFraction')
    const precision = kind.endsWith('Small') ? 2 : 1
    return (isFraction ? v * 100 : v).toLocaleString('ru-RU', {maximumFractionDigits: precision, minimumFractionDigits: 1}) + ' %'
  }
  if (kind === 'ratio') return v.toLocaleString('ru-RU', {minimumFractionDigits: 2, maximumFractionDigits: 2})
  if (kind === 'dayAvg') return v.toLocaleString('ru-RU', {maximumFractionDigits: 1}) + ' дн.'
  if (kind === 'day') return Math.round(v) + ' дн.'
  if (kind === 'stageRates') return v.map(x => x.label + ': ' + formatRecruitmentMetric(x.rate, 'percentFractionSmall')).join('; ')
  return String(v)
}
