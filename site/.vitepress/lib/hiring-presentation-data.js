// Чистая сборка данных управленческой презентации из выбранного среза ИС.
// Сюда не входят XML, PowerPoint, DOM или логика скачивания файлов.
import { computePlanningOverview, availableYears } from './start-overview.js'

const M = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек']
const FULL = ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь']
const fin = v => typeof v === 'number' && Number.isFinite(v)
const day = t => fin(t) ? new Date(t).toISOString().slice(0,10).split('-').reverse().join('.') : '—'
const sum = a => a.reduce((acc,v)=>acc+v,0)

export function selectedScope(model, opts) {
  const year = Number(opts.year)
  const month = opts.month === 'all' || opts.month == null ? 'all' : Number(opts.month)
  const isMonth = month !== 'all'
  const lastYear = Math.floor(model.meta.lastYm / 100)
  const filterSpec = opts.spec === 'all' || opts.spec == null ? null : model.meta.specs.indexOf(opts.spec)
  const lvl = opts.level === 'all' || opts.level == null ? null : Number(opts.level)
  const cities = opts.city === 'all' || opts.city == null ? null : opts.city === 'other'
    ? new Set(opts.otherCities ?? []) : new Set([Number(opts.city)])
  const allowed = c => {
    const [sp,l,city] = model.combos[c] ?? []
    return (filterSpec === null || sp === filterSpec) && (lvl === null || l === lvl) && (!cities || cities.has(city))
  }
  const inPeriod = ym => Math.floor(ym/100) === year && (month === 'all' || ym%100 === month) && ym <= model.meta.lastYm
  const actual = year < lastYear || (year === lastYear && (month === 'all' || month <= model.meta.lastYm % 100))
  const period = opts.period ?? (isMonth ? `${FULL[month-1]} ${year}` : String(year))
  const fdate = opts.dataDate || day(Math.min(model.meta.dataDate, Date.UTC(year,month==='all'?12:month,0)))
  const scope = opts.scope
  const total = opts.summary?.total
  if (!scope || !total || !model.meta || !Array.isArray(scope.planM)) throw new Error('В выбранном срезе нет данных для управленческого отчёта')
  const plan = isMonth ? scope.planM[month-1] : scope.planYear
  const fact = actual ? (isMonth ? scope.hiresM[month-1] : scope.factYear) : null
  const predicted = isMonth
    ? (actual ? fact : opts.summary?.forecastReady ? scope.fcM[month-1] : null)
    : year === lastYear && opts.summary?.isCurrentYear
      ? opts.summary.forecastReady ? scope.forecastYear : null
      : year < lastYear ? scope.factYear : null
  const isForecast = !isMonth && year === lastYear && opts.summary.isCurrentYear || isMonth && !actual
  const gap = fin(predicted) ? plan - predicted : null
  const groups = (filterSpec === null ? opts.summary.rows.filter(r=>!r.empty) : opts.summary.rows.filter(r=>r.name===opts.spec))
    .map(r=>({name:r.name,plan:isMonth?r.planM[month-1]:r.planYear,
      fact:isMonth?(actual?r.hiresM[month-1]:null):r.factYear,
      result:isMonth ? (actual?r.hiresM[month-1]:opts.summary.forecastReady?r.fcM[month-1]:null)
        : year===lastYear&&opts.summary.isCurrentYear ? opts.summary.forecastReady?r.forecastYear:null : r.factYear}))
  const stageRows = model.recruitmentPeriod.filter(r=>allowed(r.c)&&inPeriod(r.ym))
  const responses = sum(stageRows.map(r=>r.responses))
  const stageCounts = model.stages.map((s,i)=>sum(stageRows.map(r=>r.stage[i]||0)))
  const cohort = actual ? [{label:'Отклики',count:responses},...model.stages.map((s,i)=>({label:s.label,count:stageCounts[i]}))] : []
  const bySource = new Map()
  for(const r of model.recruitmentSources) {
    if (!allowed(r.c) || !inPeriod(r.ym)) continue
    bySource.set(r.source ?? 'Источник не указан', (bySource.get(r.source ?? 'Источник не указан')??0)+r.hires)
  }
  const totalSources = sum([...bySource.values()])
  const sources = [...bySource.entries()].map(([name,n])=>({name,n,part:totalSources?n/totalSources:null})).sort((a,b)=>b.n-a.n)
  let opened=0, closed=0
  for (let i=0;i<(model.profileRecords?.start?.length??0);i++) {
    const started=model.profileRecords.start[i]
    const d=new Date(started), ym=d.getUTCFullYear()*100+d.getUTCMonth()+1
    if (!allowed(model.profileRecords.c[i]) || !inPeriod(ym))continue
    opened++
    const end=model.profileRecords.end[i]
    if (fin(end)&&end<=model.meta.dataDate)closed++
  }
  // Следующий год показываем только для актуального годового отчёта.
  // Для старых периодов прогноз не реконструируем задним числом из будущих данных.
  let scenario = null
  const next=year+1
  if (!isMonth && year===lastYear && availableYears(model).includes(next)) {
    const o=computePlanningOverview(model,next, filterSpec === null?'all':filterSpec)
    if(o.ok){
      const details=o.details.filter(d=> (lvl===null || model.meta.levels[lvl]===d.level) &&
        (!cities||[...cities].some(i=>model.meta.cities[i]===d.city)))
      const months=Array.from({length:12},(_,i)=>({label:M[i],bud:0,dis:0}))
      const val={bud:0,dis:0,before:0}
      for(const d of details){
        const v=d.kind==='bud'?'bud':'dis', mo=new Date(d.needDate).getUTCMonth()
        months[mo][v]+=d.count
        val[v]+=d.count
        if(fin(d.openDate)&&new Date(d.openDate).getUTCFullYear()<next)val.before+=d.count
      }
      scenario={year:next,months,...val,p50:o.p50,notEstablished:true}
    }
  }
  return {
    year,month,period,fdate,sourceDate:day(model.meta.dataDate),lastYear,actual,plan,fact,predicted,isForecast,gap,
    groups,cohort,responses,stageCounts,totalSources,sources,opened,closed,scenario,
    staffing:scope.staffing,staffingDate:day(scope.staffingDate),p50:scope.closeDays,departures:actual?scope.leavPeriod:null,
    availableMonths:opts.summary.avail,months:opts.months,filters:opts.filters ?? [],
    forecastReady:opts.summary.forecastReady, totalPlanM:scope.planM, hiresM:scope.hiresM, fcM:scope.fcM
  }
}


