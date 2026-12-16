// Воронка по когортам ДАТ ОТКЛИКОВ; источники — по ДАТАМ ВЫХОДА на работу.
const sum = (values) => values.reduce((a,v)=>a+v,0)
export function funnelReport(model,filters={}) {
  if(!model?.ok || !model.recruitmentPeriod || !model.recruitmentSources) return {ok:false,reason:'Нет данных воронки'}
  const last=model.meta.lastYm, lastYear=Math.floor(last/100)
  const year=Number(filters.year??lastYear)
  const month=filters.month==null || filters.month==='all'?'all':Number(filters.month)
  if(!Number.isInteger(year)||year>lastYear||year<Math.floor(model.meta.firstYm/100)||month!=='all'&&(!Number.isInteger(month)||month<1||month>12))return{ok:false,reason:'Недоступный период'}
  const allowed=c=> {
    const [s,l,city]=model.combos[c]??[]
    return (filters.spec==null||filters.spec==='all'||s===Number(filters.spec)) &&
      (filters.level==null||filters.level==='all'||l===Number(filters.level)) &&
      (filters.city==null||filters.city==='all'||city===Number(filters.city))
  }
  const inPeriod=x=>Math.floor(x/100)===year&&(month==='all'||x%100===month)&&x<=last
  const stageRows=model.recruitmentPeriod.filter(x=>inPeriod(x.ym)&&allowed(x.c))
  const responses=sum(stageRows.map(x=>x.responses))
  const stages=model.stages.map((step,i)=>{
    const count=sum(stageRows.map(x=>x.stage[i]??0))
    const base=i?sum(stageRows.map(x=>x.stage[i-1]??0)):responses
    return {key:step.key,label:step.label,count,base,rate:base?count/base:null,overall:responses?count/responses:null}
  })
  const bySource=new Map()
  for(const x of model.recruitmentSources) {
    if(!inPeriod(x.ym)||!allowed(x.c))continue
    const key=x.source||'Не указан'
    bySource.set(key,(bySource.get(key)??0)+x.hires)
  }
  const totalHires=sum([...bySource.values()])
  const sources=[...bySource].map(([name,hires])=>({name,hires,share:totalHires?hires/totalHires:null})).sort((a,b)=>b.hires-a.hires||a.name.localeCompare(b.name,'ru'))
  return {ok:true,year,month,responses,stages,totalHires,sources,
    overall:responses?stages.at(-1).count/responses:null,available:year*100+(month==='all'?1:month)<=last,
    dataDate:model.meta.dataDate}
}
