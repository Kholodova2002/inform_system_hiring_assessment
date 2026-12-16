// Один слайд — одна функция: редактируются только фигурные объекты исходного PPTX.
// Не изменять их ID, координаты и стили без обновления пользовательского шаблона.
import { putText, putBox, setShapeColor, removeShapes, line, point } from './pptx-template-xml.js'

const FULL = ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь']
const GEN = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря']
const fin = v => typeof v === 'number' && Number.isFinite(v)
const nr = (v, d=0) => fin(v) ? v.toLocaleString('ru-RU',{minimumFractionDigits:d,maximumFractionDigits:d}) : '—'
const pct = (v,d=1) => fin(v) ? `${nr(v,d)}%` : '—'
const signed = n => !fin(n) ? '—' : `${n>0?'+':n<0?'−':''}${nr(Math.abs(n))}`

export function presentationFooter(d) {return `ДЕМОНСТРАЦИОННЫЕ СИНТЕТИЧЕСКИЕ ДАННЫЕ  ·  СРЕЗ ${d.fdate}`}
function isoText(d) {
  const [dd,mm,yyyy]=d.fdate.split('.')
  const monthName=GEN[Number(mm)-1]
  return `${Number(dd)} ${monthName} ${yyyy} года`
}
function fullRange(d, model) {
  if (d.month!=='all') return `${FULL[d.month-1]} ${d.year}`
  if (d.year===d.lastYear) return `январь—${FULL[model.meta.lastYm%100-1]} ${d.year}`
  return `${d.year} год`
}
function monthCover(d,model) {
  if(d.month!=='all') return `${FULL[d.month-1].toUpperCase()} ${d.year}`
  if(d.year===d.lastYear) return `ЯНВАРЬ — ${FULL[model.meta.lastYm%100-1].toUpperCase()} ${d.year}`
  return `${d.year} ГОД`
}
function cumulative(values){let t=0;return values.map(v=>(t+=Number(v)||0))}
function numeric(v) {return fin(v)?nr(v):'—'}
function ratioValue(a,b) {return fin(a)&&fin(b)&&b>0?a/b*100:null}
function deficitVal(a,b) {return fin(a)&&fin(b)?a-b:null}
function lineShapeIds(i) {return {plan:19+i*2,results:20+i*2}}
function pointShapeIds(i) {return {plan:41+i*3,results:42+i*3}}
function pickStep(maxValue) {
  if (maxValue<=0)return 1
  const raw=maxValue/3.3
  const pow=Math.pow(10,Math.floor(Math.log10(raw)))
  for (const n of [1,1.2,1.5,2,2.5,3,4,5,6,8,10]) if(pow*n>=raw) return pow*n
  return pow*10
}

export function renderCover(context) {
  const {d,model,slides,source,put} = context
  // 1. Cover: same text box and exact logo image from the PPTX.
  source[slides[0]]=putText(source[slides[0]],14,null,['Оценка количества наймов',monthCover(d,model)])
  put(1,19,`Данные на ${isoText(d)}  •  Синтетический набор ИС`)
}

export function renderOverview(context) {
  const {d,model,put,width} = context
  // 2. KPIs and progress bar: retain all cards, font weights and colors.
  const r=ratioValue(d.predicted,d.plan)
  put(2,2,d.month==='all'?`Найм в ${d.year} году: главное`:`Найм за ${FULL[d.month-1]} ${d.year}: главное`)
  put(2,7,d.month==='all'?'Годовой план':'План периода');put(2,8,numeric(d.plan))
  put(2,12,!d.actual?'Факт недоступен':d.month==='all'?`Факт за ${d.year===d.lastYear?model.meta.lastYm%100:12} месяцев`:'Факт за месяц')
  put(2,13,numeric(d.fact));put(2,14,d.month==='all'?`январь — ${FULL[d.year===d.lastYear ? model.meta.lastYm%100-1 : 11]}`:FULL[d.month-1])
  put(2,17,d.isForecast?(d.month==='all'?'Прогноз на 31.12':'Прогноз месяца'):'Итог периода')
  put(2,18,numeric(d.predicted));put(2,19,d.isForecast?'факт + оценка':'фактический результат')
  put(2,22,d.isForecast?'Прогноз выполнения':'Выполнение плана')
  put(2,23,pct(r,1));put(2,24,d.month==='all'?'от годового плана':'от плана периода')
  const delta=deficitVal(d.predicted,d.plan)
  put(2,26,d.isForecast?'Ожидаемый дефицит наймов':'Отклонение от плана')
  put(2,27,numeric(delta===null?null:delta).replace(/^-/, '−'))
  put(2,31,`${d.isForecast?'Прогноз':'Результат'} ${numeric(d.predicted)} / ${numeric(d.plan)}`)
  put(2,32,fin(r)?`${nr(Math.round(r))}% ${d.month==='all'?'годового плана':'плана периода'}`:'Данных для расчёта недостаточно')
  width(2,30,fin(r)?5.59*Math.min(1,Math.max(0,r/100)):0)
  put(2,35,!fin(d.predicted)?'Прогноз недоступен: проверьте полноту данных воронки.':d.gap>0?
    `Ожидаемый недобор ${numeric(d.gap)} наймов. Проверьте сроки и направления подбора.`:
    'План выполняется. Контролируйте риски и распределение по направлениям.')
}

export function renderDynamics(context) {
  const {d,model,slides,source,put} = context
  // 3. Cumulative series: redraw only connectors/markers, with original grid and legends.
  {
    const selected = d.month==='all'?null:d.month-1
    put(3,6,selected===null?`Накопительный итог, человек • ${d.year} год`:`План и результат за ${FULL[selected]} ${d.year}, человек`)
    const planCum=cumulative(d.totalPlanM)
    const close=d.year===d.lastYear?model.meta.lastYm%100:12
    // In a historical year the series is actual only; in the current year it transitions to forecast.
    const result=selected!==null ? d.hiresM.map((v,i)=>v+(d.forecastReady?d.fcM[i]:0)) :
      d.hiresM.map((v,i)=>v+(d.forecastReady&&i>=close?d.fcM[i]:0))
    const resultPlot=selected===null?cumulative(result):result
    const planPlot=selected===null?planCum:d.totalPlanM
    const max=Math.max(1,...planPlot,...resultPlot)
    const step=pickStep(max),y=v=>5.85-1.09*v/step
    for(let i=0;i<4;i++)put(3,[12,14,16,18][i],numeric(step*i))
    let xml=source[slides[2]], removals=[]
    for(let i=0;i<12;i++){
      const x=1.73+i*(10.29/11)
      const p=planPlot[i],v=resultPlot[i]
      const pid=pointShapeIds(i)
      const keep=(selected===null || selected===i)
      if(!keep){removals.push(pid.plan,pid.results);continue}
      if(fin(p))xml=point(xml,pid.plan,x,y(p),.10)
      else removals.push(pid.plan)
      if(fin(v))xml=point(xml,pid.results,x,y(v),.11)
      else removals.push(pid.results)
    }
    for(let i=0;i<11;i++){
      const ids=lineShapeIds(i), x1=1.73+i*(10.29/11),x2=1.73+(i+1)*(10.29/11)
      if(selected!==null){removals.push(ids.plan,ids.results);continue}
      xml=line(xml,ids.plan,x1,y(planPlot[i]),x2,y(planPlot[i+1]))
      if(fin(resultPlot[i])&&fin(resultPlot[i+1])) xml=line(xml,ids.results,x1,y(resultPlot[i]),x2,y(resultPlot[i+1]))
      else removals.push(ids.results)
    }
    if(selected!==null || close===12) removals.push(77) // forecast boundary not applicable
    if(selected!==null || close===12) removals.push(84,85) // forecast legend
    source[slides[2]]=removeShapes(xml,removals)
    for (let i=0;i<12;i++) {
      const marker=pointShapeIds(i).results
      const resultColor=selected!==null ? (d.isForecast?'2A568A':'26793B') : i<close?'26793B':'2A568A'
      source[slides[2]]=setShapeColor(source[slides[2]],marker,resultColor)
      if(i<11)source[slides[2]]=setShapeColor(source[slides[2]],lineShapeIds(i).results,(i+1)<close?'26793B':'2A568A')
    }
    put(3,78,numeric(selected===null?planPlot[11]:planPlot[selected]))
    put(3,79,numeric(selected===null?resultPlot[11]:resultPlot[selected]))
    const key=slides[2]
    source[key]=putBox(source[key],78,11.95,Math.max(1.7,y(selected===null?planPlot[11]:planPlot[selected])-.27),.60,.25)
    source[key]=putBox(source[key],79,11.95,Math.max(1.7,y(selected===null?resultPlot[11]:resultPlot[selected])-.09),.60,.25)
    if(selected!==null){
      for(let i=0;i<12;i++) if(i!==selected) put(3,43+i*3,'')
      put(3,81,'План выбранного месяца');put(3,83,d.isForecast?'Прогноз месяца':'Фактические приёмы')
    }
  }
}

export function renderSpecializations(context) {
  const {d,put,width} = context
  // 4. Rows and horizontal bars with exact locations from the corrected layout.
  {
    const rows=[...d.groups].filter(g=>(g.plan||0)>0 || (g.result||0)>0)
    const preferred=['Проектирование','Технология','Управление проектами','Инженерные изыскания','Вспомогательные функции','Корпоративные функции']
    rows.sort((a,b)=>{
      const ai=preferred.findIndex(x=>a.name.startsWith(x)),bi=preferred.findIndex(x=>b.name.startsWith(x))
      if(ai>=0&&bi>=0)return ai-bi
      if(ai>=0)return -1
      if(bi>=0)return 1
      return a.name.localeCompare(b.name,'ru')
    })
    put(4,6,d.month==='all'?`Годовой план и ${d.isForecast?'прогноз':'итог'} наймов по специализациям, человек`:
      `План и ${d.isForecast?'прогноз':'итог'} за ${FULL[d.month-1]} ${d.year}, человек`)
    put(4,10,d.isForecast?'прогноз':'итог')
    const top=Math.max(1,...rows.map(g=>Math.max(g.plan||0,g.result||0)))
    // Last column of the user PPTX is captioned 'Выполнение плана,%', but contains
    // numerical deficits (e.g. −29); correct its VALUES to percentages, keeping the caption.
    for(let i=0;i<6;i++){
      const g=rows[i]
      const textIds=[[12,16,17,18,57],[19,23,24,25,58],[26,30,31,32,59],[33,37,38,39,60],[40,44,45,46,61],[47,51,52,53,62]][i]
      const barIds=[[14,15],[21,22],[28,29],[35,36],[42,43],[49,50]][i]
      const name=g ? (g.name==='Инженерные изыскания'?'Инженерные изыскания и научное сопровождение':g.name) : ''
      put(4,textIds[0],name)
      put(4,textIds[1],g?numeric(g.plan):'')
      put(4,textIds[2],g?numeric(g.result):'')
      put(4,textIds[3],g&&fin(g.result)?signed(g.result-g.plan):'')
      put(4,textIds[4],g&&fin(g.result)?pct(ratioValue(g.result,g.plan),1):'')
      width(4,barIds[0],g?5.20*Math.max(0,g.plan)/top:0)
      width(4,barIds[1],g&&fin(g.result)?5.20*Math.max(0,g.result)/top:0)
    }
  }
}

export function renderFunnel(context) {
  const {d,put,box} = context
  // 5. Eight original funnel blocks, adjusted in place.
  {
    put(5,3,d.month==='all'?`Воронка кандидатов: когорта откликов ${d.year}`:`Воронка кандидатов: ${FULL[d.month-1]} ${d.year}`)
    const all=[{label:'Отклики',count:d.responses},...d.cohort.slice(1)]
    const baseId=[48,54,60,66,72,78,84,90]
    for(let i=0;i<8;i++){
      const item=all[i],n=item?.count
      put(5,baseId[i]+1,item?(['Отклики','Первичный отбор','Интервью рекрутера','Интервью руководителя','Проверка СБ','Предложение','Принятие предложения','Выход на работу'][i]):'')
      put(5,baseId[i]+2,item?numeric(n):'')
      put(5,baseId[i]+3,item?pct(ratioValue(n,d.responses),2):'')
      if(item){
        const h=.64*Math.max(0,n)/(Math.max(1,d.responses))
        const px=1.62+i*(9.69/7)
        box(5,baseId[i]+4,px,5.10-h,.76,h)
      }
    }
    put(5,46,d.responses?`Сквозная конверсия когорты: ${numeric(d.stageCounts.at(-1))} / ${numeric(d.responses)} = ${pct(ratioValue(d.stageCounts.at(-1),d.responses),2)}`:'Нет откликов в выбранном периоде')
  }
}

export function renderHiringSources(context) {
  const {d,model,put,width} = context
  // 6. Original 3 horizontal source bars plus 'ИТОГО'.
  {
    put(6,6,`Календарные приёмы на работу за ${fullRange(d,model)}`)
    const src=[...d.sources]
    const shown=src.slice(0,3)
    if(src.length>3){
      const other=src.slice(2).reduce((a,r)=>a+r.n,0)
      shown[2]={name:'Прочие источники',n:other,part:d.totalSources?other/d.totalSources:null}
    }
    const nameIds=[9,14,19],countIds=[12,17,22],pcIds=[13,18,23],barIds=[11,16,21]
    for(let i=0;i<3;i++){
      const item=shown[i]
      put(6,nameIds[i],item?item.name:'')
      put(6,countIds[i],item?numeric(item.n):'')
      put(6,pcIds[i],item?pct(item.part*100,1):'')
      width(6,barIds[i],item&&d.totalSources>0?8.7*item.n/d.totalSources:0)
    }
    put(6,28,numeric(d.totalSources))
  }
}

export function renderStaffing(context) {
  const {d,model,put} = context
  // 7. Original four horizontal KPI blocks.
  {
    put(7,32,pct(d.staffing,1))
    put(7,33,`По фактической численности на ${d.staffingDate}.`)
    put(7,37,fin(d.p50)?`${numeric(d.p50)} ${d.p50===1?'день':'дня'}`:'—')
    put(7,42,d.opened?pct(100*d.closed/d.opened,1):'—')
    put(7,43,`${numeric(d.closed)} закрыто из ${numeric(d.opened)} открытых заявок.`)
    put(7,47,numeric(d.departures))
    put(7,48,`Кадровые события увольнения, ${fullRange(d,model).replace(/ \d{4}( год)?$/,'')}.`)
  }
}

export function renderScenario(context) {
  const {d,slides,source,put,box} = context
  // 8. Scenario, with original stacked monthly columns and card layout.
  {
    const o=d.scenario
    put(8,3,o?`Сценарий ${o.year}: потребность в найме`:'Сценарий: потребность в найме')
    put(8,8,o?'Оценочная потребность, а не подтверждённый фактический найм':
      'Для выбранного периода сценарий следующего года не рассчитывается')
    put(8,12,o?numeric(o.bud+o.dis):'—')
    put(8,17,o?numeric(o.bud):'—')
    put(8,22,o?numeric(o.dis):'—')
    put(8,26,o?`Запуск до ${o.year} года`:'Запуск до следующего года')
    put(8,27,o?numeric(o.before):'—')
    put(8,82,o?`Оценка по KM P50: ${numeric(o.p50)} дней`:'Нет сценарной оценки')
    const max=o?Math.max(1,...o.months.map(m=>m.bud+m.dis)):1
    for(let i=0;i<12;i++){
      const m=o?.months[i]
      const total=m?m.bud+m.dis:0
      const totalH=total/max*1.65
      const budH=total?totalH*m.bud/total:0
      const disH=Math.max(0,totalH-budH)
      const x=1.71+i*(9.53/11), bottom=5.89
      box(8,29+i*4,x,bottom-totalH,.45,budH)
      box(8,30+i*4,x,bottom-disH,.45,disH)
      put(8,31+i*4,m?numeric(total):'')
      const y=bottom-totalH-.28
      const key=slides[7]
      source[key]=putBox(source[key],31+i*4,1.67+i*(9.53/11),Math.max(3.4,y),.54,.24)
    }
  }
}

export function renderRecommendations(context) {
  const {d,put} = context
  // 9. The corrected file deliberately has six 'Текст' placeholders. Replace only
  // their CONTENT with live conclusions; keep original text boxes and font styles.
  {
    const worst=d.groups.filter(g=>fin(g.result)).sort((a,b)=>(b.plan-b.result)-(a.plan-a.result))[0]
    const notes=[
      ['Проверить риск невыполнения плана',fin(d.predicted)?
        `${d.isForecast?'Прогноз':'Результат'} ${numeric(d.predicted)} против плана ${numeric(d.plan)}; отклонение ${numeric(d.predicted-d.plan)} наймов.`:
        'Для оценки выполнения необходимы подтверждённые данные.'],
      ['Приоритизировать специализации',worst&&worst.plan>worst.result?
        `Наибольший ожидаемый недобор: ${worst.name}, ${numeric(worst.plan-worst.result)} наймов.`:
        'Существенный дефицит по доступным направлениям не выявлен.'],
      ['Оценить ранний запуск заявок',d.scenario?
        `В сценарии ${d.scenario.year} года ${numeric(d.scenario.before)} позиций рекомендовано открыть до начала года.`:
        'Для выбранного периода сценарий следующего года не рассчитывается.']
    ]
    for(let i=0;i<3;i++){
      put(9,[10,15,20][i],notes[i][0])
      put(9,[11,16,21][i],notes[i][1])
    }
  }
}
