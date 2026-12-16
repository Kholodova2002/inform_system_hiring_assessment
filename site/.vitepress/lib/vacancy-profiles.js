// Таблица профилей «Функциональный блок × уровень × город».
// Показатель факта не подменяется расширенной выборкой: уровень происхождения
// P50/P80 показывается явно для каждой строки.
import { kaplanMeier, quantile } from './survival.js'
import { keyChain, sourceLabel } from './start.js'
const DAY=86400000
const norm = x=>String(x??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU')

function estimate(items, end) {
  let closed=0
  const samples=[]
  for(const x of items) {
    const done=Number.isFinite(x.end) && x.end<=end
    const days=Math.round(((done?x.end:end)-x.start)/DAY)
    if(days<0)continue
    samples.push({d:days,obs:done})
    if(done)closed++
  }
  const curve=kaplanMeier(samples)
  const p50=quantile(curve,.5),p80=quantile(curve,.8)
  return {
    opened:samples.length,closed,censored:samples.length-closed,
    p50:Number.isFinite(p50)?Math.round(p50):null,
    p80:Number.isFinite(p80)?Math.round(p80):null
  }
}

export function buildVacancyProfiles(model, filters={}) {
  if(!model?.ok || !model.profileRecords?.start || !model.combos) return {ok:false,reason:'Нет данных о заявках'}
  const months=Number(filters.windowMonths ?? model.meta.windowMonths ?? 36)
  if(!Number.isInteger(months)||months<1||months>60)return {ok:false,reason:'Некорректный период наблюдений'}
  const end=model.meta.dataDate
  const d=new Date(end)
  const from=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()-months+1,1)
  const groups=new Map(), exact=new Map()
  const all=[]
  const add=(map,key,item)=>{
    if(!map.has(key))map.set(key,[])
    map.get(key).push(item)
  }
  for(let i=0;i<model.profileRecords.start.length;i++){
    const start=model.profileRecords.start[i]
    if(!Number.isFinite(start)||start<from||start>end)continue
    const c=model.profileRecords.c[i], [spec,level,city]=model.combos[c]??[]
    if(spec==null)continue
    const item={ start,end:model.profileRecords.end[i],c,
      block:model.profileRecords.block[i]||'Блок не указан',title:model.profileRecords.title[i]||'Должность не указана',
      spec,level,city }
    all.push(item)
    const exactKey=JSON.stringify([item.block,level,city])
    add(exact,exactKey,item)
    for(const key of keyChain(spec,level,city)) add(groups,key,item)
  }
  const cache=new Map()
  const stats=(key,values)=>{
    if(!cache.has(key))cache.set(key,estimate(values,end))
    return cache.get(key)
  }
  const minObs=model.meta.minObs??30
  const records=[]
  for(const [key,values] of exact) {
    const ref=values[0]
    const own=stats('block:'+key,values)
    let source='Функциональный блок × уровень × город'
    let adopted=own
    let usedOwn=true
    if(own.closed < minObs || own.p50===null) {
      usedOwn=false
      const chain=keyChain(ref.spec,ref.level,ref.city)
      let picked=null
      for(const k of chain) {
        const items=groups.get(k)
        if(!items)continue
        const aggregate=stats('group:'+k,items)
        if(aggregate.closed>=minObs && aggregate.p50!==null) {picked={key:k,value:aggregate};break}
      }
      if(!picked && groups.has('any'))picked={key:'any',value:stats('group:any',groups.get('any'))}
      if(picked) {source=sourceLabel(picked.key);adopted=picked.value}
      else {source='Нет достоверной выборки';adopted={p50:null,p80:null,closed:0,censored:0}}
    }
    const titles=[...new Set(values.map(v=>v.title))].sort((a,b)=>a.localeCompare(b,'ru'))
    records.push({
      key,block:ref.block,spec:ref.spec,level:ref.level,city:ref.city,
      specialization:model.meta.specs[ref.spec],levelName:model.meta.levels[ref.level],cityName:model.meta.cities[ref.city],
      opened:own.opened,closed:own.closed,censored:own.censored,p50:adopted.p50,p80:adopted.p80,
      source,sourceClosed:adopted.closed,sourceCensored:adopted.censored,usedOwn,titles,
      thresholdMet:adopted.closed>=minObs
    })
  }
  records.sort((a,b)=>b.opened-a.opened || a.block.localeCompare(b.block,'ru'))
  const spec=filters.spec??'all',level=filters.level??'all',city=filters.city??'all'
  const search=norm(filters.search)
  const visible=records.filter(row=>
    (spec==='all'||row.spec===Number(spec)) &&
    (level==='all'||row.level===Number(level)) &&
    (city==='all'||row.city===Number(city)) &&
    (!search||norm(row.block).includes(search)||norm(row.specialization).includes(search)||
      row.titles.some(title=>norm(title).includes(search)))
  )
  return {
    ok:true,rows:visible,allRows:records.length,windowMonths:months,from,end,minObs,
    summary:{opened:visible.reduce((n,r)=>n+r.opened,0),closed:visible.reduce((n,r)=>n+r.closed,0),
      censored:visible.reduce((n,r)=>n+r.censored,0),inherited:visible.filter(r=>!r.usedOwn).length},
  }
}
