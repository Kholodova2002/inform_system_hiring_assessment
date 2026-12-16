// Прогноз фактических выходов: действующие кандидаты + будущие отклики.
// Важно: каждый запрос на подбор закрывается максимум одним внешним наймом.
// Статистические параметры рассчитываются только по сведениям, доступным на cutoff.
import { toDate, clean } from './csv-core.js'
import { snapshotCandidates } from './candidate-history.js'
const DAY = 86400000
const ymOf = (t) => new Date(t).getUTCFullYear() * 100 + new Date(t).getUTCMonth() + 1
const startOf = (ym) => Date.UTC(Math.floor(ym / 100), ym % 100 - 1, 1)
const endOf = (ym) => Date.UTC(Math.floor(ym / 100), ym % 100, 0)
const daysIn = (ym) => new Date(endOf(ym)).getUTCDate()
const shift = (ym, n) => {
  const d = new Date(startOf(ym)); d.setUTCMonth(d.getUTCMonth() + n)
  return ymOf(d.getTime())
}
const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n))

const STAGE_COLS = [
  'Дата отклика', 'Дата первичного отбора', 'Дата интервью с рекрутером',
  'Дата профессионального интервью', 'Дата проверки службой безопасности',
  'Дата предложения о работе', 'Дата принятия предложения', 'Дата выхода на работу'
]

export function largestRemainders(values, maximum = Infinity) {
  const safe = values.map(v => Math.max(0, Number.isFinite(v) ? v : 0))
  const amount = Math.max(0, Math.min(Number.isFinite(maximum) ? Math.floor(maximum) : Infinity, Math.round(safe.reduce((s,v) => s+v,0))))
  const weights = safe.reduce((s,v) => s+v,0)
  if (!weights || !Number.isFinite(amount)) return safe.map(() => 0)
  const raw = safe.map(v => v / weights * amount)
  const out = raw.map(Math.floor)
  const rest = amount - out.reduce((s,v)=>s+v,0)
  const order = raw.map((v,i)=>({i,f:v-Math.floor(v)})).sort((a,b)=>b.f-a.f||a.i-b.i)
  for(let i=0;i<rest;i++) out[order[i].i]++
  return out
}

export function normalizeFunnel(rows, comboOf) {
  return rows.map((r) => ({
    id: clean(r['Идентификатор отклика']), req: clean(r['Номер заявки']),
    pos: clean(r['Идентификатор штатной позиции']), c: comboOf(r),
    open: toDate(r['Дата открытия вакансии']),
    stages: STAGE_COLS.map(col => toDate(r[col])),
    status: clean(r['Результат']).toLowerCase()
  })).filter(x => x.req && Number.isFinite(x.stages[0]))
}
const reqKeys = (c, combos) => {
  const [s,l,ci] = combos[c]
  return [`any|${s}|${l}|${ci}`,`any|${s}|${l}`,`any|${s}`,'any']
}

// Статистика по ЗРЕЛЫМ историческим когортам (не менее 120 дней наблюдения).
// Она не использует состояния/даты кандидатов после контрольной даты.
export function candidateStatistics(candidates, { cutoff, combos, windowMonths = 36, minResponses = 300, maturityDays = 120 }) {
  const first = startOf(shift(ymOf(cutoff), -(windowMonths - 1)))
  const groups = new Map()
  const make = () => Array.from({length: 8}, () => ({n:0,hired:0,delay:[]}))
  for(const x of candidates){
    if(x.stages[0] < first || x.stages[0] > cutoff - maturityDays*DAY) continue
    const hired = Number.isFinite(x.stages[7]) && x.stages[7] <= cutoff
    for(const key of reqKeys(x.c,combos)){
      if(!groups.has(key)) groups.set(key,make())
      const stages=groups.get(key)
      for(let i=0;i<7;i++){
        const date=x.stages[i]
        if(!Number.isFinite(date)||date>cutoff - maturityDays*DAY) continue
        stages[i].n++
        if(hired && x.stages[7]>=date){
          stages[i].hired++
          stages[i].delay.push(Math.round((x.stages[7]-date)/DAY))
        }
      }
    }
  }
  for(const st of groups.values()) for(const g of st) g.delay.sort((a,b)=>a-b)
  const get = (c, stage) => {
    const keys = reqKeys(c,combos)
    const min = stage >= 4 ? 25 : minResponses
    const pick = keys.find(k=>groups.get(k)?.[stage]?.n>=min) ?? keys.at(-1)
    const g = groups.get(pick)?.[stage]
    if(!g?.n || !g.delay.length) return null
    return {...g, p:g.hired/g.n, source:pick}
  }
  return {get,groups, first}
}

function cdf(sorted,d){
  if(!sorted.length||d<0) return 0
  let lo=0, hi=sorted.length
  while(lo<hi){const mid=(lo+hi)>>1; if(sorted[mid]<=d)lo=mid+1;else hi=mid}
  return lo/sorted.length
}

// Вероятность выхода до horizon при условии, что кандидат ещё «в работе» на cutoff.
export function candidateHorizonChance(stat, stageDate, cutoff, horizon){
  if(!stat || stageDate>cutoff || horizon<=cutoff) return 0
  const elapsed=Math.max(0,Math.floor((cutoff-stageDate)/DAY))
  const t=Math.floor((horizon-stageDate)/DAY)
  const past=cdf(stat.delay,elapsed)
  const next=cdf(stat.delay,t)
  const denom=1-stat.p*past
  return denom>1e-8 ? clamp(stat.p*Math.max(0,next-past)/denom) : 0
}

// Активность заявки в историческом месяце; нужда в будущих данных отсутствует.
export function applicantRateByMonth(candidates, cutoff, windowMonths){
  const from=startOf(shift(ymOf(cutoff),-(windowMonths-1)))
  const reqs=new Map(), counts=new Map()
  for(const x of candidates){
    const app=x.stages[0]
    if(app>cutoff)continue
    if(app>=from){const ym=ymOf(app);counts.set(ym,(counts.get(ym)??0)+1)}
    if(!reqs.has(x.req)) reqs.set(x.req,{open:x.open,end:NaN})
    const r=reqs.get(x.req)
    if(Number.isFinite(x.open))r.open=Number.isFinite(r.open)?Math.min(r.open,x.open):x.open
    if(Number.isFinite(x.stages[7]) && x.stages[7]<=cutoff)
      r.end=Number.isFinite(r.end)?Math.min(r.end,x.stages[7]):x.stages[7]
  }
  const exposure=new Map()
  for(const r of reqs.values()){
    if(!Number.isFinite(r.open)) continue
    for(let m=shift(ymOf(from),0); startOf(m)<=cutoff; m=shift(m,1)){
      if(r.open<=endOf(m) && (!Number.isFinite(r.end)||r.end>=startOf(m)))
        exposure.set(m,(exposure.get(m)??0)+1)
    }
  }
  const rates=[]
  for(const [ym,n] of counts){const req=exposure.get(ym)||0;if(req>0) rates.push({ym, rate:n/req, month:ym%100})}
  const global=rates.length?rates.reduce((s,x)=>s+x.rate,0)/rates.length:0
  return {global, forMonth: m=>{
    const same=rates.filter(x=>x.month===m%100)
    return same.length ? same.reduce((s,x)=>s+x.rate,0)/same.length : global
  },rates}
}

// Главная функция. vacancySlots — открытые на cutoff заявки (часть с кандидатами),
// свободные позиции без заявки и запланированные в будущем новые заявки.
// Сезонное распределение итога по месяцам (добавлено по результатам
// ретроспективной проверки прогноза, п. 3.3 ВКР). Итог по каждому профилю,
// полученный воронко-временной моделью, сохраняется; меняется только раскладка
// по оставшимся месяцам года: пропорционально среднему числу наймов в том же
// календарном месяце за предыдущие годы (профиль по компании в целом).
// Целые значения: помесячные итоги по компании — методом наибольших остатков,
// затем распределение по профилям с сохранением итога каждого профиля.
export function distributeBySeason(assigned, futureYms, monthlyProfile){
  const w=futureYms.map(ym=>Math.max(0,monthlyProfile?.[(ym%100)-1]??0))
  const wSum=w.reduce((s,v)=>s+v,0)
  const totals=assigned.map(row=>row.reduce((s,v)=>s+v,0))
  const total=totals.reduce((s,v)=>s+v,0)
  if(!wSum||!total) return {assigned, applied:false}
  const monthTargets=largestRemainders(w.map(v=>v/wSum*total),total)
  const remaining=[...totals]
  const out=assigned.map(()=>futureYms.map(()=>0))
  for(let j=0;j<futureYms.length;j++){
    if(j===futureYms.length-1){
      for(let i=0;i<remaining.length;i++){out[i][j]=remaining[i];remaining[i]=0}
      break
    }
    const restW=w.slice(j).reduce((s,v)=>s+v,0)
    const weights=remaining.map(r=>restW>0? r*w[j]/restW : 0)
    let want=Math.min(monthTargets[j],remaining.reduce((s,v)=>s+v,0))
    while(want>0){
      const cand=weights.map((v,i)=>remaining[i]>0?v:0)
      if(!cand.some(v=>v>0)) break
      const prop=largestRemainders(cand,want)
      let got=0
      for(let i=0;i<prop.length;i++){const n=Math.min(prop[i],remaining[i]);out[i][j]+=n;remaining[i]-=n;got+=n}
      if(!got) break
      want-=got
    }
  }
  return {assigned:out, applied:true}
}

export function forecastHires({rows, combos, comboOf, cutoff, lastYm, futureYms,
  vacancySlots, availableByCombo, maxTotal, statusHistory=[], windowMonths=36, minResponses=300,
  monthlyProfile=null}) {
  if(!futureYms.length) return {ready:false, months:[], method:{reason:'Нет будущих месяцев'}}
  const candidates=snapshotCandidates(normalizeFunnel(rows,comboOf),statusHistory,cutoff)
  const stats=candidateStatistics(candidates,{cutoff,combos,windowMonths,minResponses})
  const appRate=applicantRateByMonth(candidates,cutoff,windowMonths)
  const byReq=new Map()
  for(const x of candidates){
    if(x.stages[0]>cutoff || !x.req)continue
    if(!byReq.has(x.req))byReq.set(x.req,[])
    byReq.get(x.req).push(x)
  }
  const rateForApp=stats.get(vacancySlots[0]?.c??0,0)
  if(!rateForApp || !appRate.global) return {ready:false,months:[],method:{reason:'Недостаточно истории откликов и наймов'}}
  const outcomes=new Map()
  const activeExpected=futureYms.map(()=>0), scheduledExpected=futureYms.map(()=>0)
  const getStage=x=>{
    let st=0
    for(let i=1;i<7;i++)if(Number.isFinite(x.stages[i])&&x.stages[i]<=cutoff)st=i
    return st
  }
  for(const req of vacancySlots){
    const current=(byReq.get(req.req)??[]).filter(x=>x.status==='в работе' && x.stages[0]<=cutoff)
    const horizons=futureYms.map(endOf)
    const currentCum=horizons.map(end=>{
      let remaining=1
      for(const x of current){
        const st=getStage(x)
        const g=stats.get(x.c,st)
        const p=candidateHorizonChance(g,x.stages[st],cutoff,end)
        remaining*=1-p
      }
      return 1-remaining
    })
    // Интегрируем потенциальные новые отклики по дням (не приписываем им
    // мгновенное появление и найм в начале месяца).
    const newCum=horizons.map(end=>{
      let expectedSuccesses=0
      for(const ym of futureYms){
        const start=Math.max(startOf(ym), req.open, cutoff+DAY)
        const stop=Math.min(endOf(ym),end)
        if(start>stop)continue
        const daily=appRate.forMonth(ym)/daysIn(ym)
        const g=stats.get(req.c,0)
        if(!g)continue
        for(let t=start;t<=stop;t+=DAY){
          const maxDelay=Math.floor((end-t)/DAY)
          expectedSuccesses+=daily*g.p*cdf(g.delay,maxDelay)
        }
      }
      return 1-Math.exp(-Math.max(0,expectedSuccesses))
    })
    const cum=horizons.map((_,i)=>clamp(1-(1-currentCum[i])*(1-newCum[i])))
    const expected=cum.map((v,i)=>Math.max(0,v-(i?cum[i-1]:0)))
    for(let i=0;i<futureYms.length;i++){
      if(req.req)activeExpected[i]+=expected[i]; else scheduledExpected[i]+=expected[i]
      const key=req.c+'|'+futureYms[i]
      outcomes.set(key,(outcomes.get(key)??0)+expected[i])
    }
  }
  // Сначала ограничиваем каждым профилем, затем всей потребностью; округляем
  // по методу наибольших остатков, чтобы сумма по срезам была строго согласована.
  const perCombo=new Map()
  for(const [key,amount] of outcomes){
    const [c,ym]=key.split('|').map(Number)
    if(!perCombo.has(c))perCombo.set(c,futureYms.map(()=>0))
    perCombo.get(c)[futureYms.indexOf(ym)]+=amount
  }
  const comboEntries=[]
  for(const [c,vals] of [...perCombo].sort((a,b)=>a[0]-b[0])){
    const cap=Math.max(0,Math.floor(availableByCombo.get(c)??0))
    const sum=vals.reduce((s,v)=>s+v,0)
    const scale=sum>0?Math.min(1,cap/sum):0
    comboEntries.push({c,values:vals.map(v=>v*scale),cap})
  }
  // Глобальные месячные суммы округляются ПЕРВЫМИ. Иначе округление маленьких
  // прогнозов каждого профиля по отдельности искусственно переносит наймы
  // из декабря в ноябрь.
  const monthlyExpected=futureYms.map((_,j)=>comboEntries.reduce((s,e)=>s+e.values[j],0))
  const targets=largestRemainders(monthlyExpected,maxTotal)
  const assigned=comboEntries.map(()=>futureYms.map(()=>0))
  const remainingCaps=comboEntries.map(e=>e.cap)
  const allocateExact=(weights,target)=>{
    const all=weights.reduce((s,v)=>s+v,0)
    if(!all||!target) return weights.map(()=>0)
    const raw=weights.map(v=>v/all*target), ans=raw.map(Math.floor)
    const seq=raw.map((v,i)=>({i,frac:v-Math.floor(v)})).sort((a,b)=>b.frac-a.frac||a.i-b.i)
    const rest=target-ans.reduce((s,v)=>s+v,0)
    for(let k=0;k<rest;k++)ans[seq[k].i]++
    return ans
  }
  for(let j=0;j<futureYms.length;j++){
    let want=targets[j]
    while(want>0){
      const weights=comboEntries.map((e,i)=>remainingCaps[i]>0?e.values[j]:0)
      if(!weights.some(v=>v>0))break
      const propose=allocateExact(weights,want)
      let gained=0
      for(let i=0;i<comboEntries.length;i++){
        const n=Math.min(propose[i],remainingCaps[i])
        assigned[i][j]+=n;remainingCaps[i]-=n;gained+=n
      }
      if(!gained)break
      want-=gained
    }
  }
  // Помесячная раскладка итога по сезонному профилю наймов
  const season=monthlyProfile ? distributeBySeason(assigned,futureYms,monthlyProfile) : {assigned,applied:false}
  const finalAssigned=season.assigned
  const months=[]
  for(let i=0;i<comboEntries.length;i++){
    for(let j=0;j<futureYms.length;j++)if(finalAssigned[i][j]){
      months.push({ym:futureYms[j],c:comboEntries[i].c,hires:finalAssigned[i][j],expected:Math.round(comboEntries[i].values[j]*10000)/10000})
    }
  }
  return {ready:true,months,method:{activeRequisitions:vacancySlots.filter(s=>s.req).length,
    scheduledRequisitions:vacancySlots.filter(s=>!s.req).length,
    activeCandidates:vacancySlots.reduce((n,s)=>n+(byReq.get(s.req)??[]).filter(x=>x.status==='в работе').length,0),
    applicationsPerOpenReqMonth:Math.round(appRate.global*100)/100,
    historicalCandidates:stats.groups.get('any')?.[0]?.n??0,
    historicalHires:stats.groups.get('any')?.[0]?.hired??0,
    expectedBeforeCaps:Math.round([...outcomes.values()].reduce((s,v)=>s+v,0)*100)/100,
    expectedActiveByMonth:activeExpected.map(v=>Math.round(v*100)/100),
    expectedScheduledByMonth:scheduledExpected.map(v=>Math.round(v*100)/100),
    forecastHires:months.reduce((s,r)=>s+r.hires,0),
    capacity:Math.max(0,maxTotal),
    seasonalDistribution:season.applied,
    monthlyProfile:season.applied?monthlyProfile.map(v=>Math.round(v*100)/100):null,
    method:'Этапная конверсия и время до выхода по зрелым историческим когортам; новые отклики/открытую заявку; не более одного найма на заявку'
  }}
}
