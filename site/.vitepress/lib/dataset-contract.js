// Единый контракт серверного пакета: количество CSV и перечень годов не зашиты в коде.
// Используется и браузерным Worker, и серверной утилитой публикации.
import {classifyModelCsv} from './model-core.js'
import {clean, toDate} from './csv-core.js'

const BASENAME=/^[a-z0-9_-]+\.csv$/i
const CORE_TYPES=['events','hiringPlan','plan','fact','avg','funnel','statusHistory',
  'refSpec','refLevel','refCodes','refParams','refCities']
const PERIOD_TYPES=new Set(['events','hiringPlan','plan','fact','avg','funnel','statusHistory'])
const YEAR_FIELDS={events:'Дата',hiringPlan:'Год',plan:'Год',fact:'Год',avg:'Год',funnel:'Дата отклика',statusHistory:'Дата события'}

export function checkServerManifest(manifest){
  if(!Array.isArray(manifest)||manifest.length<CORE_TYPES.length||manifest.length>100)
    throw new Error('Некорректный manifest.json: ожидается полный набор CSV (не более 100 файлов)')
  const seen=new Set()
  for(const item of manifest){
    // Поле bytes больше не обязательно: размер файла не сверяется (старые manifest.json с размерами допустимы).
    if(!item||typeof item.name!=='string'||!BASENAME.test(item.name)||item.path!==item.name)
      throw new Error('Некорректная запись manifest.json (имя или путь CSV)')
    const name=item.name.toLowerCase()
    if(seen.has(name))throw new Error(`Повтор имени CSV в manifest.json: ${item.name}`)
    seen.add(name)
  }
  return manifest
}

const declaredRange=name=>{
  const m=String(name).match(/_(20\d\d)(?:_(20\d\d))?\.csv$/i)
  if(!m)return null
  const first=Number(m[1]),last=Number(m[2]||m[1])
  if(last<first)throw new Error(`${name}: последний год в имени меньше первого`)
  return {first,last}
}
const getYear=(r,type)=>{
  const value=clean(r[YEAR_FIELDS[type]])
  if(!value)return null
  if(['events','funnel','statusHistory'].includes(type)){
    const t=toDate(value)
    return Number.isFinite(t)?new Date(t).getUTCFullYear():null
  }
  const y=Number(value)
  return Number.isInteger(y)?y:null
}
const getMonth=(r)=>{
  const y=Number(r['Год'])
  let m=Number(r['Номер месяца'])
  if(!m){
    const names=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь']
    m=names.indexOf(clean(r['Месяц']).toLowerCase())+1
  }
  return Number.isInteger(y)&&m>=1&&m<=12?y*100+m:null
}

// Отдельно от проверки каждого CSV: защищает от потери обязательного типа данных,
// перекрывающихся годовых файлов и незаметно не принятого нового отчётного месяца.
export function checkDataCollection(tables){
  const types=new Map(),coverages=new Map()
  const uniqueCandidates=new Set(),uniqueNewPositions=new Set()
  let latestFact=null,latestAverage=null
  for(const item of tables){
    const type=classifyModelCsv(item.name,item.table?.header??[])
    if(!type||!PERIOD_TYPES.has(type)&&!CORE_TYPES.includes(type))
      throw new Error(`${item.name}: не распознан тип исходных данных`)
    if(!types.has(type))types.set(type,[])
    types.get(type).push(item.name)
    if(!PERIOD_TYPES.has(type))continue
    const range=declaredRange(item.name)
    if(range){
      for(const old of coverages.get(type)||[]){
        if(range.first<=old.last&&old.first<=range.last)
          throw new Error(`${item.name}: годы пересекаются с ${old.name}; замените старый накопительный файл или используйте непересекающиеся годовые CSV`)
      }
      if(!coverages.has(type))coverages.set(type,[])
      coverages.get(type).push({...range,name:item.name})
    }
    for(const row of item.table.rows){
      if(type==='funnel'){
        const candidate=clean(row['Идентификатор отклика'])
        if(candidate&&uniqueCandidates.has(candidate))throw new Error(`${item.name}: повторный идентификатор отклика ${candidate} в нескольких CSV`)
        if(candidate)uniqueCandidates.add(candidate)
      }
      if(type==='hiringPlan'){
        const position=clean(row['Идентификатор штатной позиции'])
        if(position&&uniqueNewPositions.has(position))throw new Error(`${item.name}: позиция ${position} повторяется в разных планах найма`)
        if(position)uniqueNewPositions.add(position)
      }
      if(range && ['hiringPlan','plan','fact','avg'].includes(type)){
        const y=getYear(row,type)
        if(y!==null&&(y<range.first||y>range.last))
          throw new Error(`${item.name}: запись за ${y} год вне периода, указанного в имени файла`)
      }
      if(type==='fact'||type==='avg'){
        const ym=getMonth(row)
        if(ym!==null){
          if(type==='fact')latestFact=Math.max(latestFact??ym,ym)
          else latestAverage=Math.max(latestAverage??ym,ym)
        }
      }
    }
  }
  const absent=CORE_TYPES.filter(type=>!types.has(type))
  if(absent.length)throw new Error(`Неполный пакет CSV: отсутствуют типы данных ${absent.join(', ')}`)
  for(const type of CORE_TYPES.filter(t=>!PERIOD_TYPES.has(t))){
    if(types.get(type).length!==1)throw new Error(`Справочник ${type} должен быть представлен одним CSV`)
  }
  if(latestFact!==latestAverage)
    throw new Error(`Последний месяц фактической (${latestFact}) и среднесписочной (${latestAverage}) численности не совпадает`)
  return {count:tables.length,latestFactYm:latestFact,types:[...types.keys()]}
}
